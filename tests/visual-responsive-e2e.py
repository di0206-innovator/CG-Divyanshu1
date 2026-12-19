#!/usr/bin/env python3
"""
Visual, Responsive & Motion Acceptance E2E Suite
Runs against a fresh isolated Next.js production server (`next start`)
with automatic backup and restoration of `.data/commonground.json`.

Usage:
  python3 tests/visual-responsive-e2e.py
  python3 tests/visual-responsive-e2e.py --screenshots-dir /tmp/cg-shots
"""

import argparse
import os
import re
import signal
import socket
import subprocess
import sys
import time
import urllib.request
from contextlib import contextmanager
from pathlib import Path

from playwright.sync_api import sync_playwright

WORKSPACE_ROOT = Path.cwd()
DATA_DIR = WORKSPACE_ROOT / ".data"
DB_FILE = DATA_DIR / "commonground.json"
ADMIN_EMAIL = "admin@commonground.local"

VIEWPORTS = [
    ("mobile-375", 375, 812),
    ("mobile-390", 390, 844),
    ("tablet-768", 768, 1024),
    ("desktop-1280", 1280, 800),
    ("desktop-1440", 1440, 900),
]

ROUTES = [
    "/",
    "/explore",
    "/spaces/empress-garden-pune",
    "/visits",
    "/parkability?new=1&spaceId=cubbon-park-bengaluru",
    "/civicsignal?new=1&spaceId=lodhi-garden-delhi",
    "/community",
    "/pricing",
    "/profile",
    "/operator",
    "/privacy",
    "/terms",
    "/thank-you",
]

FORBIDDEN_BRAND_PATTERNS = [
    re.compile(r"monument\.tv", re.IGNORECASE),
    re.compile(r"ready for monumental", re.IGNORECASE),
    re.compile(r"monumental tv", re.IGNORECASE),
    re.compile(r"imagined in utah", re.IGNORECASE),
    re.compile(r"salt lake city", re.IGNORECASE),
    re.compile(r"serious\.business", re.IGNORECASE),
    re.compile(r"\butah\b", re.IGNORECASE),
]


def get_free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return int(s.getsockname()[1])


def wait_for_health(base_url: str, proc: subprocess.Popen, timeout_sec: float = 25.0) -> None:
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    deadline = time.time() + timeout_sec
    while time.time() < deadline:
        if proc.poll() is not None:
            out, err = proc.communicate()
            raise RuntimeError(
                f"Next.js server exited prematurely ({proc.returncode}):\n{out}\n{err}"
            )
        try:
            with opener.open(f"{base_url}/api/health", timeout=2.0) as resp:
                if resp.status == 200:
                    return
        except Exception:
            pass
        time.sleep(0.25)
    raise RuntimeError(f"Timed out waiting for {base_url}/api/health")


def launch_chromium(p):
    cache_dir = Path.home() / "Library" / "Caches" / "ms-playwright"
    launch_args = ["--no-proxy-server"]
    if cache_dir.exists():
        for exe in sorted(
            cache_dir.glob(
                "chromium_headless_shell-*/chrome-headless-shell-*/chrome-headless-shell"
            ),
            reverse=True,
        ):
            if exe.is_file():
                return p.chromium.launch(
                    headless=True, executable_path=str(exe), args=launch_args
                )
    chrome_app = Path("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome")
    if chrome_app.exists():
        return p.chromium.launch(
            headless=True, executable_path=str(chrome_app), args=launch_args
        )
    return p.chromium.launch(headless=True, args=launch_args)


class ErrorTracker:
    def __init__(self, label: str) -> None:
        self.label = label
        self.page_errors: list[str] = []
        self.console_errors: list[str] = []
        self.http_500s: list[str] = []
        self.broken_images: list[str] = []
        self._allow_auth_gate_console = False

    @contextmanager
    def expecting_auth_gate(self):
        self._allow_auth_gate_console = True
        try:
            yield
        finally:
            self._allow_auth_gate_console = False

    def _on_console(self, msg) -> None:
        if msg.type != "error":
            return
        if self._allow_auth_gate_console and (
            "status of 401 (Unauthorized)" in msg.text
            or "status of 403 (Forbidden)" in msg.text
        ):
            return
        self.console_errors.append(f"{msg.location.get('url', '')}: {msg.text}")

    def attach(self, page) -> None:
        page.on("pageerror", lambda exc: self.page_errors.append(f"{page.url}: {exc}"))
        page.on("console", self._on_console)
        page.on(
            "response",
            lambda res: self.http_500s.append(f"{res.status} {res.url}")
            if res.status >= 500
            else None,
        )

    def check_images(self, page, route_name: str) -> None:
        broken = page.evaluate(
            """() => {
              const imgs = Array.from(document.querySelectorAll('img'));
              return imgs
                .filter(img => !img.complete || img.naturalWidth === 0)
                .map(img => img.getAttribute('src') || img.alt || 'unnamed-img');
            }"""
        )
        for item in broken:
            self.broken_images.append(f"{route_name}: {item}")

    def assert_clean(self) -> None:
        problems = []
        if self.page_errors:
            problems.append(f"pageerrors: {self.page_errors}")
        if self.console_errors:
            problems.append(f"console.errors: {self.console_errors}")
        if self.http_500s:
            problems.append(f"HTTP >=500: {self.http_500s}")
        if self.broken_images:
            problems.append(f"broken images: {self.broken_images}")
        if problems:
            raise AssertionError(
                f"[{self.label}] Errors detected:\n" + "\n".join(problems)
            )


def wait_for_curtain_exit(page, timeout_ms: int = 4000) -> None:
    page.wait_for_function(
        """() => {
          const overlays = Array.from(document.querySelectorAll('[aria-hidden="true"]'));
          return !overlays.some(el => {
            const st = getComputedStyle(el);
            return st.position === 'fixed' && parseInt(st.zIndex || '0', 10) >= 100;
          });
        }""",
        timeout=timeout_ms,
    )


def goto_ready(page, url: str, settle_ms: int = 350) -> None:
    page.goto(url, wait_until="load")
    page.locator("h1").first.wait_for(state="visible", timeout=10000)
    wait_for_curtain_exit(page)
    if settle_ms > 0:
        page.wait_for_timeout(settle_ms)


def assert_curtain_non_blocking(page, context_label: str) -> None:
    blocking = page.evaluate(
        """() => {
          const overlays = Array.from(document.querySelectorAll('[aria-hidden="true"]'));
          for (const el of overlays) {
            const style = getComputedStyle(el);
            if (style.position === 'fixed' && parseInt(style.zIndex || '0', 10) >= 100) {
              if (style.pointerEvents !== 'none') {
                return { tag: el.tagName, pointerEvents: style.pointerEvents, zIndex: style.zIndex };
              }
            }
          }
          return null;
        }"""
    )
    assert blocking is None, (
        f"[{context_label}] Fixed z>=100 overlay is blocking pointer events: {blocking}"
    )


def assert_no_forbidden_branding(page, route: str, vp_label: str) -> None:
    body_text = page.locator("body").inner_text()
    for pattern in FORBIDDEN_BRAND_PATTERNS:
        match = pattern.search(body_text)
        assert match is None, (
            f"[{vp_label} {route}] Found forbidden reference branding {pattern.pattern!r}: {match.group(0)!r}"
        )


def assert_h1_visible_unclipped(page, route: str, vp_label: str, vp_width: int) -> None:
    h1_count = page.locator("h1").count()
    assert h1_count >= 1, f"[{vp_label} {route}] Expected >= 1 <h1>, found {h1_count}"
    box = page.locator("h1").first.bounding_box()
    assert box is not None, f"[{vp_label} {route}] First <h1> has no bounding box"
    assert box["width"] > 0 and box["height"] > 0, (
        f"[{vp_label} {route}] First <h1> has zero size: {box}"
    )
    assert box["x"] >= -2.0 and (box["x"] + box["width"]) <= vp_width + 2.0, (
        f"[{vp_label} {route}] First <h1> clipped outside viewport width {vp_width}: {box}"
    )


def assert_mobile_nav_375(page) -> None:
    nav = page.locator('nav[aria-label="Mobile navigation"]')
    assert nav.is_visible(), "Expected MobileNav visible at 375x812"
    report = nav.evaluate(
        """(el) => {
          const links = Array.from(el.querySelectorAll('a'));
          const grid = el.querySelector('div');
          const gridOverflow = grid ? (grid.scrollWidth - grid.clientWidth) : 0;
          const outOfBounds = links
            .map(a => {
              const r = a.getBoundingClientRect();
              return {
                text: (a.textContent || '').trim(),
                left: r.left,
                right: r.right,
                width: r.width,
                height: r.height,
              };
            })
            .filter(r => r.width <= 0 || r.height <= 0 || r.left < -1 || r.right > 375.5);
          return { count: links.length, gridOverflow, outOfBounds };
        }"""
    )
    assert report["count"] >= 7, f"Expected >= 7 MobileNav links, got {report}"
    assert report["gridOverflow"] <= 2, (
        f"MobileNav horizontal clipping at 375px: gridOverflow={report['gridOverflow']}px"
    )
    assert not report["outOfBounds"], (
        f"MobileNav links clipped outside 375px viewport: {report['outOfBounds']}"
    )


def rects_overlap(a: dict, b: dict) -> bool:
    return not (
        a["x"] + a["width"] <= b["x"]
        or b["x"] + b["width"] <= a["x"]
        or a["y"] + a["height"] <= b["y"]
        or b["y"] + b["height"] <= a["y"]
    )


def assert_button_not_covered_by_banner(page, button, banner, label: str) -> None:
    button.scroll_into_view_if_needed()
    page.wait_for_timeout(120)
    btn_box = button.bounding_box()
    banner_box = banner.bounding_box()
    assert btn_box is not None, f"[{label}] Target button has no bounding box"
    assert banner_box is not None, f"[{label}] CookieBanner has no bounding box"
    assert not rects_overlap(btn_box, banner_box), (
        f"[{label}] CookieBanner overlaps action button: button={btn_box}, banner={banner_box}"
    )

    cx = btn_box["x"] + btn_box["width"] / 2.0
    cy = btn_box["y"] + btn_box["height"] / 2.0
    intercepted = page.evaluate(
        """({ cx, cy }) => {
          const hit = document.elementFromPoint(cx, cy);
          if (!hit) return 'no-element-at-point';
          const cookieDialog = hit.closest('[role="dialog"][aria-label="Cookie consent"]');
          if (cookieDialog) return 'cookie-banner-intercepted';
          return null;
        }""",
        {"cx": cx, "cy": cy},
    )
    assert intercepted is None, f"[{label}] Click intercepted at ({cx}, {cy}): {intercepted}"


def run_viewport_and_route_matrix(browser, base_url: str, screenshots_dir: Path | None) -> None:
    print("[1/4] Checking viewport/overflow, h1 clipping, images, and branding across 5 viewports x 13 routes...")
    screenshot_routes = {
        "/": "home",
        "/explore": "explore",
        "/spaces/empress-garden-pune": "space-detail",
        "/pricing": "pricing",
        "/operator": "operator",
        "/privacy": "privacy",
    }

    for vp_label, width, height in VIEWPORTS:
        tracker = ErrorTracker(vp_label)
        context = browser.new_context(viewport={"width": width, "height": height})
        page = context.new_page()
        tracker.attach(page)
        page.add_init_script(
            "window.localStorage.setItem('cg_cookie_consent_v1', 'accepted');"
        )

        for idx, route in enumerate(ROUTES):
            goto_ready(page, f"{base_url}{route}", settle_ms=520 if idx == 0 else 250)
            assert_curtain_non_blocking(page, f"{vp_label} {route}")
            assert_h1_visible_unclipped(page, route, vp_label, width)

            overflow = page.evaluate(
                "() => document.documentElement.scrollWidth - window.innerWidth"
            )
            assert overflow <= 2, (
                f"[{vp_label} {route}] Horizontal overflow {overflow}px > 2px"
            )

            tracker.check_images(page, f"{vp_label}:{route}")
            assert_no_forbidden_branding(page, route, vp_label)

            if vp_label == "mobile-375" and idx == 0:
                assert_mobile_nav_375(page)

            if screenshots_dir is not None and vp_label in ("desktop-1440", "mobile-375"):
                slug = screenshot_routes.get(route)
                if slug:
                    out_file = screenshots_dir / f"{vp_label}-{slug}.png"
                    page.screenshot(path=str(out_file), full_page=True)

        context.close()
        tracker.assert_clean()
        print(f"  [OK] {vp_label} ({width}x{height}): all {len(ROUTES)} routes clean")


def run_cookie_banner_non_overlap_checks(browser, base_url: str) -> None:
    print("[2/4] Checking CookieBanner non-overlap on /explore Map <aside> & /spaces/[id] at 1440x900 & 390x844...")
    for vp_label, width, height in [("desktop-1440", 1440, 900), ("mobile-390", 390, 844)]:
        tracker = ErrorTracker(f"cookie-{vp_label}")
        # Fresh context with NO cookie consent stored so CookieBanner is visible
        context = browser.new_context(viewport={"width": width, "height": height})
        page = context.new_page()
        tracker.attach(page)

        # /explore Interactive Map <aside> Check In (+1)
        goto_ready(page, f"{base_url}/explore", settle_ms=550)
        banner = page.locator('[role="dialog"][aria-label="Cookie consent"]')
        banner.wait_for(state="visible", timeout=5000)

        page.get_by_role("button", name="Interactive Map").click()
        page.get_by_text("GLOBAL CITY CLUSTERS", exact=False).first.wait_for(timeout=6000)
        london_btn = page.get_by_role("button", name="London (3)")
        if london_btn.count() > 0:
            london_btn.first.click()
            page.get_by_text("LONDON LIVE MAP", exact=False).first.wait_for(timeout=6000)

        map_aside = page.locator("aside", has_text="Check In (+1)").first
        map_aside.wait_for(state="visible", timeout=6000)
        map_checkin_btn = map_aside.get_by_role("button", name="Check In (+1)").first
        assert_button_not_covered_by_banner(
            page, map_checkin_btn, banner, f"{vp_label}:explore-map-checkin"
        )

        aside_before = map_aside.inner_text()
        map_checkin_btn.click()
        page.wait_for_timeout(350)
        aside_after = map_aside.inner_text()
        assert aside_after != aside_before, (
            f"[{vp_label}] Clicking Check In (+1) on map aside while CookieBanner visible did not update occupancy"
        )

        # /spaces/empress-garden-pune action buttons
        goto_ready(page, f"{base_url}/spaces/empress-garden-pune", settle_ms=350)
        banner.wait_for(state="visible", timeout=5000)

        checked_any_booking_cta = False
        for btn_name in ["CHECK IN (+1)", "REVIEW VISIT", "PROCEED TO CHECKOUT"]:
            loc = page.get_by_role("button", name=btn_name, exact=False)
            if loc.count() > 0 and loc.first.is_visible():
                assert_button_not_covered_by_banner(
                    page, loc.first, banner, f"{vp_label}:empress:{btn_name}"
                )
                if btn_name in ("REVIEW VISIT", "PROCEED TO CHECKOUT"):
                    checked_any_booking_cta = True

        assert checked_any_booking_cta, (
            f"[{vp_label}] Expected REVIEW VISIT or PROCEED TO CHECKOUT visible on /spaces/empress-garden-pune"
        )

        checkin_btn = page.get_by_role("button", name="CHECK IN (+1)").first
        checkin_btn.click()
        page.get_by_text("Checked in", exact=False).first.wait_for(timeout=6000)

        context.close()
        tracker.assert_clean()
        print(f"  [OK] {vp_label}: CookieBanner does not overlap or intercept SaaS action buttons")


def run_typography_tokens_and_svg_check(browser, base_url: str) -> None:
    print("[3/4] Checking typography, color tokens, and organic topographic SVGs on /...")
    tracker = ErrorTracker("tokens-svg")
    context = browser.new_context(viewport={"width": 1440, "height": 900})
    page = context.new_page()
    tracker.attach(page)

    goto_ready(page, f"{base_url}/", settle_ms=550)
    inspection = page.evaluate(
        """async () => {
          await document.fonts.ready;
          const rootStyle = getComputedStyle(document.documentElement);
          const tokens = {
            crimson: rootStyle.getPropertyValue('--cg-crimson').trim().toLowerCase(),
            coral: rootStyle.getPropertyValue('--cg-coral').trim().toLowerCase(),
            cream: rootStyle.getPropertyValue('--cg-cream').trim().toLowerCase(),
            ink: rootStyle.getPropertyValue('--cg-ink').trim().toLowerCase(),
            fontDisplayVar: rootStyle.getPropertyValue('--font-display').trim(),
            fontSerifVar: rootStyle.getPropertyValue('--font-serif').trim(),
            fontSansVar: rootStyle.getPropertyValue('--font-sans').trim(),
          };

          const normalizeFont = (s) => (s || '').replace(/[_'"]/g, ' ').toLowerCase();
          const families = new Set();
          for (const el of document.querySelectorAll('body, h1, h2, h3, p, a, span, button, .font-display, .font-editorial')) {
            families.add(normalizeFont(getComputedStyle(el).fontFamily));
          }
          for (const face of document.fonts) {
            if (face.status === 'loaded') {
              families.add(normalizeFont(face.family));
            }
          }
          const joinedFamilies = Array.from(families).join(' | ');

          const bodyBg = getComputedStyle(document.body).backgroundColor;
          const bodyColor = getComputedStyle(document.body).color;

          // Inspect organic topographic SVGs (must have curved spline commands C/S/Q in paths)
          const topoSvgs = Array.from(document.querySelectorAll('svg')).map(svg => {
            const rect = svg.getBoundingClientRect();
            const paths = Array.from(svg.querySelectorAll('path'));
            const curvedPaths = paths.filter(p => /[CSQcsq]/.test(p.getAttribute('d') || ''));
            return {
              width: rect.width,
              height: rect.height,
              totalPaths: paths.length,
              curvedPathCount: curvedPaths.length,
              ariaHidden: svg.getAttribute('aria-hidden'),
            };
          }).filter(s => s.curvedPathCount >= 4 && s.width >= 80 && s.height >= 80);

          return {
            tokens,
            joinedFamilies,
            bodyBg,
            bodyColor,
            topoSvgs,
          };
        }"""
    )

    tokens = inspection["tokens"]
    assert tokens["crimson"] in ("#7a0404", "rgb(122, 4, 4)"), f"Unexpected --cg-crimson: {tokens}"
    assert tokens["coral"] in ("#f2542d", "rgb(242, 84, 45)"), f"Unexpected --cg-coral: {tokens}"
    assert tokens["cream"] in ("#f5ece0", "rgb(245, 236, 224)"), f"Unexpected --cg-cream: {tokens}"
    assert tokens["ink"] in ("#111", "#111111", "rgb(17, 17, 17)"), f"Unexpected --cg-ink: {tokens}"
    assert tokens["fontDisplayVar"], "Missing --font-display CSS variable"
    assert tokens["fontSerifVar"], "Missing --font-serif CSS variable"
    assert tokens["fontSansVar"], "Missing --font-sans CSS variable"

    joined = inspection["joinedFamilies"]
    joined_compact = joined.replace(" ", "")
    for expected_font in ["barlowcondensed", "instrumentserif", "dmsans"]:
        assert expected_font in joined_compact, (
            f"Expected font family {expected_font!r} to be active on /, found: {joined}"
        )

    assert inspection["bodyBg"] == "rgb(245, 236, 224)", (
        f"Expected body background cream rgb(245, 236, 224), got {inspection['bodyBg']}"
    )
    assert inspection["bodyColor"] == "rgb(17, 17, 17)", (
        f"Expected body text ink rgb(17, 17, 17), got {inspection['bodyColor']}"
    )
    assert len(inspection["topoSvgs"]) >= 1, (
        "Expected at least 1 rendered organic topographic SVG (>=4 curved paths, >=80x80px) on /"
    )

    context.close()
    tracker.assert_clean()
    print(f"  [OK] Typography, palette tokens, and {len(inspection['topoSvgs'])} organic topographic SVG(s) verified")


def run_interactive_motion_and_drawer_checks(
    browser, base_url: str, screenshots_dir: Path | None
) -> None:
    print("[4/4] Checking interactive drawer, desktop row hover previews, and reduced-motion mode...")

    # Desktop 1440x900 drawer + directory row hover
    tracker = ErrorTracker("motion-desktop")
    context = browser.new_context(viewport={"width": 1440, "height": 900})
    page = context.new_page()
    tracker.attach(page)
    page.add_init_script("window.localStorage.setItem('cg_cookie_consent_v1', 'accepted');")

    goto_ready(page, f"{base_url}/", settle_ms=550)
    assert_curtain_non_blocking(page, "desktop-home-initial")

    menu_btn = page.locator('aside[aria-label="Primary rail navigation"] button[aria-expanded]').first
    assert menu_btn.get_attribute("aria-expanded") == "false", (
        "Expected desktop rail menu button aria-expanded='false' initially"
    )
    menu_btn.click()
    assert menu_btn.get_attribute("aria-expanded") == "true", (
        "Expected desktop rail menu button aria-expanded='true' after click"
    )

    drawer_nav = page.locator('nav[aria-label="Full screen navigation"]')
    drawer_nav.wait_for(state="visible", timeout=5000)

    for label in ["DISCOVER", "EXPLORE", "MY VISITS", "COMMUNITY", "PRICING", "OPERATOR", "PROFILE"]:
        assert drawer_nav.get_by_role("link", name=label, exact=True).is_visible(), (
            f"Expected drawer link {label!r} visible"
        )

    if screenshots_dir is not None:
        page.wait_for_timeout(420)
        page.screenshot(path=str(screenshots_dir / "desktop-1440-drawer-open.png"), full_page=False)

    # Hover route links and check drawer state / preview updates cleanly
    def capture_drawer_hover_state():
        return page.evaluate(
            """() => {
              const drawerNav = document.querySelector('nav[aria-label="Full screen navigation"]');
              if (!drawerNav || !drawerNav.parentElement) return null;
              const container = drawerNav.parentElement;
              const rightPanel = container.children.length > 1 ? container.children[1] : null;
              const previewImg = rightPanel ? rightPanel.querySelector('img') : null;
              const links = Array.from(drawerNav.querySelectorAll('a'));
              const opacities = links.map(a => ({
                label: (a.textContent || '').trim(),
                opacity: parseFloat(getComputedStyle(a).opacity || '1'),
              }));
              return {
                rightText: rightPanel ? (rightPanel.innerText || '').trim() : '',
                previewSrc: previewImg ? (previewImg.getAttribute('src') || '') : '',
                opacities,
              };
            }"""
        )

    pricing_link = drawer_nav.get_by_role("link", name="PRICING", exact=True)
    pricing_link.hover()
    page.wait_for_timeout(240)
    pricing_state = capture_drawer_hover_state()
    tracker.check_images(page, "drawer-hover-pricing")

    explore_link = drawer_nav.get_by_role("link", name="EXPLORE", exact=True)
    explore_link.hover()
    page.wait_for_timeout(240)
    explore_state = capture_drawer_hover_state()
    tracker.check_images(page, "drawer-hover-explore")

    assert pricing_state is not None and explore_state is not None
    preview_changed = (
        pricing_state["previewSrc"] != explore_state["previewSrc"]
        or pricing_state["rightText"] != explore_state["rightText"]
    )
    dimmed_siblings = any(
        item["opacity"] < 0.95 for item in explore_state["opacities"]
    )
    assert preview_changed or dimmed_siblings, (
        f"Expected drawer preview or link dim state to update on hover: pricing={pricing_state}, explore={explore_state}"
    )

    # Click EXPLORE link -> closes drawer, navigates cleanly, curtain stays pointer-events-none
    explore_link.click()
    page.wait_for_url("**/explore", timeout=8000)
    assert_curtain_non_blocking(page, "after-drawer-navigation")
    assert menu_btn.get_attribute("aria-expanded") == "false", (
        "Expected menu button aria-expanded='false' after drawer navigation"
    )
    drawer_nav.wait_for(state="hidden", timeout=3000)

    # Navigate back to / and hover numbered directory rows
    goto_ready(page, f"{base_url}/", settle_ms=450)
    directory_rows = page.locator('a[href^="/spaces/"]')
    row_count = directory_rows.count()
    assert row_count >= 1, "Expected space links / numbered directory rows on /"
    for i in range(min(3, row_count)):
        row = directory_rows.nth(i)
        row.scroll_into_view_if_needed()
        row.hover()
        page.wait_for_timeout(160)
        overflow = page.evaluate(
            "() => document.documentElement.scrollWidth - window.innerWidth"
        )
        assert overflow <= 2, f"Overflow after hovering directory row {i}: {overflow}px"
        tracker.check_images(page, f"home-row-hover-{i}")

    context.close()
    tracker.assert_clean()

    # Mobile 375x812 drawer open check (+ optional screenshot)
    m_tracker = ErrorTracker("motion-mobile")
    m_context = browser.new_context(viewport={"width": 375, "height": 812})
    m_page = m_context.new_page()
    m_tracker.attach(m_page)
    m_page.add_init_script("window.localStorage.setItem('cg_cookie_consent_v1', 'accepted');")

    goto_ready(m_page, f"{base_url}/", settle_ms=550)
    mobile_menu_btn = m_page.locator("header button[aria-expanded]").first
    assert mobile_menu_btn.get_attribute("aria-expanded") == "false"
    mobile_menu_btn.click()
    assert mobile_menu_btn.get_attribute("aria-expanded") == "true"
    m_drawer = m_page.locator('nav[aria-label="Full screen navigation"]')
    m_drawer.wait_for(state="visible", timeout=5000)

    if screenshots_dir is not None:
        m_page.wait_for_timeout(420)
        m_page.screenshot(path=str(screenshots_dir / "mobile-375-drawer-open.png"), full_page=False)

    m_drawer.get_by_role("link", name="PRICING", exact=True).click()
    m_page.wait_for_url("**/pricing", timeout=8000)
    m_drawer.wait_for(state="hidden", timeout=3000)
    assert_curtain_non_blocking(m_page, "mobile-after-drawer-nav")
    m_context.close()
    m_tracker.assert_clean()

    # Reduced motion check
    rm_tracker = ErrorTracker("reduced-motion")
    rm_context = browser.new_context(
        viewport={"width": 1440, "height": 900},
        reduced_motion="reduce",
    )
    rm_page = rm_context.new_page()
    rm_tracker.attach(rm_page)
    rm_page.goto(f"{base_url}/", wait_until="load")
    rm_page.locator("h1").first.wait_for(state="visible", timeout=4000)
    assert_curtain_non_blocking(rm_page, "reduced-motion-home")
    rm_tracker.check_images(rm_page, "reduced-motion:/")
    rm_context.close()
    rm_tracker.assert_clean()

    print("  [OK] Drawer navigation, desktop row hovers, mobile drawer, and prefers-reduced-motion verified")


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="CommonGround visual, responsive & motion Playwright E2E suite"
    )
    parser.add_argument(
        "--screenshots-dir",
        type=Path,
        default=None,
        help="Optional directory to save desktop (1440x900) and mobile (375x812) verification screenshots",
    )
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    screenshots_dir: Path | None = args.screenshots_dir
    if screenshots_dir is not None:
        screenshots_dir.mkdir(parents=True, exist_ok=True)

    had_original_db = DB_FILE.exists()
    original_db_bytes = DB_FILE.read_bytes() if had_original_db else None
    if had_original_db:
        DB_FILE.unlink()

    port = get_free_port()
    base_url = f"http://127.0.0.1:{port}"
    next_bin = str(WORKSPACE_ROOT / "node_modules" / ".bin" / "next")

    child_env = os.environ.copy()
    for k in ["HTTP_PROXY", "HTTPS_PROXY", "http_proxy", "https_proxy", "ALL_PROXY", "all_proxy"]:
        child_env.pop(k, None)
        os.environ.pop(k, None)
    child_env["ADMIN_EMAILS"] = ADMIN_EMAIL
    child_env["SESSION_SECRET"] = "visual-responsive-e2e-session-secret-min-32"
    child_env["NEXT_PUBLIC_SITE_URL"] = base_url

    proc = subprocess.Popen(
        [next_bin, "start", "-p", str(port)],
        cwd=str(WORKSPACE_ROOT),
        env=child_env,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
    )

    try:
        wait_for_health(base_url, proc)
        with sync_playwright() as p:
            browser = launch_chromium(p)
            try:
                run_viewport_and_route_matrix(browser, base_url, screenshots_dir)
                run_cookie_banner_non_overlap_checks(browser, base_url)
                run_typography_tokens_and_svg_check(browser, base_url)
                run_interactive_motion_and_drawer_checks(browser, base_url, screenshots_dir)
            finally:
                browser.close()
        print("ALL VISUAL, RESPONSIVE & MOTION E2E CHECKS PASSED")
        return 0
    finally:
        if proc.poll() is None:
            proc.send_signal(signal.SIGTERM)
            try:
                proc.wait(timeout=3)
            except subprocess.TimeoutExpired:
                proc.kill()
                proc.wait(timeout=2)

        if had_original_db and original_db_bytes is not None:
            DATA_DIR.mkdir(parents=True, exist_ok=True)
            DB_FILE.write_bytes(original_db_bytes)
        elif DB_FILE.exists():
            DB_FILE.unlink()


if __name__ == "__main__":
    sys.exit(main())
