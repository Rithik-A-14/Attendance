"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Button, Card, Chip, Tabs } from "@heroui/react";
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

  return (
    <div
      className="min-h-screen bg-slate-50 text-slate-900"
      style={{ fontFamily: "var(--font-display), ui-sans-serif, system-ui, sans-serif" }}
    >
      {/* Top Navigation */}
      <header className="fixed inset-x-0 top-0 z-40 border-b border-slate-200/80 bg-white/85 backdrop-blur-md">
        <div className="flex w-full items-center justify-between px-6 py-3.5 lg:px-10">
          <Link href="/" className="flex items-center gap-2.5 text-sm font-bold tracking-tight text-slate-900">
            <span className="inline-block h-2.5 w-2.5 rounded-sm bg-teal-700" aria-hidden="true" />
            <span>Attendance · Vel Tech</span>
          </Link>

          <nav aria-label="Primary" className="hidden items-center gap-7 text-xs font-medium text-slate-600 md:flex">
            <a href="#simulator" className="transition hover:text-slate-900">
              Live Simulator
            </a>
            <a href="#workflow" className="transition hover:text-slate-900">
              Workflow
            </a>
            <a href="#specs" className="transition hover:text-slate-900">
              Specs
            </a>
          </nav>

          <div className="flex items-center gap-3">
            <Link
              href="/login"
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-xs font-bold text-white transition hover:bg-teal-600"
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
            className="relative z-10 w-full px-6 pb-12 sm:pb-16 lg:px-10 will-change-transform"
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
      <section id="simulator" className="relative z-10 border-t border-slate-200 bg-slate-50 py-20">
        <div className="w-full px-6 lg:px-10">
          <div className="max-w-2xl">
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-teal-700">
              Interactive Verification Simulator
            </p>
            <h2 className="mt-3 text-3xl font-bold tracking-[-0.03em] text-slate-900 sm:text-5xl">
              Test what POST /api/checkin allows.
            </h2>
            <p className="mt-3 text-base text-slate-600">
              Adjust student distance, geofence radius, roster mode, and device state to see how the
              server enforces every check-in rule.
            </p>
          </div>

          <div className="mt-10 grid gap-8 lg:grid-cols-12">
            {/* Controls */}
            <Card className="space-y-6 border border-slate-200 bg-white p-6 shadow-sm lg:col-span-6">
              <div>
                <div className="flex items-center justify-between text-sm font-medium">
                  <label htmlFor="sim-distance" className="text-slate-900">
                    Student Distance from Classroom
                  </label>
                  <span className="font-mono tabular-nums text-teal-700">{distanceM}m</span>
                </div>
                <input
                  id="sim-distance"
                  type="range"
                  min={0}
                  max={600}
                  step={5}
                  value={distanceM}
                  onChange={(e) => setDistanceM(Number(e.target.value))}
                  className="mt-3 w-full accent-teal-700"
                />
                <div className="mt-1 flex justify-between font-mono text-[11px] text-slate-500">
                  <span>0m (front row)</span>
                  <span>300m default</span>
                  <span>600m (off-site)</span>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between text-sm font-medium">
                  <label htmlFor="sim-radius" className="text-slate-900">
                    Classroom Geofence Radius
                  </label>
                  <span className="font-mono tabular-nums text-slate-900">{radiusM}m</span>
                </div>
                <input
                  id="sim-radius"
                  type="range"
                  min={50}
                  max={500}
                  step={25}
                  value={radiusM}
                  onChange={(e) => setRadiusM(Number(e.target.value))}
                  className="mt-3 w-full accent-teal-700"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <Button
                  type="button"
                  variant={sessionActive ? "secondary" : "danger"}
                  onPress={() => setSessionActive((v) => !v)}
                  className="flex min-h-[44px] w-full items-center justify-between px-4 text-xs font-medium"
                >
                  <span>Session Status</span>
                  <span className="font-mono font-bold">{sessionActive ? "active" : "closed"}</span>
                </Button>

                <Button
                  type="button"
                  variant={!deviceReused ? "secondary" : "danger-soft"}
                  onPress={() => setDeviceReused((v) => !v)}
                  className="flex min-h-[44px] w-full items-center justify-between px-4 text-xs font-medium"
                >
                  <span>Phone Cookie Lock</span>
                  <span className="font-mono font-bold">
                    {deviceReused ? "reused" : "unique"}
                  </span>
                </Button>

                <Button
                  type="button"
                  variant="secondary"
                  onPress={() => setStrictRoster((v) => !v)}
                  className="flex min-h-[44px] w-full items-center justify-between px-4 text-xs font-medium"
                >
                  <span>Strict Roster Mode</span>
                  <span className="font-mono font-bold text-teal-700">
                    {strictRoster ? "ON" : "OFF"}
                  </span>
                </Button>

                <Button
                  type="button"
                  variant="secondary"
                  isDisabled={!strictRoster}
                  onPress={() => setEnrolled((v) => !v)}
                  className="flex min-h-[44px] w-full items-center justify-between px-4 text-xs font-medium"
                >
                  <span>Student in Sheet</span>
                  <span className="font-mono font-bold">
                    {enrolled ? "enrolled" : "missing"}
                  </span>
                </Button>
              </div>
            </Card>

            {/* Live Server Response */}
            <Card className="flex flex-col justify-between border border-slate-200 bg-white p-6 shadow-sm lg:col-span-6">
              <div>
                <div className="flex items-center justify-between border-b border-slate-200 pb-4">
                  <span className="font-mono text-xs text-slate-500">POST /api/checkin</span>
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
                    <Chip
                      variant="soft"
                      color={simResult.ok ? "success" : "danger"}
                      className="font-mono text-xs font-bold"
                    >
                      {simResult.status}
                    </Chip>
                  </div>
                </div>

                <div className="mt-5 flex items-start gap-3">
                  {simResult.ok ? (
                    <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" aria-hidden="true" />
                  ) : (
                    <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-red-600" aria-hidden="true" />
                  )}
                  <div>
                    <h3 className="text-lg font-bold text-slate-900">{simResult.title}</h3>
                    <p className="mt-1 text-sm leading-relaxed text-slate-600">{simResult.message}</p>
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
                            ? "border-red-300 bg-red-50 text-red-800"
                            : skipped
                              ? "border-slate-200 bg-slate-50 text-slate-400"
                              : "border-slate-200 bg-slate-50 text-slate-800"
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
            </Card>
          </div>
        </div>
      </section>

      {/* Interactive Section 2: 3-Stage Classroom Workflow */}
      <section id="workflow" className="border-t border-slate-200 bg-white py-20">
        <div className="w-full px-6 lg:px-10">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-teal-700">
              How It Runs
            </p>
            <h2 className="mt-2 text-3xl font-bold tracking-[-0.03em] text-slate-900 sm:text-4xl">
              Three steps from Excel roster to CSV export.
            </h2>
          </div>

          <Tabs defaultSelectedKey="roster" className="mt-8 w-full">
            <Tabs.ListContainer className="w-full">
              <Tabs.List
                aria-label="Workflow stages"
                className="grid w-full grid-cols-1 gap-1.5 rounded-xl bg-slate-100 p-1.5 sm:grid-cols-3"
              >
                {(Object.keys(WORKFLOW_STAGES) as WorkflowStageKey[]).map((key) => (
                  <Tabs.Tab
                    key={key}
                    id={key}
                    className="flex min-h-[44px] w-full items-center justify-center rounded-lg px-4 text-center text-xs font-bold"
                  >
                    {WORKFLOW_STAGES[key].step} · {WORKFLOW_STAGES[key].title}
                    <Tabs.Indicator />
                  </Tabs.Tab>
                ))}
              </Tabs.List>
            </Tabs.ListContainer>

            {(Object.keys(WORKFLOW_STAGES) as WorkflowStageKey[]).map((key) => {
              const stage = WORKFLOW_STAGES[key];
              return (
                <Tabs.Panel key={key} id={key} className="mt-6">
                  <Card className="grid gap-8 border border-slate-200 bg-slate-50 p-6 sm:p-8 lg:grid-cols-12">
                    <div className="lg:col-span-6">
                      <span className="font-mono text-xs font-bold text-teal-700">
                        STEP {stage.step}
                      </span>
                      <h3 className="mt-2 text-2xl font-bold tracking-tight text-slate-900">
                        {stage.title}
                      </h3>
                      <p className="mt-3 text-base leading-relaxed text-slate-600">
                        {stage.summary}
                      </p>
                    </div>
                    <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white lg:col-span-6">
                      {stage.details.map((item) => (
                        <div key={item.label} className="flex items-center justify-between gap-4 px-4 py-3.5 text-sm">
                          <span className="text-slate-600">{item.label}</span>
                          <span className="text-right font-mono text-xs font-bold text-slate-900">
                            {item.value}
                          </span>
                        </div>
                      ))}
                    </div>
                  </Card>
                </Tabs.Panel>
              );
            })}
          </Tabs>
        </div>
      </section>

      {/* Concrete Numerical Specs */}
      <section id="specs" className="border-t border-slate-200 bg-slate-50 py-20">
        <div className="w-full px-6 lg:px-10">
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-teal-700">
            System Specifications
          </p>
          <h2 className="mt-2 text-3xl font-bold tracking-[-0.03em] text-slate-900 sm:text-4xl">
            Built for single-institution verification.
          </h2>

          <div className="mt-10 grid gap-px overflow-hidden rounded-2xl border border-slate-200 bg-slate-200 sm:grid-cols-2 lg:grid-cols-4">
            <div className="bg-white p-6">
              <MapPin className="h-5 w-5 text-teal-700" aria-hidden="true" />
              <p className="mt-4 font-mono text-3xl font-bold tabular-nums text-slate-900">300m</p>
              <p className="mt-1 text-sm font-medium text-slate-700">Default Haversine Geofence</p>
              <p className="mt-2 text-xs text-slate-500">
                Configurable from 10m to 5,000m per classroom with live session sync.
              </p>
            </div>
            <div className="bg-white p-6">
              <Lock className="h-5 w-5 text-teal-700" aria-hidden="true" />
              <p className="mt-4 font-mono text-3xl font-bold tabular-nums text-slate-900">
                @veltech.edu.in
              </p>
              <p className="mt-1 text-sm font-medium text-slate-700">PostgreSQL Trigger Guard</p>
              <p className="mt-2 text-xs text-slate-500">
                Enforced at UI, Zod API validation, and auth.users database insert trigger.
              </p>
            </div>
            <div className="bg-white p-6">
              <p className="mt-9 font-mono text-3xl font-bold tabular-nums text-slate-900">2 MB</p>
              <p className="mt-1 text-sm font-medium text-slate-700">Private Selfie Cap</p>
              <p className="mt-2 text-xs text-slate-500">
                960px client JPEG compression, private Storage bucket, 30-day auto-purge cron.
              </p>
            </div>
            <div className="bg-white p-6">
              <p className="mt-9 font-mono text-3xl font-bold tabular-nums text-slate-900">0</p>
              <p className="mt-1 text-sm font-medium text-slate-700">Student App Installs</p>
              <p className="mt-2 text-xs text-slate-500">
                Runs in any phone browser with HttpOnly device cookie binding per session.
              </p>
            </div>
          </div>
        </div>
      </section>

      <footer className="border-t border-slate-200 bg-white py-8">
        <div className="flex w-full flex-wrap items-center justify-between gap-4 px-6 text-xs text-slate-500 lg:px-10">
          <span>© 2026 Rithik A. All rights reserved. · Attendance — Vel Tech Classroom Verification</span>
          <div className="flex items-center gap-5">
            <Link href="/login" className="font-medium text-slate-700 hover:text-slate-900">
              Teacher Sign In
            </Link>
            <Link href="/privacy" className="font-medium text-teal-700 hover:underline">
              Privacy Policy
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
