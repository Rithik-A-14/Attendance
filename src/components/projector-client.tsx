"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import QRCode from "qrcode";
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  Loader2,
  MapPin,
  Maximize2,
  Minimize2,
  Radio,
  RefreshCw,
  StopCircle,
  Users,
  ClipboardList,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";

export interface ProjectorSession {
  id: string;
  status: "active" | "closed";
  lat: number;
  lng: number;
  radius_m: number;
  qr_interval_sec: number;
  started_at: string;
  ended_at: string | null;
}

export interface ProjectorCourse {
  id: string;
  code: string;
  name: string;
}

interface ProjectorClientProps {
  initialSession: ProjectorSession;
  course: ProjectorCourse;
  initialCheckInCount: number;
  rosterCount: number;
}

function formatDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return hrs > 0 ? `${pad(hrs)}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
}

export function ProjectorClient({
  initialSession,
  course,
  initialCheckInCount,
  rosterCount,
}: ProjectorClientProps) {
  const [session, setSession] = useState<ProjectorSession>(initialSession);
  const [checkInCount, setCheckInCount] = useState<number>(initialCheckInCount);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [qrIntervalSec, setQrIntervalSec] = useState<number>(initialSession.qr_interval_sec);
  const [countdownMs, setCountdownMs] = useState<number>(initialSession.qr_interval_sec * 1000);
  const [elapsedSec, setElapsedSec] = useState<number>(() => {
    if (initialSession.status === "closed" && initialSession.ended_at) {
      return Math.max(
        0,
        Math.floor(
          (new Date(initialSession.ended_at).getTime() -
            new Date(initialSession.started_at).getTime()) /
            1000
        )
      );
    }
    return 0;
  });
  const [loadingQr, setLoadingQr] = useState<boolean>(initialSession.status === "active");
  const [error, setError] = useState<string | null>(null);
  const [ending, setEnding] = useState<boolean>(false);
  const [realtimeLive, setRealtimeLive] = useState<boolean>(false);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [lastCheckInRoll, setLastCheckInRoll] = useState<string | null>(null);

  const cycleStartedAtRef = useRef<number>(0);

  const refreshSessionSummary = useCallback(async () => {
    try {
      const res = await fetch(`/api/sessions/${session.id}`, { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      if (typeof data.checkInCount === "number") {
        setCheckInCount(data.checkInCount);
      }
      if (data.session?.status === "closed") {
        setSession((prev) => ({
          ...prev,
          status: "closed",
          ended_at: data.session.ended_at ?? prev.ended_at ?? new Date().toISOString(),
        }));
      }
    } catch {
      // Transient fetch errors will recover on the next Realtime event or sync tick.
    }
  }, [session.id]);

  const fetchQrToken = useCallback(
    async (signal?: AbortSignal) => {
      try {
        const res = await fetch(`/api/sessions/${session.id}/qr-token`, {
          cache: "no-store",
          signal,
        });
        const data = await res.json().catch(() => ({}));

        if (res.status === 409 || data.status === "closed") {
          setSession((prev) => ({
            ...prev,
            status: "closed",
            ended_at: prev.ended_at ?? new Date().toISOString(),
          }));
          setQrDataUrl(null);
          setLoadingQr(false);
          setError(null);
          return;
        }

        if (!res.ok) {
          throw new Error(data.error ?? "Unable to generate rotating QR token");
        }

        const nextQrUrl = await QRCode.toDataURL(data.checkInUrl, {
          width: 560,
          margin: 2,
          errorCorrectionLevel: "M",
          color: {
            dark: "#0f172a",
            light: "#ffffff",
          },
        });

        if (signal?.aborted) return;

        const nextInterval =
          typeof data.qrIntervalSec === "number" && data.qrIntervalSec >= 3
            ? data.qrIntervalSec
            : session.qr_interval_sec;

        setQrDataUrl(nextQrUrl);
        setQrIntervalSec(nextInterval);
        cycleStartedAtRef.current = Date.now();
        setCountdownMs(nextInterval * 1000);
        setLoadingQr(false);
        setError(null);
      } catch (err) {
        if (signal?.aborted) return;
        setLoadingQr(false);
        setError(err instanceof Error ? err.message : "Failed to load QR code");
      }
    },
    [session.id, session.qr_interval_sec]
  );

  // Rotating QR fetch + smooth countdown bar
  useEffect(() => {
    if (session.status !== "active") {
      return;
    }

    const controller = new AbortController();
    cycleStartedAtRef.current = Date.now();
    void fetchQrToken(controller.signal);

    const rotateIntervalId = window.setInterval(() => {
      void fetchQrToken(controller.signal);
    }, qrIntervalSec * 1000);

    const countdownTickId = window.setInterval(() => {
      const elapsed = Date.now() - cycleStartedAtRef.current;
      const remaining = Math.max(0, qrIntervalSec * 1000 - elapsed);
      setCountdownMs(remaining);
    }, 100);

    return () => {
      controller.abort();
      window.clearInterval(rotateIntervalId);
      window.clearInterval(countdownTickId);
    };
  }, [session.status, qrIntervalSec, fetchQrToken]);

  // Session elapsed timer
  useEffect(() => {
    const startMs = new Date(session.started_at).getTime();

    if (session.status === "closed") {
      if (session.ended_at) {
        const endMs = new Date(session.ended_at).getTime();
        setElapsedSec(Math.max(0, Math.floor((endMs - startMs) / 1000)));
      }
      return;
    }

    const updateElapsed = () => {
      setElapsedSec(Math.max(0, Math.floor((Date.now() - startMs) / 1000)));
    };
    updateElapsed();

    const timerId = window.setInterval(updateElapsed, 1000);
    return () => window.clearInterval(timerId);
  }, [session.status, session.started_at, session.ended_at]);

  // Supabase Realtime subscription for live check-ins
  useEffect(() => {
    const supabase = createClient();
    const channel = supabase
      .channel(`projector-attendance-${session.id}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "attendance_records",
          filter: `session_id=eq.${session.id}`,
        },
        (payload) => {
          if (payload.eventType === "INSERT") {
            const record = payload.new as { roll_no?: unknown; status?: unknown };
            if (typeof record?.roll_no === "string" && record?.status === "present") {
              setLastCheckInRoll(record.roll_no);
            }
          }
          void refreshSessionSummary();
        }
      )
      .subscribe((status) => {
        setRealtimeLive(status === "SUBSCRIBED");
      });

    const fallbackPollId =
      session.status === "active"
        ? window.setInterval(() => {
            void refreshSessionSummary();
          }, 10000)
        : null;

    return () => {
      if (fallbackPollId !== null) {
        window.clearInterval(fallbackPollId);
      }
      void supabase.removeChannel(channel);
    };
  }, [session.id, session.status, refreshSessionSummary]);

  // Track fullscreen changes cleanly
  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener("fullscreenchange", handleFullscreenChange);
    return () => document.removeEventListener("fullscreenchange", handleFullscreenChange);
  }, []);

  async function toggleFullscreen() {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Browser may block fullscreen if gesture/policy restricts it; safe no-op.
    }
  }

  async function handleEndSession() {
    if (ending || session.status === "closed") return;
    setEnding(true);
    setError(null);

    try {
      const res = await fetch(`/api/sessions/${session.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "closed" }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error ?? "Failed to end session");
      }
      setSession((prev) => ({
        ...prev,
        status: "closed",
        ended_at: data.session?.ended_at ?? new Date().toISOString(),
      }));
      setQrDataUrl(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to end session");
    } finally {
      setEnding(false);
    }
  }

  const remainingSec = Math.ceil(countdownMs / 1000);
  const progressPct = Math.max(0, Math.min(100, (countdownMs / (qrIntervalSec * 1000)) * 100));

  return (
    <div className="min-h-screen flex flex-col bg-slate-950 text-slate-50">
      <header className="border-b border-slate-800 bg-slate-900/90 px-6 py-4">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:bg-slate-700"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Dashboard
            </Link>
            <span className="rounded-md bg-teal-500/15 px-2.5 py-1 text-xs font-semibold tracking-wide text-teal-300 ring-1 ring-inset ring-teal-500/30">
              {course.code}
            </span>
            <h1 className="text-lg font-bold tracking-tight text-white sm:text-xl">
              {course.name}
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Link
              href={`/dashboard/sessions/${session.id}`}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-100 transition hover:bg-slate-700"
            >
              <ClipboardList className="h-4 w-4 text-teal-400" aria-hidden="true" />
              Live Roster &amp; Selfies
            </Link>

            <button
              type="button"
              onClick={toggleFullscreen}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-medium text-slate-200 transition hover:bg-slate-700"
              aria-label={isFullscreen ? "Exit fullscreen" : "Enter fullscreen"}
            >
              {isFullscreen ? (
                <Minimize2 className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Maximize2 className="h-4 w-4" aria-hidden="true" />
              )}
              <span className="hidden sm:inline">
                {isFullscreen ? "Exit Fullscreen" : "Fullscreen"}
              </span>
            </button>

            {session.status === "active" && (
              <button
                type="button"
                onClick={handleEndSession}
                disabled={ending}
                className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-red-500 disabled:opacity-50"
              >
                {ending ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <StopCircle className="h-4 w-4" aria-hidden="true" />
                )}
                End Session
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col justify-center px-6 py-8">
        {error && (
          <div
            role="alert"
            className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-500/40 bg-red-950/60 px-4 py-3 text-sm text-red-200"
          >
            <span>{error}</span>
            {session.status === "active" && (
              <button
                type="button"
                onClick={() => {
                  setLoadingQr(true);
                  void fetchQrToken();
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-500"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                Retry QR
              </button>
            )}
          </div>
        )}

        {session.status === "closed" ? (
          <section className="mx-auto w-full max-w-2xl rounded-2xl border border-slate-800 bg-slate-900 p-8 text-center">
            <CheckCircle2 className="mx-auto h-12 w-12 text-teal-400" aria-hidden="true" />
            <h2 className="mt-4 text-3xl font-bold tracking-tight text-white">Session Closed</h2>
            <p className="mt-2 text-sm text-slate-300">
              QR check-ins are locked. Review student selfies, override statuses, or export the
              attendance CSV.
            </p>

            <div className="mt-8 grid gap-4 sm:grid-cols-2">
              <div className="rounded-xl border border-slate-800 bg-slate-950 p-5">
                <p className="text-xs font-medium uppercase tracking-wider text-slate-400">
                  Students Checked In
                </p>
                <p className="mt-2 text-4xl font-bold tabular-nums text-white">
                  {checkInCount}
                  {rosterCount > 0 && (
                    <span className="ml-1.5 text-lg font-medium text-slate-400">
                      / {rosterCount}
                    </span>
                  )}
                </p>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-950 p-5">
                <p className="text-xs font-medium uppercase tracking-wider text-slate-400">
                  Session Duration
                </p>
                <p className="mt-2 text-4xl font-bold tabular-nums text-white">
                  {formatDuration(elapsedSec)}
                </p>
              </div>
            </div>

            <div className="mt-8 flex flex-wrap justify-center gap-3">
              <Link
                href={`/dashboard/sessions/${session.id}`}
                className="inline-flex items-center gap-2 rounded-lg bg-teal-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-teal-500"
              >
                <ClipboardList className="h-4 w-4" aria-hidden="true" />
                Open Attendance &amp; CSV Export
              </Link>
              <Link
                href="/dashboard"
                className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-800 px-5 py-3 text-sm font-semibold text-slate-100 transition hover:bg-slate-700"
              >
                Back to Classrooms
              </Link>
            </div>
          </section>
        ) : (
          <div className="grid items-center gap-8 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)]">
            {/* Left: High-Contrast QR Stage */}
            <section className="flex flex-col items-center">
              <div className="w-full max-w-[460px] rounded-2xl bg-white p-6 text-slate-950 shadow-2xl">
                <div className="flex aspect-square w-full items-center justify-center overflow-hidden rounded-xl bg-white">
                  {loadingQr && !qrDataUrl ? (
                    <div className="flex flex-col items-center gap-3 text-slate-600">
                      <Loader2 className="h-10 w-10 animate-spin text-teal-700" aria-hidden="true" />
                      <p className="text-sm font-medium">Generating live QR code...</p>
                    </div>
                  ) : qrDataUrl ? (
                    <Image
                      src={qrDataUrl}
                      alt={`Check-in QR code for ${course.code}`}
                      width={420}
                      height={420}
                      unoptimized
                      priority
                      className="h-full w-full object-contain"
                    />
                  ) : (
                    <div className="flex flex-col items-center gap-3 px-6 text-center text-slate-600">
                      <p className="text-sm font-semibold text-slate-900">
                        QR code temporarily unavailable
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setLoadingQr(true);
                          void fetchQrToken();
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800"
                      >
                        <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                        Retry
                      </button>
                    </div>
                  )}
                </div>

                {/* Countdown Progress Bar */}
                <div className="mt-5">
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-700">
                    <span>Rotating QR Security</span>
                    <span className="tabular-nums">
                      Refreshes in {remainingSec}s
                    </span>
                  </div>
                  <div
                    role="progressbar"
                    aria-label="Time until next QR code rotation"
                    aria-valuemin={0}
                    aria-valuemax={qrIntervalSec}
                    aria-valuenow={remainingSec}
                    className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-slate-200"
                  >
                    <div
                      className="h-full rounded-full bg-teal-700 transition-[width] duration-100 ease-linear"
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>
                </div>
              </div>
            </section>

            {/* Right: Projector Metrics & Instructions */}
            <section className="space-y-5">
              <div className="inline-flex items-center gap-2 rounded-full border border-teal-500/30 bg-teal-500/10 px-3.5 py-1.5 text-xs font-semibold text-teal-300">
                <Radio
                  className={`h-3.5 w-3.5 ${realtimeLive ? "animate-pulse text-teal-400" : "text-slate-400"}`}
                  aria-hidden="true"
                />
                <span>{realtimeLive ? "Live Check-In Feed Active" : "Syncing Live Check-Ins"}</span>
              </div>

              <div>
                <h2 className="text-3xl font-bold tracking-tight text-white sm:text-4xl">
                  Scan to Check In
                </h2>
                <p className="mt-2 text-base text-slate-300">
                  Point your phone camera at the QR code. Keep GPS and front camera enabled to
                  verify attendance.
                </p>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
                  <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
                    <Users className="h-4 w-4 text-teal-400" aria-hidden="true" />
                    <span>Checked In</span>
                  </div>
                  <p
                    className="mt-3 text-5xl font-bold tabular-nums text-white"
                    aria-live="polite"
                  >
                    {checkInCount}
                    {rosterCount > 0 && (
                      <span className="ml-2 text-xl font-medium text-slate-400">
                        / {rosterCount}
                      </span>
                    )}
                  </p>
                  {lastCheckInRoll && (
                    <p className="mt-2 text-xs font-medium text-teal-300">
                      Latest: {lastCheckInRoll}
                    </p>
                  )}
                </div>

                <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
                  <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
                    <Clock className="h-4 w-4 text-teal-400" aria-hidden="true" />
                    <span>Session Elapsed</span>
                  </div>
                  <p className="mt-3 text-5xl font-bold tabular-nums text-white">
                    {formatDuration(elapsedSec)}
                  </p>
                  <p className="mt-2 text-xs text-slate-400">
                    QR rotates every {qrIntervalSec}s
                  </p>
                </div>
              </div>

              <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 text-sm text-slate-300">
                <div className="flex items-center gap-2 font-medium text-slate-100">
                  <MapPin className="h-4 w-4 text-teal-400" aria-hidden="true" />
                  <span>Geofence Radius: {session.radius_m}m</span>
                </div>
                <p className="mt-1 text-xs text-slate-400">
                  Center: {session.lat.toFixed(5)}, {session.lng.toFixed(5)} · One device per
                  student per session
                </p>
              </div>
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
