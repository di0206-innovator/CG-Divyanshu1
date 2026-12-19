"use client";

import React, { useMemo, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import {
  AnimatePresence,
  motion,
  useReducedMotion,
  useScroll,
  useTransform,
} from "motion/react";
import {
  Activity,
  ArrowRight,
  Building2,
  Calendar,
  Compass,
  CreditCard,
  Map as MapIcon,
  MapPin,
  Play,
  Search,
  Users,
} from "lucide-react";
import {
  ACTIVITY_CATEGORIES,
  SPACE_CATEGORIES,
  type OpenSpace,
} from "@/lib/types";
import { getSpaceImage } from "@/lib/spaceVisuals";
import { useSignals } from "@/components/SignalContext";
import { SpaceCard } from "@/components/SpaceCard";
import { SignalCard } from "@/components/SignalCard";
import { AnatomyCivicRig } from "@/components/AnatomyCivicRig";
import { TopographicPattern } from "@/components/TopographicPattern";

const GLOBAL_MARQUEE_CITIES = [
  "PUNE",
  "LONDON",
  "NEW YORK",
  "TOKYO",
  "SINGAPORE",
  "NEW DELHI",
  "MUMBAI",
  "BENGALURU",
  "SAN FRANCISCO",
];

const HERO_LINES = [
  { text: "FIND YOUR SPACE.", colorClass: "text-[var(--cg-coral)]" },
  { text: "PLAN YOUR TIME.", colorClass: "text-[var(--cg-cream)]" },
  { text: "MAKE IT YOURS.", colorClass: "text-[var(--cg-cream)]" },
];

const subscribeFinePointer = (callback: () => void) => {
  if (typeof window === "undefined" || !window.matchMedia) return () => { };
  const mq = window.matchMedia("(pointer: fine) and (hover: hover)");
  mq.addEventListener("change", callback);
  return () => mq.removeEventListener("change", callback);
};

const getFinePointerSnapshot = () =>
  typeof window !== "undefined" &&
  Boolean(window.matchMedia?.("(pointer: fine) and (hover: hover)").matches);

const getServerFinePointerSnapshot = () => false;

export default function HomePage() {
  const router = useRouter();
  const prefersReduced = useReducedMotion();
  const isFinePointer = useSyncExternalStore(
    subscribeFinePointer,
    getFinePointerSnapshot,
    getServerFinePointerSnapshot
  );
  const canHoverPreview = isFinePointer && !prefersReduced;
  const {
    spaces,
    signals,
    selectedCity,
    setSelectedCity,
    recentCheckins,
    liveConnected,
  } = useSignals();

  const heroRef = useRef<HTMLElement | null>(null);
  const directoryRef = useRef<HTMLDivElement | null>(null);

  const { scrollYProgress: heroProgress } = useScroll({
    target: heroRef,
    offset: ["start start", "end start"],
  });

  // Scroll-linked transforms for diagonal right wedge & expanding showcase slice
  const panelY = useTransform(heroProgress, [0, 1], ["0%", "10%"]);
  const headlineY = useTransform(heroProgress, [0, 1], ["0%", "14%"]);
  const showcaseScaleX = useTransform(heroProgress, [0, 0.75], [1, 1.38]);
  const showcaseX = useTransform(heroProgress, [0, 0.75], ["0%", "-6%"]);

  const [locationQuery, setLocationQuery] = useState("");
  const [activityQuery, setActivityQuery] = useState("");
  const [dateQuery, setDateQuery] = useState("");

  // Numbered directory floating preview state (desktop md+)
  const [hoveredRowIdx, setHoveredRowIdx] = useState<number | null>(null);
  const [previewY, setPreviewY] = useState<number>(120);

  const activeSpaces = useMemo(
    () => spaces.filter((s) => s.listingStatus !== "paused"),
    [spaces]
  );

  const cities = useMemo(
    () => Array.from(new Set(activeSpaces.map((s) => s.city))),
    [activeSpaces]
  );

  const featuredSpaces = useMemo(
    () =>
      (selectedCity
        ? activeSpaces.filter((s) => s.city === selectedCity)
        : activeSpaces
      ).slice(0, 3),
    [activeSpaces, selectedCity]
  );

  const directorySpaces = useMemo(
    () =>
      (selectedCity
        ? activeSpaces.filter((s) => s.city === selectedCity)
        : activeSpaces
      ).slice(0, 6),
    [activeSpaces, selectedCity]
  );

  const featuredSignals = useMemo(() => signals.slice(0, 4), [signals]);

  const networkStats = useMemo(() => {
    const totalOccupancy = activeSpaces.reduce(
      (sum, s) => sum + (s.currentOccupancy ?? 0),
      0
    );
    const totalCapacity = activeSpaces.reduce(
      (sum, s) => sum + (s.capacity ?? 100),
      0
    );
    const latestCheckin = recentCheckins[0] ?? null;
    const latestSpace = latestCheckin
      ? activeSpaces.find((s) => s.id === latestCheckin.spaceId)
      : null;
    return {
      totalOccupancy,
      totalCapacity,
      latestCheckin,
      latestSpace,
    };
  }, [activeSpaces, recentCheckins]);

  const parkabilityCount = signals.filter(
    (s) => s.type === "observation"
  ).length;
  const civicCount = signals.filter((s) => s.type !== "observation").length;

  const hoveredSpace: OpenSpace | null =
    canHoverPreview && hoveredRowIdx !== null
      ? directorySpaces[hoveredRowIdx] ?? null
      : null;

  const handleFindSpaces = (e: React.FormEvent) => {
    e.preventDefault();
    const params = new URLSearchParams();
    if (locationQuery.trim()) params.set("q", locationQuery.trim());
    if (activityQuery) params.set("activity", activityQuery);
    if (dateQuery) params.set("date", dateQuery);
    router.push(`/explore?${params.toString()}`);
  };

  const handleRowPointerEnter = (
    idx: number,
    e: React.MouseEvent<HTMLAnchorElement> | React.FocusEvent<HTMLAnchorElement>
  ) => {
    if (!canHoverPreview) return;
    setHoveredRowIdx(idx);
    if (directoryRef.current) {
      const containerRect = directoryRef.current.getBoundingClientRect();
      const rowRect = e.currentTarget.getBoundingClientRect();
      const relativeCenter =
        rowRect.top - containerRect.top + rowRect.height / 2;
      setPreviewY(Math.max(70, Math.min(containerRect.height - 150, relativeCenter)));
    }
  };

  return (
    <div className="w-full">
      {/* 1. ASYMMETRICAL DIAGONAL-SPLIT TOPOGRAPHIC HERO */}
      <section
        ref={heroRef}
        className="relative min-h-[88vh] w-full bg-[var(--cg-crimson)] text-[var(--cg-cream)] overflow-hidden flex flex-col justify-between py-5 sm:py-10 lg:py-14"
      >
        {/* Subtle Crimson Contour Lines on Left Base */}
        <TopographicPattern variant="crimson" />

        {/* Right Diagonal Vermilion Panel with Topographic Lines (matches photo right edge 58% -> 46%) */}
        <motion.div
          aria-hidden="true"
          className="hidden md:block absolute inset-0 bg-[var(--cg-coral)] overflow-hidden"
          style={{
            clipPath: "polygon(58% 0, 100% 0, 100% 100%, 46% 100%)",
            y: prefersReduced ? "0%" : panelY,
          }}
        >
          <TopographicPattern variant="vermilion" />
        </motion.div>

        {/* Center-Right Diagonal Photographic Showcase Slice (Scroll-Linked Horizontal Expansion) */}
        <motion.div
          aria-hidden="true"
          className="hidden md:block absolute inset-y-0 left-[24%] w-[34%] overflow-hidden pointer-events-none z-[1] origin-center"
          style={{
            clipPath: "polygon(35.3% 0, 100% 0, 64.7% 100%, 0% 100%)",
            scaleX: prefersReduced ? 1 : showcaseScaleX,
            x: prefersReduced ? "0%" : showcaseX,
          }}
        >
          <Image
            src="/images/hero-commons.png"
            alt="Sunlit urban public commons pavilion and pedestrian promenade"
            fill
            priority
            loading="eager"
            sizes="(max-width: 768px) 100vw, 45vw"
            className="object-cover brightness-90 contrast-105"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-black/35 via-black/15 to-[#7A0404]/75" />
        </motion.div>

        {/* Mobile Subtle Background Showcase Slice */}
        <div
          aria-hidden="true"
          className="md:hidden absolute inset-0 opacity-20 pointer-events-none"
        >
          <Image
            src="/images/hero-commons.png"
            alt=""
            fill
            loading="eager"
            sizes="100vw"
            className="object-cover"
          />
        </div>

        {/* Top Bar: City Switcher & Persistent Vertical Rotated Stamp */}
        <div className="relative z-20 px-5 sm:px-10 lg:px-14 flex items-start justify-between gap-3">
          <div className="flex items-center gap-1.5 flex-wrap max-w-4xl">
            <span className="text-[11px] font-mono uppercase tracking-widest opacity-85 mr-1">
              City:
            </span>
            <button
              type="button"
              onClick={() => setSelectedCity(null)}
              className={`px-2.5 py-1 text-xs font-medium cursor-pointer transition-colors ${selectedCity === null
                ? "bg-[var(--cg-cream)] text-[var(--cg-ink)]"
                : "bg-black/30 text-[var(--cg-cream)] hover:bg-black/50"
                }`}
            >
              All Cities ({cities.length})
            </button>
            {cities.map((city) => (
              <button
                key={city}
                type="button"
                onClick={() => setSelectedCity(city)}
                className={`px-2.5 py-1 text-xs font-medium cursor-pointer transition-colors ${selectedCity === city
                  ? "bg-[var(--cg-cream)] text-[var(--cg-ink)]"
                  : "bg-black/30 text-[var(--cg-cream)] hover:bg-black/50"
                  }`}
              >
                {city}
              </button>
            ))}
          </div>

          <span className="hidden sm:block pt-1 pr-1 text-[11px] font-mono tracking-[0.2em] uppercase [writing-mode:vertical-rl] text-[var(--cg-cream)] md:text-[var(--cg-ink)] font-semibold shrink-0">
            {activeSpaces.length} OPEN SPACES · LIVE
          </span>
        </div>

        {/* Center Hero Headline with Exact Full-Width Dual-Tone Boundary Contrast + Circular Badge + Directional Arrow */}
        <div className="relative z-20 my-auto py-8 w-full">
          <div className="px-5 sm:px-10 lg:px-14 grid md:grid-cols-12 items-center gap-6">
            <motion.div
              style={{ y: prefersReduced ? "0%" : headlineY }}
              className="md:col-span-10 relative min-w-0"
            >
              {/* Primary Accessible Headline Layer (Warm Cream & Vermilion over Crimson / Dark Photo Slice) */}
              <h1 className="font-display text-[clamp(2.5rem,7.8vw,7.4rem)] leading-[0.84] tracking-[-0.02em] break-words min-w-0">
                {HERO_LINES.map((line, i) => (
                  <motion.span
                    key={line.text}
                    initial={prefersReduced ? { opacity: 1 } : { opacity: 0, y: 24 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{
                      duration: prefersReduced ? 0 : 0.42,
                      delay: prefersReduced ? 0 : 0.04 + i * 0.08,
                      ease: [0.22, 1, 0.36, 1],
                    }}
                    className={`block ${line.colorClass}`}
                  >
                    {line.text}
                  </motion.span>
                ))}
              </h1>
            </motion.div>

            {/* Right Wedge Controls: Circular Vermilion EXPLORE/PLAY Badge + Oversized Obsidian Arrow */}
            <div className="md:col-span-2 flex md:flex-col items-center md:items-end justify-start md:justify-center gap-5">
              <Link
                href="/explore?view=map"
                data-cursor="LIVE ATLAS"
                aria-label="Explore Interactive Live Atlas"
                className="group inline-flex flex-col items-center justify-center w-20 h-20 sm:w-24 sm:h-24 rounded-full bg-[var(--cg-coral)] border-2 border-[var(--cg-ink)] text-[var(--cg-ink)] shadow-lg hover:scale-105 hover:bg-[var(--cg-cream)] transition-all"
              >
                <Play
                  className="w-5 h-5 fill-current ml-0.5 group-hover:scale-110 transition-transform"
                  aria-hidden="true"
                />
                <span className="mt-1 font-mono text-[10px] font-bold uppercase tracking-widest">
                  EXPLORE
                </span>
              </Link>

              <Link
                href="/explore"
                aria-label="Go to Explore Spaces"
                className="group hidden md:inline-flex items-center justify-center text-[var(--cg-ink)] font-display text-[clamp(3.5rem,6vw,5.5rem)] leading-none hover:translate-x-2 transition-transform"
              >
                →
              </Link>
            </div>
          </div>

          {/* Synchronized Full-Width Obsidian Contrast Overlay Clipped to Bright Vermilion Wedge */}
          <div
            aria-hidden="true"
            className="hidden md:block pointer-events-none select-none absolute inset-0 py-8"
            style={{
              clipPath: "polygon(54.4% 0, 100% 0, 100% 100%, 49.6% 100%)",
            }}
          >
            <div className="px-5 sm:px-10 lg:px-14 grid md:grid-cols-12 items-center gap-6 h-full">
              <motion.div
                style={{ y: prefersReduced ? "0%" : headlineY }}
                className="md:col-span-10 min-w-0"
              >
                <div className="font-display text-[clamp(2.5rem,7.8vw,7.4rem)] leading-[0.84] tracking-[-0.02em] text-[var(--cg-ink)] break-words">
                  {HERO_LINES.map((line) => (
                    <span key={line.text} className="block">
                      {line.text}
                    </span>
                  ))}
                </div>
              </motion.div>
            </div>
          </div>
        </div>

        {/* Bottom Editorial Subhead & Primary Action Buttons */}
        <div className="relative z-20 px-5 sm:px-10 lg:px-14 flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="max-w-xl space-y-2">
            <p className="font-editorial text-xl sm:text-3xl leading-snug text-[var(--cg-cream)]">
              CommonGround is where public spaces meet live civic intelligence.
            </p>
            <p className="text-sm text-[var(--cg-cream)]/85 leading-relaxed">
              Verified parks, waterfronts, and civic grounds across {cities.length}{" "}
              global cities with live occupancy, timed slots, and community signals.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Link
              href="/explore"
              data-cursor="EXPLORE"
              className="group inline-flex items-center gap-2 px-6 py-3.5 bg-[var(--cg-ink)] text-[var(--cg-cream)] font-display text-xl tracking-wide border border-white/20 hover:bg-[var(--cg-cream)] hover:text-[var(--cg-ink)] active:scale-[0.98] transition-all"
            >
              <span>EXPLORE SPACES</span>
              <ArrowRight className="w-5 h-5 group-hover:translate-x-1.5 transition-transform" />
            </Link>
            <Link
              href="/explore?view=map"
              data-cursor="MAP"
              className="inline-flex items-center gap-2 px-5 py-3.5 border border-[var(--cg-cream)]/70 bg-black/30 text-[var(--cg-cream)] font-display text-xl tracking-wide hover:bg-[var(--cg-cream)] hover:text-[var(--cg-ink)] active:scale-[0.98] transition-all"
            >
              <MapIcon className="w-5 h-5" /> LIVE MAP
            </Link>
            <Link
              href="/pricing"
              className="inline-flex items-center gap-2 px-5 py-3.5 bg-[var(--cg-cream)] text-[var(--cg-ink)] font-display text-lg tracking-wide hover:bg-[var(--cg-amber)] transition-all"
            >
              <CreditCard className="w-4 h-4" /> PASSES &amp; PLANS
            </Link>
          </div>
        </div>
      </section>

      {/* LIVE OCCUPANCY & NETWORK TICKER */}
      <section
        aria-label="Live network occupancy ticker"
        className="bg-[var(--cg-surface)] border-b border-[var(--cg-ink)]/15 px-5 sm:px-10 lg:px-14 py-3.5"
      >
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-4 text-xs font-mono">
          <div className="flex flex-wrap items-center gap-4">
            <span className="inline-flex items-center gap-2 font-semibold text-[var(--cg-ink)]">
              <span
                className={`w-2 h-2 rounded-full ${liveConnected
                  ? "bg-emerald-500 animate-pulse"
                  : "bg-[var(--cg-amber)]"
                  }`}
              />
              {liveConnected ? "LIVE TELEMETRY" : "LIVE SYNC"}
            </span>
            <span className="inline-flex items-center gap-1.5 text-[var(--cg-muted)]">
              <Users className="w-3.5 h-3.5 text-[var(--cg-teal)]" />
              <strong className="text-[var(--cg-ink)]">
                {networkStats.totalOccupancy.toLocaleString("en-US")}
              </strong>{" "}
              / {networkStats.totalCapacity.toLocaleString("en-US")} active
              visitors across {cities.length} cities
            </span>
            {networkStats.latestCheckin && networkStats.latestSpace && (
              <span className="hidden lg:inline-flex items-center gap-1.5 text-[var(--cg-teal)]">
                <Activity className="w-3.5 h-3.5" />
                Latest:{" "}
                {networkStats.latestCheckin.action === "checkin"
                  ? "Check-in"
                  : "Check-out"}{" "}
                at{" "}
                <Link
                  href={`/spaces/${networkStats.latestSpace.id}`}
                  className="underline font-semibold"
                >
                  {networkStats.latestSpace.name}
                </Link>
              </span>
            )}
          </div>

          <div className="flex items-center gap-4">
            <Link
              href="/explore?view=map"
              className="underline text-[var(--cg-crimson)] hover:text-[var(--cg-coral)] font-semibold"
            >
              Interactive Atlas →
            </Link>
            <Link
              href="/operator"
              className="inline-flex items-center gap-1 underline text-[var(--cg-ink)] hover:text-[var(--cg-crimson)]"
            >
              <Building2 className="w-3.5 h-3.5" /> Host / Operator Portal
            </Link>
          </div>
        </div>
      </section>

      {/* 2. LOCATION, ACTIVITY & DATE DISCOVERY BAR */}
      <section className="bg-[var(--cg-ink)] text-[var(--cg-cream)] px-5 sm:px-10 lg:px-14 py-8 border-b border-white/10">
        <form
          onSubmit={handleFindSpaces}
          className="max-w-7xl mx-auto grid sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end"
        >
          <div className="lg:col-span-4 space-y-1.5">
            <label
              htmlFor="home-location"
              className="block text-xs font-mono uppercase tracking-wider text-[var(--cg-cream)]/70"
            >
              Location (City or Locality)
            </label>
            <div className="relative">
              <MapPin className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--cg-coral)]" />
              <input
                id="home-location"
                type="text"
                value={locationQuery}
                onChange={(e) => setLocationQuery(e.target.value)}
                placeholder="e.g. Pune, London, Tokyo, New York..."
                className="w-full pl-9 pr-3 py-2.5 bg-white/10 border border-white/20 text-sm text-[var(--cg-cream)] placeholder:text-white/40"
              />
            </div>
          </div>

          <div className="lg:col-span-3 space-y-1.5">
            <label
              htmlFor="home-activity"
              className="block text-xs font-mono uppercase tracking-wider text-[var(--cg-cream)]/70"
            >
              Activity
            </label>
            <div className="relative">
              <Compass className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--cg-coral)]" />
              <select
                id="home-activity"
                value={activityQuery}
                onChange={(e) => setActivityQuery(e.target.value)}
                className="w-full pl-9 pr-3 py-2.5 bg-white/10 border border-white/20 text-sm text-[var(--cg-cream)]"
              >
                <option value="" className="text-black">
                  Any Activity
                </option>
                {ACTIVITY_CATEGORIES.map((act) => (
                  <option key={act} value={act} className="text-black">
                    {act}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="lg:col-span-3 space-y-1.5">
            <label
              htmlFor="home-date"
              className="block text-xs font-mono uppercase tracking-wider text-[var(--cg-cream)]/70"
            >
              Visit Date
            </label>
            <div className="relative">
              <Calendar className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--cg-coral)]" />
              <input
                id="home-date"
                type="date"
                value={dateQuery}
                onChange={(e) => setDateQuery(e.target.value)}
                className="w-full pl-9 pr-3 py-2.5 bg-white/10 border border-white/20 text-sm text-[var(--cg-cream)]"
              />
            </div>
          </div>

          <div className="lg:col-span-2">
            <button
              type="submit"
              className="w-full py-2.5 px-4 bg-[var(--cg-coral)] text-[var(--cg-ink)] font-display text-lg tracking-wide hover:bg-[var(--cg-cream)] transition-colors flex items-center justify-center gap-2 cursor-pointer"
            >
              <Search className="w-4 h-4" />
              FIND SPACES
            </button>
          </div>
        </form>
      </section>

      {/* 3. CRIMSON MANIFESTO BAND & GLOBAL CITY MARQUEE (00:17–00:25) */}
      <section className="relative overflow-hidden bg-[var(--cg-crimson)] text-[var(--cg-cream)] px-5 sm:px-10 lg:px-14 pt-16 sm:pt-24 pb-10">
        <TopographicPattern variant="crimson" />

        <div className="relative z-10 max-w-7xl mx-auto grid lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-7">
            <h2 className="font-display text-[clamp(3.2rem,9.5vw,8.6rem)] leading-[0.82] tracking-[-0.02em] text-[var(--cg-coral)] break-words min-w-0">
              CIVIC©
              <br />
              SPACES
              <br />
              WELL-SHARED.
            </h2>
          </div>

          <div className="lg:col-span-5 space-y-5 lg:pt-4">
            <p className="font-editorial italic text-2xl sm:text-4xl leading-snug text-[var(--cg-cream)]">
              We map the parks and plazas that matter—and keep them open,
              legible, and alive for everyone.
            </p>
            <p className="text-sm sm:text-base text-[var(--cg-cream)]/85 leading-relaxed max-w-md">
              From neighborhood pocket gardens to iconic waterfront promenades,
              CommonGround pairs real-time occupancy telemetry with seamless
              timed reservations and citizen stewardship.
            </p>
            <div className="pt-2">
              <Link
                href="/explore"
                className="group inline-flex items-center gap-3 px-6 py-3.5 bg-[var(--cg-ink)] text-[var(--cg-cream)] font-display text-xl tracking-wide border border-white/20 hover:bg-[var(--cg-coral)] hover:text-[var(--cg-ink)] transition-colors"
              >
                <span>EXPLORE SPACES</span>
                <ArrowRight className="w-5 h-5 group-hover:translate-x-2 transition-transform" />
              </Link>
            </div>
          </div>
        </div>

        {/* Continuous Global City Marquee Strip */}
        <div
          aria-label="Global cities served by CommonGround"
          className="relative z-10 mt-14 pt-6 border-t border-white/15 overflow-hidden"
        >
          <div className="animate-cg-marquee flex items-center gap-10 whitespace-nowrap">
            {[...GLOBAL_MARQUEE_CITIES, ...GLOBAL_MARQUEE_CITIES].map(
              (city, idx) => (
                <button
                  key={`${city}-${idx}`}
                  type="button"
                  onClick={() => {
                    const matched = cities.find(
                      (c) => c.toUpperCase() === city
                    );
                    if (matched) setSelectedCity(matched);
                    router.push(`/explore?city=${encodeURIComponent(city)}`);
                  }}
                  className="inline-flex items-center gap-8 font-display text-3xl sm:text-4xl tracking-tight text-[var(--cg-cream)]/85 hover:text-[var(--cg-coral)] transition-colors cursor-pointer"
                >
                  <span>{city}</span>
                  <span
                    aria-hidden="true"
                    className="text-sm font-mono text-[var(--cg-coral)]"
                  >
                    ●
                  </span>
                </button>
              )
            )}
          </div>
        </div>
      </section>

      {/* 4. ATMOSPHERIC DESTINATION BAND ("BUILT FOR THE COMMONS", 00:25–00:28) */}
      <section className="relative min-h-[70vh] w-full bg-[var(--cg-ink)] text-[var(--cg-cream)] overflow-hidden flex flex-col justify-between">
        <Image
          src="/images/space-ground.png"
          alt="Expansive civic lawn and architectural promenade at golden hour"
          fill
          loading="eager"
          sizes="100vw"
          className="object-cover"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-b from-black/55 via-black/35 to-[#111111]/90"
        />

        {/* Left Vertical Rotated Condensed Headline (Desktop/Tablet) */}
        <div
          aria-hidden="true"
          className="hidden sm:flex absolute left-4 lg:left-10 inset-y-0 items-center z-10 pointer-events-none select-none"
        >
          <span className="font-display text-5xl lg:text-7xl tracking-tight text-[var(--cg-cream)]/95 [writing-mode:vertical-rl] rotate-180 leading-none">
            BUILT FOR THE COMMONS
          </span>
        </div>

        {/* Upper Editorial Serif Quote */}
        <div className="relative z-10 max-w-4xl mx-auto px-6 sm:px-20 pt-14 sm:pt-20 text-center">
          <p className="sm:hidden font-display text-3xl text-[var(--cg-coral)] mb-3">
            BUILT FOR THE COMMONS
          </p>
          <p className="font-editorial text-2xl sm:text-4xl lg:text-5xl leading-[1.12] text-[var(--cg-cream)]">
            Rooted in {cities.length} global cities, we make public land
            discoverable, calm, and shared by design.
          </p>
        </div>

        {/* Striped Editorial Divider Bar */}
        <div
          aria-hidden="true"
          className="relative z-10 my-8 h-3 w-full opacity-85"
          style={{
            backgroundImage:
              "repeating-linear-gradient(90deg, #F2542D 0px, #F2542D 18px, #111111 18px, #111111 32px, #7A0404 32px, #7A0404 44px)",
          }}
        />

        {/* Centered CG Emblem & Editorial Caption */}
        <div className="relative z-10 max-w-xl mx-auto px-6 pb-14 sm:pb-18 text-center space-y-4">
          <div className="mx-auto w-20 h-20 rounded-full border-4 border-[var(--cg-cream)] bg-[var(--cg-ink)]/70 backdrop-blur-xs flex items-center justify-center">
            <span className="font-display text-4xl tracking-tight text-[var(--cg-cream)] leading-none">
              CG
            </span>
          </div>
          <p className="text-sm sm:text-base text-[var(--cg-cream)]/90 leading-relaxed">
            Whether checking crowd density before a morning run, reserving a
            shaded amphitheater lawn, or logging accessibility notes, every visit
            strengthens the civic commons.
          </p>
        </div>
      </section>

      {/* 5. NUMBERED DIRECTORY ROWS OVER MASSIVE OBSIDIAN DISPLAY TYPE + FLOATING PREVIEW (00:29–00:31) */}
      <section
        ref={directoryRef}
        className="relative overflow-hidden bg-[var(--cg-crimson)] text-[var(--cg-cream)] px-5 sm:px-10 lg:px-14 py-16 sm:py-24"
      >
        <TopographicPattern variant="crimson" />

        <div className="relative z-10 max-w-7xl mx-auto grid lg:grid-cols-12 gap-8 lg:gap-10 items-start">
          {/* Massive Obsidian Display Typography (Left Column, Unobstructed) */}
          <div
            aria-hidden="true"
            className="lg:col-span-5 pointer-events-none select-none"
          >
            <p className="font-display text-[clamp(3.2rem,6.4vw,6rem)] leading-[0.84] tracking-[-0.02em] text-[var(--cg-ink)]">
              GREAT SPACES
              <br />
              REQUIRE
              <br />
              OPEN DATA
            </p>
          </div>

          {/* Interactive Numbered Directory Rows (Right Column, 1..6) */}
          <div
            onMouseLeave={() => setHoveredRowIdx(null)}
            className="lg:col-span-7 relative z-20 divide-y divide-white/20 border-y border-white/20"
          >
            {directorySpaces.map((space, idx) => {
              const imgSrc = getSpaceImage(space);
              const isHovered = canHoverPreview && hoveredRowIdx === idx;
              const isDimmed =
                canHoverPreview && hoveredRowIdx !== null && !isHovered;
              const occupancyPct = Math.min(
                100,
                Math.round(
                  ((space.currentOccupancy || 0) /
                    Math.max(1, space.capacity || 100)) *
                  100
                )
              );

              return (
                <Link
                  key={space.id}
                  href={`/spaces/${space.id}`}
                  onMouseEnter={(e) => handleRowPointerEnter(idx, e)}
                  onFocus={(e) => handleRowPointerEnter(idx, e)}
                  onBlur={() => setHoveredRowIdx(null)}
                  className={`group flex items-center justify-between gap-4 py-4 sm:py-5 px-2 sm:px-4 transition-all duration-200 ${isDimmed ? "opacity-45" : "opacity-100"
                    } hover:bg-black/15`}
                >
                  <div className="flex items-center gap-4 sm:gap-6 min-w-0">
                    <span className="font-mono text-xs sm:text-sm text-[var(--cg-coral)] font-bold w-6 shrink-0">
                      {idx + 1}
                    </span>

                    {/* Mobile / Touch Inline Thumbnail Chip */}
                    <div
                      className={`relative w-11 h-11 shrink-0 overflow-hidden border border-white/30 ${canHoverPreview ? "hidden" : "block"
                        }`}
                    >
                      <Image
                        src={imgSrc}
                        alt={space.name}
                        fill
                        loading="eager"
                        unoptimized={
                          imgSrc.startsWith("data:") || imgSrc.startsWith("blob:")
                        }
                        sizes="44px"
                        className="object-cover"
                      />
                    </div>

                    <div className="min-w-0">
                      <h3 className="font-editorial text-xl sm:text-3xl text-[var(--cg-cream)] group-hover:text-[var(--cg-coral)] transition-colors truncate">
                        {space.name}
                      </h3>
                      <p className="text-xs font-mono text-[var(--cg-cream)]/70 truncate">
                        {space.locality}, {space.city} · {space.accessType}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-4 shrink-0">
                    <span className="hidden sm:inline-block font-mono text-xs text-[var(--cg-cream)]/85">
                      {space.currentOccupancy}/{space.capacity} ({occupancyPct}%)
                    </span>
                    <ArrowRight className="w-5 h-5 text-[var(--cg-coral)] group-hover:translate-x-2 transition-transform" />
                  </div>
                </Link>
              );
            })}
          </div>

          {/* Floating Tilted Hover Media Preview (Fine-Pointer Desktop + Motion Enabled Only) */}
          <AnimatePresence>
            {canHoverPreview && hoveredSpace && (
              <motion.div
                key={hoveredSpace.id}
                initial={{ opacity: 0, scale: 0.92, rotate: -6 }}
                animate={{
                  opacity: 1,
                  scale: 1,
                  rotate: (hoveredRowIdx ?? 0) % 2 === 0 ? -4 : 3,
                  y: previewY - 120,
                }}
                exit={{ opacity: 0, scale: 0.94 }}
                transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                className="pointer-events-none absolute right-6 sm:right-10 lg:right-16 top-10 z-30 w-60 lg:w-72 bg-[var(--cg-ink)] border-2 border-[var(--cg-cream)] shadow-2xl overflow-hidden"
              >
                <div className="relative h-44 w-full">
                  <Image
                    src={getSpaceImage(hoveredSpace)}
                    alt={hoveredSpace.name}
                    fill
                    loading="eager"
                    unoptimized={
                      getSpaceImage(hoveredSpace).startsWith("data:") ||
                      getSpaceImage(hoveredSpace).startsWith("blob:")
                    }
                    sizes="288px"
                    className="object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent" />
                  <span className="absolute top-2.5 left-2.5 px-2 py-0.5 bg-[var(--cg-coral)] text-[var(--cg-ink)] font-mono text-[10px] font-bold uppercase">
                    {hoveredSpace.city}
                  </span>
                </div>
                <div className="p-3 bg-[var(--cg-ink)] text-[var(--cg-cream)] flex items-center justify-between gap-2">
                  <span className="font-display text-lg leading-none truncate">
                    {hoveredSpace.name}
                  </span>
                  <span className="font-mono text-[11px] text-[var(--cg-coral)] shrink-0">
                    {hoveredSpace.currentOccupancy}/{hoveredSpace.capacity}
                  </span>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </section>

      {/* 6. FEATURED DESTINATIONS GRID */}
      <section className="bg-[var(--cg-cream)] px-5 sm:px-10 lg:px-14 py-14 sm:py-20 border-b border-[var(--cg-border)]">
        <div className="max-w-7xl mx-auto space-y-8">
          <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--cg-ink)]/15 pb-4">
            <div>
              <h2 className="font-display text-4xl sm:text-5xl text-[var(--cg-ink)]">
                FEATURED DESTINATIONS
              </h2>
              <p className="text-sm text-[var(--cg-muted)] mt-1">
                {selectedCity
                  ? `Showing live spaces in ${selectedCity}`
                  : `Showing verified open spaces across ${cities.length} global cities`}
              </p>
            </div>
            <div className="flex items-center gap-5">
              <Link
                href="/explore?view=map"
                className="inline-flex items-center gap-1.5 font-display text-lg text-[var(--cg-teal)] hover:text-[var(--cg-ink)] transition-colors"
              >
                <MapIcon className="w-4 h-4" /> OPEN MAP
              </Link>
              <Link
                href="/explore"
                className="group inline-flex items-center gap-2 font-display text-lg text-[var(--cg-crimson)] hover:text-[var(--cg-coral)] transition-colors"
              >
                <span>VIEW ALL ({activeSpaces.length})</span>
                <ArrowRight className="w-4 h-4 group-hover:translate-x-1.5 transition-transform" />
              </Link>
            </div>
          </div>

          <div className="grid md:grid-cols-3 gap-6">
            {featuredSpaces.map((space) => (
              <SpaceCard key={space.id} space={space} />
            ))}
          </div>
        </div>
      </section>

      {/* 7. SPACE CATEGORIES */}
      <section className="bg-[var(--cg-surface)] px-5 sm:px-10 lg:px-14 py-14 border-b border-[var(--cg-border)]">
        <div className="max-w-7xl mx-auto space-y-6">
          <h2 className="font-display text-3xl sm:text-4xl text-[var(--cg-ink)]">
            BROWSE BY CATEGORY
          </h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {SPACE_CATEGORIES.map((cat) => (
              <Link
                key={cat}
                href={`/explore?category=${encodeURIComponent(cat)}`}
                className="group p-4 bg-[var(--cg-cream)] border border-[var(--cg-border)] hover:border-[var(--cg-crimson)] hover:bg-[var(--cg-crimson)] hover:text-[var(--cg-cream)] transition-colors flex flex-col justify-between min-h-[100px]"
              >
                <span className="font-display text-lg leading-tight">
                  {cat}
                </span>
                <ArrowRight className="w-4 h-4 self-end mt-3 group-hover:translate-x-1.5 transition-transform" />
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* 8. EDITORIAL FEED ("LIVE SIGNALS. REAL IMPACT.", 00:32–00:33) WITH DIAGONAL CRIMSON-TO-CREAM HEADER CUT */}
      <section className="relative bg-[var(--cg-cream)] text-[var(--cg-ink)] overflow-hidden border-b border-[var(--cg-border)]">
        {/* Diagonal Crimson Top-Left Wedge Cut */}
        <div
          aria-hidden="true"
          className="hidden sm:block absolute top-0 left-0 w-72 h-32 bg-[var(--cg-crimson)] pointer-events-none"
          style={{ clipPath: "polygon(0 0, 100% 0, 0 100%)" }}
        />

        <div className="relative z-10 max-w-7xl mx-auto px-5 sm:px-10 lg:px-14 py-14 sm:py-20 space-y-12">
          <div className="grid lg:grid-cols-12 gap-8 items-start">
            {/* Left Custom Graphic Civic Beacon Mark + Intro */}
            <div className="lg:col-span-4 space-y-5 pt-6 sm:pt-12">
              <div className="inline-flex items-center gap-3">
                <svg
                  viewBox="0 0 80 44"
                  className="w-16 h-9 text-[var(--cg-ink)]"
                  aria-hidden="true"
                >
                  <path
                    d="M4 22 C18 6, 62 6, 76 22 C62 38, 18 38, 4 22 Z"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.5"
                  />
                  <motion.g
                    animate={{ x: [0, -7, 7, 0] }}
                    transition={{
                      duration: 4,
                      repeat: Infinity,
                      ease: "easeInOut",
                    }}
                  >
                    <circle cx="40" cy="22" r="10" fill="#F2542D" />
                    <circle cx="40" cy="22" r="4" fill="#111111" />
                  </motion.g>
                </svg>
                <span className="font-mono text-[11px] uppercase tracking-widest text-[var(--cg-crimson)] font-semibold">
                  Field Telemetry
                </span>
              </div>
              <h3 className="font-editorial text-2xl sm:text-3xl text-[var(--cg-ink)] leading-snug">
                The latest on CommonGround
              </h3>
              <p className="text-sm text-[var(--cg-muted)] leading-relaxed">
                Parkability comfort logs, path surface audits, and CivicSignal
                maintenance dispatches verified by visitors on site.
              </p>
              <div className="flex flex-wrap gap-3">
                <Link
                  href="/community"
                  className="group inline-flex items-center gap-2 px-4 py-2.5 bg-[var(--cg-crimson)] text-[var(--cg-cream)] font-display text-base tracking-wide hover:bg-[var(--cg-coral)] hover:text-[var(--cg-ink)] transition-colors"
                >
                  <span>COMMUNITY FEED</span>
                  <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                </Link>
              </div>
            </div>

            {/* Right Giant Condensed Header + 2-Column Signal Feed */}
            <div className="lg:col-span-8 space-y-8">
              <h2 className="font-display text-[clamp(2.8rem,7vw,6.2rem)] leading-[0.86] tracking-[-0.02em] text-[var(--cg-ink)]">
                LIVE SIGNALS.
                <br />
                REAL IMPACT.
              </h2>

              <div className="grid sm:grid-cols-2 gap-5">
                {featuredSignals.map((sig) => (
                  <SignalCard key={sig.id} signal={sig} />
                ))}
              </div>
            </div>
          </div>

          {/* 9. ANATOMY ISOMETRIC CIVIC RIG BAND */}
          <div className="pt-10 border-t border-[var(--cg-ink)]/15 grid lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-5 space-y-4">
              <p className="font-editorial italic text-2xl sm:text-3xl text-[var(--cg-crimson)]">
                Community intelligence, attached to every space.
              </p>
              <p className="text-sm sm:text-base text-[var(--cg-muted)] leading-relaxed">
                Parkability tracks comfort and accessibility on the ground;
                CivicSignal structures issues for community follow-through.
              </p>
              <div className="flex flex-wrap gap-3 pt-2">
                <Link
                  href="/pricing"
                  className="px-4 py-2 bg-[var(--cg-crimson)] text-[var(--cg-cream)] font-display text-base tracking-wide hover:bg-[var(--cg-coral)] hover:text-[var(--cg-ink)] transition-colors"
                >
                  VISITOR &amp; HOST PLANS
                </Link>
                <Link
                  href="/operator"
                  className="px-4 py-2 border border-[var(--cg-ink)] text-[var(--cg-ink)] font-display text-base tracking-wide hover:bg-[var(--cg-ink)] hover:text-[var(--cg-cream)] transition-colors"
                >
                  LIST OR CLAIM A SPACE
                </Link>
              </div>
            </div>
            <div className="lg:col-span-7">
              <AnatomyCivicRig
                signalCount={signals.length}
                parkabilityCount={parkabilityCount}
                civicCount={civicCount}
              />
            </div>
          </div>
        </div>
      </section>

      {/* 10. FULL-WIDTH COLOR-BLOCKED ACTION BANDS (00:34) */}
      <section aria-label="Core modules">
        <Link
          href="/explore"
          className="group flex items-center justify-between gap-4 px-5 sm:px-10 lg:px-14 py-8 sm:py-12 bg-[var(--cg-crimson)] text-[var(--cg-coral)] hover:bg-[var(--cg-crimson-deep)] transition-colors"
        >
          <span className="font-display text-[clamp(2.4rem,6.8vw,6rem)] leading-none">
            EXPLORE SPACES
          </span>
          <ArrowRight className="w-9 h-9 sm:w-14 sm:h-14 shrink-0 group-hover:translate-x-3 transition-transform" />
        </Link>

        <Link
          href="/visits"
          className="group flex items-center justify-between gap-4 px-5 sm:px-10 lg:px-14 py-8 sm:py-12 bg-[var(--cg-teal)] text-[var(--cg-cream)] hover:brightness-95 transition-[filter]"
        >
          <span className="font-display text-[clamp(2.4rem,6.8vw,6rem)] leading-none">
            MY VISITS
          </span>
          <ArrowRight className="w-9 h-9 sm:w-14 sm:h-14 shrink-0 group-hover:translate-x-3 transition-transform" />
        </Link>

        <Link
          href="/pricing"
          className="group flex items-center justify-between gap-4 px-5 sm:px-10 lg:px-14 py-8 sm:py-12 bg-[var(--cg-amber)] text-[var(--cg-crimson)] hover:brightness-95 transition-[filter]"
        >
          <span className="font-display text-[clamp(2.2rem,6.2vw,5.6rem)] leading-none">
            PASSES &amp; OPERATOR SAAS
          </span>
          <ArrowRight className="w-9 h-9 sm:w-14 sm:h-14 shrink-0 group-hover:translate-x-3 transition-transform" />
        </Link>

        <Link
          href="/community"
          className="group flex items-center justify-between gap-4 px-5 sm:px-10 lg:px-14 py-8 sm:py-12 bg-[var(--cg-ink)] text-[var(--cg-cream)] hover:bg-black transition-colors"
        >
          <span className="font-display text-[clamp(2.4rem,6.8vw,6rem)] leading-none">
            COMMUNITY
          </span>
          <ArrowRight className="w-9 h-9 sm:w-14 sm:h-14 shrink-0 text-[var(--cg-coral)] group-hover:translate-x-3 transition-transform" />
        </Link>
      </section>
    </div>
  );
}
