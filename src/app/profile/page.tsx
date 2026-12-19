"use client";

import React, { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowRight,
  Bookmark,
  Building2,
  CheckCircle2,
  CreditCard,
  Loader2,
  LogIn,
  LogOut,
  MapPin,
  RotateCcw,
  Shield,
  Ticket,
  Trash2,
  User,
  UserPlus,
  XCircle,
} from "lucide-react";
import { createClient as createSupabaseBrowserClient } from "@/utils/supabase/client";
import { useSignals } from "@/components/SignalContext";
import { TopographicPattern } from "@/components/TopographicPattern";
import { SAAS_PLANS } from "@/lib/plansData";
import { SessionUser, Subscription } from "@/lib/types";

function getSafeRedirect(raw: string | null): string | null {
  if (!raw) return null;
  if (!raw.startsWith("/") || raw.startsWith("//")) return null;
  return raw;
}

function ProfileInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const redirectTarget = getSafeRedirect(searchParams.get("redirect"));

  const {
    user,
    subscriptions,
    plans,
    spaces,
    signals,
    preferences,
    selectedCity,
    setSelectedCity,
    toggleSaveSpace,
    resetDemoData,
    setAuthUser,
    refreshAll,
  } = useSignals();

  // Auth form state
  const [authTab, setAuthTab] = useState<"signin" | "register">("signin");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [accountType, setAccountType] = useState<"user" | "operator">("user");
  const [organizationName, setOrganizationName] = useState("");
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authSuccess, setAuthSuccess] = useState<string | null>(null);

  // Subscription state
  const [subCancelling, setSubCancelling] = useState<string | null>(null);
  const [subError, setSubError] = useState<string | null>(null);
  const [subMessage, setSubMessage] = useState<string | null>(null);
  const [fetchedSubs, setFetchedSubs] = useState<Subscription[] | null>(null);

  // Reset cache feedback
  const [resetDone, setResetDone] = useState(false);

  useEffect(() => {
    if (!user) {
      return;
    }
    let cancelled = false;
    fetch("/api/saas/subscriptions")
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { subscriptions?: Subscription[] } | null) => {
        if (!cancelled && data?.subscriptions) {
          setFetchedSubs(data.subscriptions);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [user]);

  const displayedSubs = useMemo(() => {
    if (!user) return [];
    if (fetchedSubs && fetchedSubs.length > 0) return fetchedSubs;
    return subscriptions;
  }, [user, fetchedSubs, subscriptions]);

  const availablePlans = plans.length > 0 ? plans : SAAS_PLANS;
  const cities = useMemo(
    () => Array.from(new Set(spaces.map((s) => s.city))).sort(),
    [spaces]
  );
  const savedSpaceObjects = useMemo(
    () =>
      preferences.savedSpaces
        .map((id) => spaces.find((s) => s.id === id))
        .filter((s): s is NonNullable<typeof s> => Boolean(s)),
    [preferences.savedSpaces, spaces]
  );

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthSuccess(null);
    setAuthLoading(true);

    try {
      const endpoint =
        authTab === "signin" ? "/api/auth/login" : "/api/auth/register";
      const payload =
        authTab === "signin"
          ? { email: email.trim(), password }
          : {
              name: name.trim(),
              email: email.trim(),
              password,
              accountType,
              organizationName:
                accountType === "operator" ? organizationName.trim() : undefined,
            };

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json().catch(() => ({}))) as {
        user?: SessionUser;
        error?: string;
      };
      if (!res.ok || !data.user) {
        setAuthError(data.error || "Authentication failed. Please try again.");
        return;
      }

      setAuthUser(data.user);
      await refreshAll();
      setAuthSuccess(
        authTab === "signin"
          ? `Signed in as ${data.user.name}.`
          : `Account created for ${data.user.name}.`
      );
      setPassword("");

      if (redirectTarget) {
        router.push(redirectTarget);
      }
    } catch {
      setAuthError("Network error while authenticating.");
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSignOut = async () => {
    setAuthLoading(true);
    setAuthError(null);
    setAuthSuccess(null);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      setAuthUser(null, []);
      setFetchedSubs(null);
      await refreshAll();
      setAuthSuccess("You have signed out.");
    } catch {
      setAuthError("Unable to sign out right now.");
    } finally {
      setAuthLoading(false);
    }
  };

  const handleCancelSubscription = async (sub: Subscription) => {
    setSubCancelling(sub.id);
    setSubError(null);
    setSubMessage(null);
    try {
      const res = await fetch("/api/saas/subscriptions", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "cancel",
          subscriptionId: sub.id,
          id: sub.id,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setSubError(data.error || "Failed to cancel subscription.");
        return;
      }
      await refreshAll();
      const refreshed = await fetch("/api/saas/subscriptions")
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null);
      if (refreshed?.subscriptions) {
        setFetchedSubs(refreshed.subscriptions);
      }
      setSubMessage("Subscription cancelled.");
    } catch {
      setSubError("Network error cancelling subscription.");
    } finally {
      setSubCancelling(null);
    }
  };

  const handleResetCache = () => {
    resetDemoData();
    setResetDone(true);
    setTimeout(() => setResetDone(false), 3500);
  };

  return (
    <div className="min-h-screen bg-[var(--cg-cream)]">
      {/* Topographic Obsidian Hero */}
      <section className="relative overflow-hidden bg-[var(--cg-ink)] text-[var(--cg-cream)] px-5 sm:px-10 lg:px-14 py-12 border-b-2 border-[var(--cg-coral)]">
        <TopographicPattern variant="obsidian" />
        <div className="relative z-10 max-w-7xl mx-auto flex flex-wrap items-end justify-between gap-6">
          <div className="space-y-3 min-w-0">
            <div className="inline-flex items-center gap-2 text-xs font-mono uppercase tracking-widest text-[var(--cg-coral)]">
              <User className="w-4 h-4" aria-hidden="true" />
              Account, Memberships &amp; Preferences
            </div>
            <h1 className="font-display text-[clamp(2.5rem,7.2vw,5.25rem)] leading-[0.86] break-words">
              {user ? user.name : "YOUR PROFILE"}
            </h1>
            <p className="font-editorial italic text-lg text-[var(--cg-cream)]/85 max-w-2xl">
              {user
                ? `Signed in as ${user.email} (${user.role.toUpperCase()}). Manage subscriptions, saved spaces, and city preferences.`
                : "Sign in or register to unlock visitor day passes, operator space hosting, and persistent multi-device bookings."}
            </p>
          </div>

          {user && (
            <div className="flex flex-wrap gap-3">
              {(user.role === "operator" || user.role === "admin") && (
                <Link
                  href="/operator"
                  className="group inline-flex items-center gap-1.5 px-4 py-2.5 bg-[var(--cg-coral)] text-[var(--cg-ink)] font-display text-base tracking-wide hover:bg-[var(--cg-cream)] transition-colors"
                >
                  <span>OPERATOR PORTAL</span>
                  <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1" />
                </Link>
              )}
              {user.role === "admin" && (
                <Link
                  href="/admin"
                  className="group inline-flex items-center gap-1.5 px-4 py-2.5 bg-[var(--cg-amber)] text-[var(--cg-ink)] font-display text-base tracking-wide hover:bg-[var(--cg-cream)] transition-colors"
                >
                  <span>ADMIN CONSOLE</span>
                  <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1" />
                </Link>
              )}
              <button
                type="button"
                disabled={authLoading}
                onClick={handleSignOut}
                className="inline-flex items-center gap-2 px-4 py-2.5 border border-[var(--cg-cream)]/40 text-xs font-mono uppercase tracking-wider hover:bg-[var(--cg-crimson)] hover:border-[var(--cg-crimson)] transition-colors cursor-pointer"
              >
                <LogOut className="w-4 h-4" aria-hidden="true" />
                Sign Out
              </button>
            </div>
          )}
        </div>
      </section>

      <div className="max-w-7xl mx-auto px-5 sm:px-10 lg:px-14 py-10 grid lg:grid-cols-12 gap-8 items-start">
        {/* Left Column: Auth OR Account + Subscriptions */}
        <div className="lg:col-span-7 space-y-6 min-w-0">
          {authSuccess && (
            <div className="bg-[var(--cg-surface)] border-2 border-[#2D6A4F] px-4 py-3 text-sm text-[#2D6A4F] flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{authSuccess}</span>
            </div>
          )}

          {!user ? (
            <section className="bg-[var(--cg-surface)] border-2 border-[var(--cg-ink)] p-5 sm:p-8 space-y-6">
              {redirectTarget && (
                <div className="bg-[var(--cg-amber)]/20 border border-[var(--cg-amber)] px-4 py-2.5 text-xs font-mono text-[var(--cg-ink)]">
                  Sign in or register to continue to{" "}
                  <strong>{redirectTarget}</strong>.
                </div>
              )}

              <div className="flex border-b-2 border-[var(--cg-ink)]">
                <button
                  type="button"
                  onClick={() => {
                    setAuthTab("signin");
                    setAuthError(null);
                  }}
                  className={`flex-1 py-3 font-display text-xl tracking-wide flex items-center justify-center gap-2 border-b-2 -mb-[2px] transition-colors cursor-pointer ${
                    authTab === "signin"
                      ? "border-[var(--cg-crimson)] bg-[var(--cg-crimson)] text-[var(--cg-cream)]"
                      : "border-transparent text-[var(--cg-muted)] hover:text-[var(--cg-ink)]"
                  }`}
                >
                  <LogIn className="w-4 h-4" aria-hidden="true" />
                  <span>SIGN IN</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthTab("register");
                    setAuthError(null);
                  }}
                  className={`flex-1 py-3 font-display text-xl tracking-wide flex items-center justify-center gap-2 border-b-2 -mb-[2px] transition-colors cursor-pointer ${
                    authTab === "register"
                      ? "border-[var(--cg-crimson)] bg-[var(--cg-crimson)] text-[var(--cg-cream)]"
                      : "border-transparent text-[var(--cg-muted)] hover:text-[var(--cg-ink)]"
                  }`}
                >
                  <UserPlus className="w-4 h-4" aria-hidden="true" />
                  <span>REGISTER</span>
                </button>
              </div>

              {authError && (
                <div className="bg-[var(--cg-crimson)]/10 border border-[var(--cg-crimson)] px-4 py-3 text-sm text-[var(--cg-crimson)] font-medium">
                  {authError}
                </div>
              )}

              <button
                type="button"
                onClick={async () => {
                  const supabase = createSupabaseBrowserClient();
                  await supabase.auth.signInWithOAuth({
                    provider: "google",
                    options: {
                      redirectTo: `${window.location.origin}/auth/callback`,
                    },
                  });
                }}
                className="w-full py-2.5 px-4 bg-[var(--cg-ink)] text-[var(--cg-cream)] font-display text-base tracking-wide hover:bg-[var(--cg-crimson)] transition-colors cursor-pointer mb-4"
              >
                CONTINUE WITH GOOGLE
              </button>

              <form onSubmit={handleAuthSubmit} className="space-y-4">
                {authTab === "register" && (
                  <div>
                    <label
                      htmlFor="auth-name"
                      className="block text-xs font-mono uppercase text-[var(--cg-muted)] mb-1.5"
                    >
                      Full Name *
                    </label>
                    <input
                      id="auth-name"
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Aarav Kulkarni"
                      className="w-full border border-[var(--cg-border)] bg-[var(--cg-cream)] px-3.5 py-2.5 text-sm text-[var(--cg-ink)]"
                    />
                  </div>
                )}

                <div>
                  <label
                    htmlFor="auth-email"
                    className="block text-xs font-mono uppercase text-[var(--cg-muted)] mb-1.5"
                  >
                    Email Address *
                  </label>
                  <input
                    id="auth-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full border border-[var(--cg-border)] bg-[var(--cg-cream)] px-3.5 py-2.5 text-sm text-[var(--cg-ink)]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="auth-password"
                    className="block text-xs font-mono uppercase text-[var(--cg-muted)] mb-1.5"
                  >
                    Password * {authTab === "register" && "(min 8 characters)"}
                  </label>
                  <input
                    id="auth-password"
                    type="password"
                    required
                    minLength={authTab === "register" ? 8 : 1}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full border border-[var(--cg-border)] bg-[var(--cg-cream)] px-3.5 py-2.5 text-sm text-[var(--cg-ink)]"
                  />
                </div>

                {authTab === "register" && (
                  <>
                    <div>
                      <span className="block text-xs font-mono uppercase text-[var(--cg-muted)] mb-1.5">
                        Account Type
                      </span>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <button
                          type="button"
                          onClick={() => setAccountType("user")}
                          className={`p-3 border-2 text-left transition-colors cursor-pointer ${
                            accountType === "user"
                              ? "border-[var(--cg-crimson)] bg-[var(--cg-crimson)]/10"
                              : "border-[var(--cg-border)] bg-[var(--cg-cream)]"
                          }`}
                        >
                          <div className="font-display text-base text-[var(--cg-ink)]">
                            VISITOR
                          </div>
                          <div className="text-xs text-[var(--cg-muted)]">
                            Plan visits, passes &amp; civic reports
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => setAccountType("operator")}
                          className={`p-3 border-2 text-left transition-colors cursor-pointer ${
                            accountType === "operator"
                              ? "border-[var(--cg-crimson)] bg-[var(--cg-crimson)]/10"
                              : "border-[var(--cg-border)] bg-[var(--cg-cream)]"
                          }`}
                        >
                          <div className="font-display text-base text-[var(--cg-ink)]">
                            OPERATOR / HOST
                          </div>
                          <div className="text-xs text-[var(--cg-muted)]">
                            List spaces, approve bookings &amp; earn
                          </div>
                        </button>
                      </div>
                    </div>

                    {accountType === "operator" && (
                      <div>
                        <label
                          htmlFor="auth-org"
                          className="block text-xs font-mono uppercase text-[var(--cg-muted)] mb-1.5"
                        >
                          Organization / Park Trust Name
                        </label>
                        <input
                          id="auth-org"
                          type="text"
                          value={organizationName}
                          onChange={(e) => setOrganizationName(e.target.value)}
                          placeholder="e.g., Deccan Parks Trust"
                          className="w-full border border-[var(--cg-border)] bg-[var(--cg-cream)] px-3.5 py-2.5 text-sm text-[var(--cg-ink)]"
                        />
                      </div>
                    )}
                  </>
                )}

                <button
                  type="submit"
                  disabled={authLoading}
                  className="group w-full py-3 bg-[var(--cg-crimson)] text-[var(--cg-cream)] font-display text-xl tracking-wide hover:bg-[var(--cg-crimson-deep)] transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  {authLoading && (
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  )}
                  <span>
                    {authTab === "signin"
                      ? "SIGN IN TO COMMONGROUND"
                      : "CREATE ACCOUNT"}
                  </span>
                  {!authLoading && (
                    <ArrowRight
                      className="w-4 h-4 transition-transform group-hover:translate-x-1"
                      aria-hidden="true"
                    />
                  )}
                </button>
              </form>
            </section>
          ) : (
            <>
              {/* Account Overview Card */}
              <section className="bg-[var(--cg-surface)] border-2 border-[var(--cg-ink)] p-5 sm:p-6 space-y-4">
                <div className="flex items-start justify-between gap-4 flex-wrap">
                  <div className="min-w-0">
                    <div className="text-xs font-mono uppercase tracking-wider text-[var(--cg-crimson)]">
                      Signed-In Member
                    </div>
                    <h2 className="font-display text-3xl text-[var(--cg-ink)] mt-1 break-words">
                      {user.name}
                    </h2>
                    <p className="text-sm text-[var(--cg-muted)] break-all">
                      {user.email}
                    </p>
                    {user.organizationName && (
                      <p className="inline-flex items-center gap-1.5 text-xs font-mono text-[var(--cg-ink)] mt-2 bg-[var(--cg-cream)] border border-[var(--cg-border)] px-2.5 py-1">
                        <Building2 className="w-3.5 h-3.5 text-[var(--cg-teal)]" />
                        {user.organizationName}
                      </p>
                    )}
                  </div>
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-[var(--cg-ink)] text-[var(--cg-cream)] text-xs font-mono uppercase tracking-wider">
                    <Shield className="w-3.5 h-3.5 text-[var(--cg-amber)]" />
                    {user.role}
                  </span>
                </div>

                {user.role === "user" && (
                  <div className="bg-[var(--cg-cream)] border border-[var(--cg-border)] p-4 flex flex-wrap items-center justify-between gap-3">
                    <p className="text-xs text-[var(--cg-muted)]">
                      Manage a park, ground, or venue? Upgrade to an Operator
                      account in one step.
                    </p>
                    <Link
                      href="/operator"
                      className="group inline-flex items-center gap-1.5 px-3.5 py-2 bg-[var(--cg-ink)] text-[var(--cg-cream)] text-xs font-mono uppercase tracking-wider hover:bg-[var(--cg-crimson)] transition-colors"
                    >
                      <span>Become an Operator</span>
                      <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-1" />
                    </Link>
                  </div>
                )}
              </section>

              {/* Active Subscriptions Panel */}
              <section className="bg-[var(--cg-surface)] border-2 border-[var(--cg-ink)] p-5 sm:p-6 space-y-4">
                <div className="flex items-center justify-between gap-3 flex-wrap border-b border-[var(--cg-border)] pb-3">
                  <div className="flex items-center gap-2">
                    <CreditCard className="w-5 h-5 text-[var(--cg-crimson)]" />
                    <h2 className="font-display text-2xl text-[var(--cg-ink)]">
                      SUBSCRIPTIONS &amp; PASSES
                    </h2>
                  </div>
                  <Link
                    href="/pricing"
                    className="group inline-flex items-center gap-1 text-xs font-mono uppercase tracking-wider text-[var(--cg-crimson)] underline underline-offset-4 hover:text-[var(--cg-coral)]"
                  >
                    <span>Browse Plans</span>
                    <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-1" />
                  </Link>
                </div>

                {subMessage && (
                  <p className="text-xs text-[#2D6A4F] font-medium">
                    {subMessage}
                  </p>
                )}
                {subError && (
                  <p className="text-xs text-[var(--cg-crimson)] font-medium">
                    {subError}
                  </p>
                )}

                {displayedSubs.length === 0 ? (
                  <div className="bg-[var(--cg-cream)] border border-[var(--cg-border)] p-5 space-y-3">
                    <p className="text-sm text-[var(--cg-muted)]">
                      You are currently on the free Visitor tier with no active
                      paid subscriptions.
                    </p>
                    <Link
                      href="/pricing"
                      className="group inline-flex items-center gap-1.5 px-4 py-2 bg-[var(--cg-crimson)] text-[var(--cg-cream)] font-display text-base tracking-wide hover:bg-[var(--cg-crimson-deep)] transition-colors"
                    >
                      <span>UPGRADE TO VISITOR PLUS OR PRO</span>
                      <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1" />
                    </Link>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {displayedSubs.map((sub) => {
                      const plan = availablePlans.find(
                        (p) => p.id === sub.planId
                      );
                      const renewDate = new Date(
                        sub.renewsAt
                      ).toLocaleDateString("en-US", {
                        day: "numeric",
                        month: "short",
                        year: "numeric",
                      });
                      return (
                        <div
                          key={sub.id}
                          className="bg-[var(--cg-cream)] border border-[var(--cg-border)] p-4 flex flex-wrap items-center justify-between gap-4"
                        >
                          <div className="space-y-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-display text-xl text-[var(--cg-ink)]">
                                {plan?.name || sub.planId}
                              </span>
                              <span
                                className={`px-2 py-0.5 text-[11px] font-mono uppercase border ${
                                  sub.status === "active"
                                    ? "bg-[#2D6A4F]/15 text-[#2D6A4F] border-[#2D6A4F]/30"
                                    : "bg-black/5 text-[var(--cg-muted)] border-[var(--cg-border)]"
                                }`}
                              >
                                {sub.status} · {sub.billingCycle}
                              </span>
                            </div>
                            <div className="text-xs text-[var(--cg-muted)] flex flex-wrap gap-3">
                              {sub.audience === "visitor" && (
                                <span className="inline-flex items-center gap-1 font-medium text-[var(--cg-ink)]">
                                  <Ticket className="w-3.5 h-3.5 text-[var(--cg-crimson)]" />
                                  {sub.remainingDayPasses} day pass
                                  {sub.remainingDayPasses === 1 ? "" : "es"}{" "}
                                  remaining
                                </span>
                              )}
                              <span>
                                {sub.status === "active"
                                  ? `Renews ${renewDate}`
                                  : "Cancelled"}
                              </span>
                            </div>
                          </div>

                          {sub.status === "active" && (
                            <button
                              type="button"
                              disabled={subCancelling === sub.id}
                              onClick={() => handleCancelSubscription(sub)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-[var(--cg-crimson)] text-xs font-mono uppercase text-[var(--cg-crimson)] hover:bg-[var(--cg-crimson)] hover:text-[var(--cg-cream)] transition-colors cursor-pointer disabled:opacity-50"
                            >
                              {subCancelling === sub.id ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <XCircle className="w-3.5 h-3.5" />
                              )}
                              Cancel
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            </>
          )}
        </div>

        {/* Right Column: City Preferences, Saved Spaces & Local Cache */}
        <div className="lg:col-span-5 space-y-6 min-w-0">
          {/* Preferred City & Saved Spaces */}
          <section className="bg-[var(--cg-surface)] border-2 border-[var(--cg-ink)] p-5 sm:p-6 space-y-5">
            <div className="border-b border-[var(--cg-border)] pb-3">
              <div className="flex items-center gap-2">
                <MapPin className="w-5 h-5 text-[var(--cg-teal)]" />
                <h2 className="font-display text-2xl text-[var(--cg-ink)]">
                  CITY &amp; SAVED SPACES
                </h2>
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="profile-city"
                className="block text-xs font-mono uppercase text-[var(--cg-muted)]"
              >
                Preferred City
              </label>
              <select
                id="profile-city"
                value={selectedCity ?? ""}
                onChange={(e) => setSelectedCity(e.target.value || null)}
                className="w-full border border-[var(--cg-border)] bg-[var(--cg-cream)] px-3 py-2.5 text-sm text-[var(--cg-ink)]"
              >
                <option value="">All Global Cities</option>
                {cities.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-mono uppercase text-[var(--cg-muted)] flex items-center gap-1.5">
                  <Bookmark className="w-3.5 h-3.5 text-[var(--cg-crimson)]" />
                  Saved Spaces ({savedSpaceObjects.length})
                </span>
                <Link
                  href="/explore"
                  className="text-xs font-mono uppercase text-[var(--cg-crimson)] underline"
                >
                  Explore
                </Link>
              </div>

              {savedSpaceObjects.length === 0 ? (
                <p className="text-xs text-[var(--cg-muted)] bg-[var(--cg-cream)] border border-[var(--cg-border)] p-3">
                  No saved spaces yet. Bookmark any space from Explore or its
                  detail page.
                </p>
              ) : (
                <div className="space-y-2">
                  {savedSpaceObjects.map((sp) => (
                    <div
                      key={sp.id}
                      className="bg-[var(--cg-cream)] border border-[var(--cg-border)] p-3 flex items-center justify-between gap-3"
                    >
                      <Link
                        href={`/spaces/${sp.id}`}
                        className="min-w-0 hover:text-[var(--cg-crimson)]"
                      >
                        <div className="text-sm font-semibold text-[var(--cg-ink)] truncate">
                          {sp.name}
                        </div>
                        <div className="text-xs text-[var(--cg-muted)]">
                          {sp.locality}, {sp.city}
                        </div>
                      </Link>
                      <button
                        type="button"
                        onClick={() => toggleSaveSpace(sp.id)}
                        aria-label={`Remove ${sp.name} from saved spaces`}
                        className="p-1.5 text-[var(--cg-muted)] hover:text-[var(--cg-crimson)] cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>

          {/* Local Browser Cache Reset */}
          <section className="bg-[var(--cg-surface)] border-2 border-[var(--cg-ink)] p-5 sm:p-6 space-y-4">
            <h2 className="font-display text-2xl text-[var(--cg-ink)]">
              LOCAL BROWSER CACHE
            </h2>
            <p className="text-xs text-[var(--cg-muted)] leading-relaxed">
              Clears your browser&apos;s local preference cache (preferred city,
              saved bookmarks, and local draft cache). Shared server records —
              including accounts, paid bookings, subscriptions, and published
              signals ({signals.length} loaded) — remain safely persisted on the
              server.
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={handleResetCache}
                className="inline-flex items-center gap-2 px-4 py-2.5 bg-[var(--cg-coral)] text-[var(--cg-ink)] border border-[var(--cg-ink)] font-display text-base tracking-wide hover:bg-[var(--cg-coral-hover)] transition-colors cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                RESET LOCAL CACHE
              </button>
              {resetDone && (
                <span className="inline-flex items-center gap-1.5 text-xs font-mono text-[#2D6A4F]">
                  <CheckCircle2 className="w-4 h-4" />
                  Local cache reset!
                </span>
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}

export default function ProfilePage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[var(--cg-cream)] p-10 text-center font-mono text-xs uppercase tracking-widest text-[var(--cg-muted)]">
          Loading Profile...
        </div>
      }
    >
      <ProfileInner />
    </Suspense>
  );
}
