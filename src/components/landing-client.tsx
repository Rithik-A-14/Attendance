"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Button } from "@heroui/react";
import { ArrowRight, CheckCircle2, Lock, MapPin, ShieldAlert } from "lucide-react";

type WorkflowStageKey = "roster" | "projector" | "audit";

const WORKFLOW_STAGES: Record<
  WorkflowStageKey,
  {
    step: string;
    title: string;
    summary: string;
    details: { label: string; value: string }[];
  }
> = {
  roster: {
    step: "01",
    title: "Upload Any Student Roster",
    summary:
      "Import .xlsx, .xls, or .csv files regardless of header row position or column naming. Unmapped columns stay preserved in course_students.extra for attendance exports.",
    details: [
      { label: "Supported Formats", value: ".xlsx, .xls, .csv (SheetJS)" },
      { label: "Enrollment Modes", value: "Strict Roster or Open Walk-In" },
      { label: "Email Domain Guard", value: "@veltech.edu.in (Zod + DB Trigger)" },
    ],
  },
  projector: {
    step: "02",
    title: "Project Static Session QR",
    summary:
      "Start a live session to project a high-contrast HMAC-SHA256 signed QR code. The QR stays static while the session is active and locks immediately when the teacher ends class.",
    details: [
      { label: "Token Signing", value: "HMAC-SHA256 (32+ char secret)" },
      { label: "Default Geofence", value: "300m radius (10m–5000m editable)" },
      { label: "Live Sync", value: "Supabase Realtime (postgres_changes)" },
    ],
  },
  audit: {
    step: "03",
    title: "Audit Selfies & Export CSV",
    summary:
      "Review incoming check-ins with distance-from-room, private signed selfie previews, instant Present/Excused/Rejected overrides, and one-click CSV attendance exports.",
    details: [
      { label: "Selfie Storage", value: "Private bucket · Signed URLs only" },
      { label: "Max Capture Size", value: "960px JPEG · 2 MB server cap" },
      { label: "Retention Cron", value: "Daily 03:00 UTC (30-day purge)" },
    ],
  },
};

export function LandingClient() {
  const heroTrackRef = useRef<HTMLDivElement | null>(null);
  const [scrollProgress, setScrollProgress] = useState(0);

  // Interactive Check-In Simulator state
  const [distanceM, setDistanceM] = useState(48);
  const [radiusM, setRadiusM] = useState(300);
  const [sessionActive, setSessionActive] = useState(true);
  const [strictRoster, setStrictRoster] = useState(true);
  const [enrolled, setEnrolled] = useState(true);
  const [deviceReused, setDeviceReused] = useState(false);

  // Interactive Workflow Stage state
  const [activeStage, setActiveStage] = useState<WorkflowStageKey>("roster");

  useEffect(() => {
    const reduced =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (reduced) {
      setScrollProgress(0);
      return;
    }

    let rafId = 0;
    const updateProgress = () => {
      const track = heroTrackRef.current;
      if (!track) return;
      const rect = track.getBoundingClientRect();
      const scrollable = Math.max(1, rect.height - window.innerHeight);
      const raw = Math.min(1, Math.max(0, -rect.top / scrollable));
      setScrollProgress(raw);
    };

    const onScroll = () => {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(updateProgress);
    };

    updateProgress();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);

  const simResult = useMemo(() => {
    if (!sessionActive) {
      return {
        ok: false,
        status: "403 Forbidden",
        title: "Session Closed",
        message: "This attendance session has already ended.",
        failedStep: 2,
      };
    }
    if (distanceM > radiusM) {
      return {
        ok: false,
        status: "403 Forbidden",
        title: "Outside Classroom Geofence",
        message: `Outside classroom geofence (${distanceM}m away; allowed radius is ${radiusM}m). Move closer and retry GPS.`,
        failedStep: 3,
      };
    }
    if (strictRoster && !enrolled) {
      return {
        ok: false,
        status: "403 Forbidden",
        title: "Not in Classroom Roster",
        message: "Strict roster mode is enabled and this student is not enrolled.",
        failedStep: 4,
      };
    }
    if (deviceReused) {
      return {
        ok: false,
        status: "409 Conflict",
        title: "Device Lock Triggered",
        message:
          "Already checked in with this roll number/email, or this device was already used in this session.",
        failedStep: 5,
      };
    }
    return {
      ok: true,
      status: "201 Created",
      title: "Attendance Recorded (Present)",
      message: `Verified ${distanceM}m from room center. Selfie stored in private bucket and att_device_id cookie locked.`,
      failedStep: 0,
    };
  }, [sessionActive, distanceM, radiusM, strictRoster, enrolled, deviceReused]);

  const pipelineSteps = [
    "HMAC-SHA256 QR Signature",
    "Active Session Status",
    `Haversine Geofence (<= ${radiusM}m)`,
    strictRoster ? "Strict Roster Match" : "Open Enrollment",
    "Device Hash & Private Selfie",
  ];

  const heroImageScale = 1 + scrollProgress * 0.08;
  const heroTextTranslateY = -scrollProgress * 44;
  const heroTextOpacity = Math.max(0.15, 1 - scrollProgress * 0.9);
  const currentStage = WORKFLOW_STAGES[activeStage];

  return (
    <div
      className="min-h-screen bg-[#0B1112] text-[#F1F5F4]"
      style={{ fontFamily: "var(--font-display), ui-sans-serif, system-ui, sans-serif" }}
    >
      {/* Top Navigation */}
      <header className="fixed inset-x-0 top-0 z-40 border-b border-white/10 bg-[#0B1112]/75 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-3.5">
          <Link href="/" className="flex items-center gap-2.5 text-sm font-bold tracking-tight text-[#F1F5F4]">
            <span className="inline-block h-2.5 w-2.5 rounded-sm bg-[#2DD4BF]" aria-hidden="true" />
            <span>Attendance · Vel Tech</span>
          </Link>

          <nav aria-label="Primary" className="hidden items-center gap-7 text-xs font-medium text-[#CBD5D4] md:flex">
            <a href="#simulator" className="transition hover:text-[#F1F5F4]">
              Live Simulator
            </a>
            <a href="#workflow" className="transition hover:text-[#F1F5F4]">
              Workflow
            </a>
            <a href="#specs" className="transition hover:text-[#F1F5F4]">
              Specs
            </a>
          </nav>

          <div className="flex items-center gap-3">
            <Link
              href="/login"
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#0F766E] px-4 py-2 text-xs font-bold text-white transition hover:bg-[#14B8A6] hover:text-[#091414]"
            >
              Open Demo — $0
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </header>

      {/* Continuous Scroll Storytelling Hero (165vh pinned track) */}
      <div ref={heroTrackRef} className="relative h-[155vh]">
        <section className="sticky top-0 flex h-dvh w-full items-end overflow-hidden bg-[#0B1112]">
          {/* Background + Midground Subject Layer */}
          <div
            className="absolute inset-0 will-change-transform"
            style={{ transform: `scale(${heroImageScale})` }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/images/hero-classroom.jpg"
              alt="University lecture hall with a student scanning a projected QR attendance code"
              className="h-full w-full object-cover object-center"
            />
          </div>

          {/* Unified Dark Bottom-Left Gradient Overlay (~70%+ bottom legibility) */}
          <div
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                "linear-gradient(to top, rgba(11,17,18,0.92) 0%, rgba(11,17,18,0.68) 34%, rgba(11,17,18,0.28) 65%, rgba(11,17,18,0.45) 100%)",
            }}
          />
          <div
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                "radial-gradient(circle at 15% 85%, rgba(11,17,18,0.78) 0%, rgba(11,17,18,0) 58%)",
            }}
          />

          {/* Bottom-Left Literal Headline & Single Sub-Sentence */}
          <div
            className="relative z-10 mx-auto w-full max-w-7xl px-6 pb-12 sm:pb-16 will-change-transform"
            style={{
              transform: `translateY(${heroTextTranslateY}px)`,
              opacity: heroTextOpacity,
            }}
          >
            <h1 className="max-w-5xl text-[clamp(2.75rem,7.2vw,6.875rem)] font-bold leading-[0.94] tracking-[-0.04em] text-[#F1F5F4]">
              Classroom attendance,
              <br />
              verified on site.
            </h1>

            <div className="mt-6 flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
              <p className="max-w-xl text-base font-medium leading-relaxed text-[#CBD5D4] sm:text-lg">
                Students scan the projected QR code from any phone browser—verified by server-side
                GPS geofencing, a live front selfie, and a per-device session lock.
              </p>

              <div className="flex flex-wrap items-center gap-3">
                <Link
                  href="/login"
                  className="inline-flex min-h-[48px] items-center gap-2 rounded-lg bg-[#2DD4BF] px-5 py-3 text-sm font-bold text-[#091414] transition hover:bg-[#5EEAD4]"
                >
                  Launch Demo Dashboard ($0 Free)
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
                <a
                  href="#simulator"
                  className="inline-flex min-h-[48px] items-center rounded-lg border border-white/25 bg-[#0B1112]/60 px-5 py-3 text-sm font-medium text-[#F1F5F4] backdrop-blur-sm transition hover:border-white/50"
                >
                  Test Check-In Rules
                </a>
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* Interactive Section 1: Server Check-In & Geofence Simulator */}
      <section id="simulator" className="relative z-10 border-t border-white/10 bg-[#0B1112] py-20">
        <div className="mx-auto max-w-7xl px-6">
          <div className="max-w-2xl">
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#2DD4BF]">
              Interactive Verification Simulator
            </p>
            <h2 className="mt-3 text-3xl font-bold tracking-[-0.03em] text-[#F1F5F4] sm:text-5xl">
              Test what POST /api/checkin allows.
            </h2>
            <p className="mt-3 text-base text-[#9FB0AE]">
              Adjust student distance, geofence radius, roster mode, and device state to see how the
              server enforces every check-in rule.
            </p>
          </div>

          <div className="mt-10 grid gap-8 lg:grid-cols-12">
            {/* Controls */}
            <div className="space-y-6 rounded-2xl border border-white/12 bg-[#111B1C] p-6 lg:col-span-6">
              <div>
                <div className="flex items-center justify-between text-sm font-medium">
                  <label htmlFor="sim-distance" className="text-[#F1F5F4]">
                    Student Distance from Classroom
                  </label>
                  <span className="font-mono tabular-nums text-[#2DD4BF]">{distanceM}m</span>
                </div>
                <input
                  id="sim-distance"
                  type="range"
                  min={0}
                  max={600}
                  step={5}
                  value={distanceM}
                  onChange={(e) => setDistanceM(Number(e.target.value))}
                  className="mt-3 w-full accent-[#2DD4BF]"
                />
                <div className="mt-1 flex justify-between font-mono text-[11px] text-[#7D918F]">
                  <span>0m (front row)</span>
                  <span>300m default</span>
                  <span>600m (off-site)</span>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between text-sm font-medium">
                  <label htmlFor="sim-radius" className="text-[#F1F5F4]">
                    Classroom Geofence Radius
                  </label>
                  <span className="font-mono tabular-nums text-[#F1F5F4]">{radiusM}m</span>
                </div>
                <input
                  id="sim-radius"
                  type="range"
                  min={50}
                  max={500}
                  step={25}
                  value={radiusM}
                  onChange={(e) => setRadiusM(Number(e.target.value))}
                  className="mt-3 w-full accent-[#2DD4BF]"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => setSessionActive((v) => !v)}
                  className={`flex min-h-[44px] items-center justify-between rounded-xl border px-4 py-2.5 text-left text-xs font-medium transition ${
                    sessionActive
                      ? "border-[#2DD4BF]/50 bg-[#0F766E]/20 text-[#F1F5F4]"
                      : "border-red-400/40 bg-red-950/30 text-red-200"
                  }`}
                >
                  <span>Session Status</span>
                  <span className="font-mono font-bold">{sessionActive ? "active" : "closed"}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setDeviceReused((v) => !v)}
                  className={`flex min-h-[44px] items-center justify-between rounded-xl border px-4 py-2.5 text-left text-xs font-medium transition ${
                    !deviceReused
                      ? "border-white/15 bg-[#0B1112] text-[#F1F5F4]"
                      : "border-amber-400/50 bg-amber-950/30 text-amber-200"
                  }`}
                >
                  <span>Phone Cookie Lock</span>
                  <span className="font-mono font-bold">
                    {deviceReused ? "reused" : "unique"}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setStrictRoster((v) => !v)}
                  className="flex min-h-[44px] items-center justify-between rounded-xl border border-white/15 bg-[#0B1112] px-4 py-2.5 text-left text-xs font-medium text-[#F1F5F4] transition hover:border-white/30"
                >
                  <span>Strict Roster Mode</span>
                  <span className="font-mono font-bold text-[#2DD4BF]">
                    {strictRoster ? "ON" : "OFF"}
                  </span>
                </button>

                <button
                  type="button"
                  disabled={!strictRoster}
                  onClick={() => setEnrolled((v) => !v)}
                  className="flex min-h-[44px] items-center justify-between rounded-xl border border-white/15 bg-[#0B1112] px-4 py-2.5 text-left text-xs font-medium text-[#F1F5F4] transition hover:border-white/30 disabled:opacity-40"
                >
                  <span>Student in Sheet</span>
                  <span className="font-mono font-bold">
                    {enrolled ? "enrolled" : "missing"}
                  </span>
                </button>
              </div>
            </div>

            {/* Live Server Response */}
            <div className="flex flex-col justify-between rounded-2xl border border-white/12 bg-[#111B1C] p-6 lg:col-span-6">
              <div>
                <div className="flex items-center justify-between border-b border-white/10 pb-4">
                  <span className="font-mono text-xs text-[#9FB0AE]">POST /api/checkin</span>
                  <div className="flex items-center gap-2">
                    <Button
                      variant="tertiary"
                      size="sm"
                      onPress={() => {
                        setDistanceM(48);
                        setRadiusM(300);
                        setSessionActive(true);
                        setStrictRoster(true);
                        setEnrolled(true);
                        setDeviceReused(false);
                      }}
                    >
                      Reset
                    </Button>
                    <span
                      className={`rounded-md px-2.5 py-1 font-mono text-xs font-bold ${
                        simResult.ok
                          ? "bg-emerald-500/15 text-emerald-300"
                          : "bg-red-500/15 text-red-300"
                      }`}
                    >
                      {simResult.status}
                    </span>
                  </div>
                </div>

                <div className="mt-5 flex items-start gap-3">
                  {simResult.ok ? (
                    <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-400" aria-hidden="true" />
                  ) : (
                    <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-red-400" aria-hidden="true" />
                  )}
                  <div>
                    <h3 className="text-lg font-bold text-[#F1F5F4]">{simResult.title}</h3>
                    <p className="mt-1 text-sm leading-relaxed text-[#CBD5D4]">{simResult.message}</p>
                  </div>
                </div>

                <div className="mt-6 space-y-2">
                  {pipelineSteps.map((step, idx) => {
                    const stepNum = idx + 1;
                    const failedHere = simResult.failedStep === stepNum;
                    const skipped = simResult.failedStep > 0 && stepNum > simResult.failedStep;
                    return (
                      <div
                        key={step}
                        className={`flex items-center justify-between rounded-lg border px-3.5 py-2 text-xs ${
                          failedHere
                            ? "border-red-400/40 bg-red-950/30 text-red-200"
                            : skipped
                              ? "border-white/5 bg-[#0B1112]/40 text-[#6B7E7C]"
                              : "border-white/10 bg-[#0B1112] text-[#E2ECEA]"
                        }`}
                      >
                        <span className="font-medium">
                          {stepNum}. {step}
                        </span>
                        <span className="font-mono text-[11px]">
                          {failedHere ? "BLOCKED" : skipped ? "SKIPPED" : "PASS"}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Interactive Section 2: 3-Stage Classroom Workflow */}
      <section id="workflow" className="border-t border-white/10 bg-[#0E1718] py-20">
        <div className="mx-auto max-w-7xl px-6">
          <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#2DD4BF]">
                How It Runs
              </p>
              <h2 className="mt-2 text-3xl font-bold tracking-[-0.03em] text-[#F1F5F4] sm:text-4xl">
                Three steps from Excel roster to CSV export.
              </h2>
            </div>

            <div role="tablist" aria-label="Workflow stages" className="flex flex-wrap gap-2">
              {(Object.keys(WORKFLOW_STAGES) as WorkflowStageKey[]).map((key) => {
                const selected = activeStage === key;
                return (
                  <button
                    key={key}
                    role="tab"
                    type="button"
                    aria-selected={selected}
                    onClick={() => setActiveStage(key)}
                    className={`min-h-[44px] rounded-lg px-4 py-2 text-xs font-bold transition ${
                      selected
                        ? "bg-[#2DD4BF] text-[#091414]"
                        : "border border-white/15 bg-[#0B1112] text-[#CBD5D4] hover:border-white/35"
                    }`}
                  >
                    {WORKFLOW_STAGES[key].step} · {WORKFLOW_STAGES[key].title}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="mt-8 grid gap-8 rounded-2xl border border-white/12 bg-[#111B1C] p-6 sm:p-8 lg:grid-cols-12">
            <div className="lg:col-span-6">
              <span className="font-mono text-xs font-bold text-[#2DD4BF]">
                STEP {currentStage.step}
              </span>
              <h3 className="mt-2 text-2xl font-bold tracking-tight text-[#F1F5F4]">
                {currentStage.title}
              </h3>
              <p className="mt-3 text-base leading-relaxed text-[#CBD5D4]">
                {currentStage.summary}
              </p>
            </div>
            <div className="divide-y divide-white/10 rounded-xl border border-white/10 bg-[#0B1112] lg:col-span-6">
              {currentStage.details.map((item) => (
                <div key={item.label} className="flex items-center justify-between gap-4 px-4 py-3.5 text-sm">
                  <span className="text-[#9FB0AE]">{item.label}</span>
                  <span className="text-right font-mono text-xs font-bold text-[#F1F5F4]">
                    {item.value}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Concrete Numerical Specs */}
      <section id="specs" className="border-t border-white/10 bg-[#0B1112] py-20">
        <div className="mx-auto max-w-7xl px-6">
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#2DD4BF]">
            System Specifications
          </p>
          <h2 className="mt-2 text-3xl font-bold tracking-[-0.03em] text-[#F1F5F4] sm:text-4xl">
            Built for single-institution verification.
          </h2>

          <div className="mt-10 grid gap-px overflow-hidden rounded-2xl border border-white/12 bg-white/12 sm:grid-cols-2 lg:grid-cols-4">
            <div className="bg-[#111B1C] p-6">
              <MapPin className="h-5 w-5 text-[#2DD4BF]" aria-hidden="true" />
              <p className="mt-4 font-mono text-3xl font-bold tabular-nums text-[#F1F5F4]">300m</p>
              <p className="mt-1 text-sm font-medium text-[#CBD5D4]">Default Haversine Geofence</p>
              <p className="mt-2 text-xs text-[#8A9D9B]">
                Configurable from 10m to 5,000m per classroom with live session sync.
              </p>
            </div>
            <div className="bg-[#111B1C] p-6">
              <Lock className="h-5 w-5 text-[#2DD4BF]" aria-hidden="true" />
              <p className="mt-4 font-mono text-3xl font-bold tabular-nums text-[#F1F5F4]">
                @veltech.edu.in
              </p>
              <p className="mt-1 text-sm font-medium text-[#CBD5D4]">PostgreSQL Trigger Guard</p>
              <p className="mt-2 text-xs text-[#8A9D9B]">
                Enforced at UI, Zod API validation, and auth.users database insert trigger.
              </p>
            </div>
            <div className="bg-[#111B1C] p-6">
              <p className="mt-9 font-mono text-3xl font-bold tabular-nums text-[#F1F5F4]">2 MB</p>
              <p className="mt-1 text-sm font-medium text-[#CBD5D4]">Private Selfie Cap</p>
              <p className="mt-2 text-xs text-[#8A9D9B]">
                960px client JPEG compression, private Storage bucket, 30-day auto-purge cron.
              </p>
            </div>
            <div className="bg-[#111B1C] p-6">
              <p className="mt-9 font-mono text-3xl font-bold tabular-nums text-[#F1F5F4]">0</p>
              <p className="mt-1 text-sm font-medium text-[#CBD5D4]">Student App Installs</p>
              <p className="mt-2 text-xs text-[#8A9D9B]">
                Runs in any phone browser with HttpOnly device cookie binding per session.
              </p>
            </div>
          </div>
        </div>
      </section>

      <footer className="border-t border-white/10 bg-[#0B1112] py-8">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-6 text-xs text-[#8A9D9B]">
          <span>Attendance — Vel Tech Classroom Verification</span>
          <div className="flex items-center gap-5">
            <Link href="/login" className="font-medium text-[#CBD5D4] hover:text-[#F1F5F4]">
              Teacher Sign In
            </Link>
            <Link href="/privacy" className="font-medium text-[#2DD4BF] hover:underline">
              Privacy Policy
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
