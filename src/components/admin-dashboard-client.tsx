"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  Calendar,
  Camera,
  Loader2,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Users,
} from "lucide-react";
import { CommandMenu, type CommandAction } from "./command-menu";

const ADMIN_OVERVIEW_CACHE_KEY = "att_admin_overview_v1";

interface AdminProfileItem {
  id: string;
  email: string;
  full_name: string | null;
  role: "admin" | "teacher";
  created_at: string;
  courseCount: number;
}

interface AdminOverviewData {
  profiles: AdminProfileItem[];
  counts: {
    teachers: number;
    admins: number;
    courses: number;
    sessions: number;
    activeSessions: number;
    selfiesStored: number;
  };
  serviceRoleReady: boolean;
  serviceRoleWarning: string | null;
}

interface RetentionResult {
  daysOld: number;
  cutoffIso: string;
  deletedFilesCount: number;
  clearedRecordsCount: number;
  message: string;
}

function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "--";
  return d.toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" });
}

export function AdminDashboardClient() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [forbidden, setForbidden] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [overview, setOverview] = useState<AdminOverviewData | null>(null);

  const [daysOld, setDaysOld] = useState("30");
  const [purging, setPurging] = useState(false);
  const [purgeResult, setPurgeResult] = useState<RetentionResult | null>(null);
  const hasOverviewRef = useRef(false);

  useEffect(() => {
    hasOverviewRef.current = overview !== null;
  }, [overview]);

  const loadOverview = useCallback(
    async (options?: { background?: boolean }) => {
      const isBackground = Boolean(options?.background) && hasOverviewRef.current;
      if (!isBackground) {
        setLoading(true);
      }
      setError(null);
      try {
        const res = await fetch("/api/admin/retention", { cache: "no-store" });
        if (res.status === 401) {
          try {
            sessionStorage.removeItem(ADMIN_OVERVIEW_CACHE_KEY);
          } catch {
            // ignore storage errors
          }
          router.push("/login");
          return;
        }
        if (res.status === 403) {
          try {
            sessionStorage.removeItem(ADMIN_OVERVIEW_CACHE_KEY);
          } catch {
            // ignore storage errors
          }
          setForbidden(true);
          setOverview(null);
          return;
        }
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error ?? "Failed to load admin overview");
        }
        setForbidden(false);
        const parsed = data as AdminOverviewData;
        setOverview(parsed);
        try {
          sessionStorage.setItem(ADMIN_OVERVIEW_CACHE_KEY, JSON.stringify(parsed));
        } catch {
          // ignore storage quota errors
        }
      } catch (err) {
        if (!isBackground) {
          setError(err instanceof Error ? err.message : "Failed to load admin overview");
        }
      } finally {
        setLoading(false);
      }
    },
    [router]
  );

  useEffect(() => {
    let hasCached = false;
    try {
      const raw = sessionStorage.getItem(ADMIN_OVERVIEW_CACHE_KEY);
      if (raw) {
        const cached = JSON.parse(raw) as AdminOverviewData;
        if (cached && cached.counts && Array.isArray(cached.profiles)) {
          hasOverviewRef.current = true;
          hasCached = true;
          setOverview(cached);
          setLoading(false);
        }
      }
    } catch {
      // ignore invalid cache
    }

    void loadOverview({ background: hasCached });
  }, [loadOverview]);

  useEffect(() => {
    function handleRevalidate() {
      void loadOverview({ background: true });
    }

    function handleVisibilityChange() {
      if (document.visibilityState === "visible") {
        void loadOverview({ background: true });
      }
    }

    window.addEventListener("focus", handleRevalidate);
    window.addEventListener("online", handleRevalidate);
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      window.removeEventListener("focus", handleRevalidate);
      window.removeEventListener("online", handleRevalidate);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [loadOverview]);

  const commandActions = useMemo<CommandAction[]>(
    () => [
      {
        id: "refresh-admin-overview",
        label: "Refresh",
        keywords: ["reload", "sync", "overview", "profiles"],
        onSelect: () => {
          void loadOverview();
        },
      },
    ],
    [loadOverview]
  );

  async function handleRunRetention(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setPurgeResult(null);
    setPurging(true);

    try {
      const res = await fetch("/api/admin/retention", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ daysOld: Number(daysOld) }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error ?? "Retention purge failed");
      }
      setPurgeResult(data as RetentionResult);
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Retention purge failed");
    } finally {
      setPurging(false);
    }
  }

  if (loading && !overview && !forbidden) {
    return (
      <main className="min-h-screen flex items-center justify-center bg-slate-50 px-4">
        <div className="inline-flex items-center gap-2 text-sm text-slate-600">
          <Loader2 className="h-4 w-4 animate-spin text-teal-700" aria-hidden="true" />
          <span>Checking admin permissions...</span>
        </div>
      </main>
    );
  }

  if (forbidden) {
    return (
      <main className="min-h-screen flex items-center justify-center bg-slate-50 px-4">
        <div className="w-full max-w-md rounded-2xl border border-red-200 bg-white p-7 text-center shadow-sm">
          <ShieldAlert className="mx-auto h-9 w-9 text-red-600" aria-hidden="true" />
          <h1 className="mt-3 text-xl font-bold text-slate-900">403 — Admin Access Required</h1>
          <p className="mt-2 text-sm text-slate-600">
            This console is restricted to accounts with <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs">profiles.role = &apos;admin&apos;</code>.
          </p>
          <Link
            href="/dashboard"
            className="mt-5 inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white transition hover:bg-teal-800"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Return to Dashboard
          </Link>
        </div>
      </main>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-3">
            <Link
              href="/dashboard"
              className="inline-flex min-h-[44px] items-center gap-1.5 text-sm font-medium text-slate-600 transition hover:text-slate-900"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Dashboard
            </Link>
            <span className="text-slate-300">/</span>
            <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-900">
              <ShieldCheck className="h-4 w-4 text-teal-700" aria-hidden="true" />
              Admin Console
            </span>
          </div>

          <div className="flex items-center gap-2">
            <CommandMenu actions={commandActions} />
            <button
              type="button"
              onClick={() => void loadOverview()}
              disabled={loading}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} aria-hidden="true" />
              Refresh
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-8 px-6 py-8">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Institution Overview &amp; Selfie Retention
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Audit registered teacher accounts, classroom activity, and purge aged check-in selfies.
          </p>
        </div>

        {overview?.serviceRoleWarning && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
            <div>
              <p className="font-semibold">Service Role Key Attention Needed</p>
              <p className="mt-0.5 text-xs text-amber-800">{overview.serviceRoleWarning}</p>
            </div>
          </div>
        )}

        {error && (
          <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </div>
        )}

        {purgeResult && (
          <div role="status" className="rounded-xl border border-teal-200 bg-teal-50 px-4 py-3 text-sm text-teal-900">
            <p className="font-semibold">{purgeResult.message}</p>
            <p className="mt-0.5 text-xs tabular-nums text-teal-800">
              Cutoff timestamp: {new Date(purgeResult.cutoffIso).toLocaleString()} ({purgeResult.daysOld} day retention)
            </p>
          </div>
        )}

        {/* Overview Cards */}
        {overview && (
          <section className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                <span>Profiles</span>
                <Users className="h-4 w-4 text-teal-700" aria-hidden="true" />
              </div>
              <p className="mt-2 text-3xl font-bold tabular-nums text-slate-900">
                {overview.counts.teachers + overview.counts.admins}
              </p>
              <p className="mt-1 text-xs tabular-nums text-slate-500">
                {overview.counts.teachers} teachers · {overview.counts.admins} admin
                {overview.counts.admins === 1 ? "" : "s"}
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                <span>Classrooms</span>
                <BookOpen className="h-4 w-4 text-teal-700" aria-hidden="true" />
              </div>
              <p className="mt-2 text-3xl font-bold tabular-nums text-slate-900">
                {overview.counts.courses}
              </p>
              <p className="mt-1 text-xs text-slate-500">Active courses</p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                <span>Sessions</span>
                <Calendar className="h-4 w-4 text-teal-700" aria-hidden="true" />
              </div>
              <p className="mt-2 text-3xl font-bold tabular-nums text-slate-900">
                {overview.counts.sessions}
              </p>
              <p className="mt-1 text-xs tabular-nums text-slate-500">
                {overview.counts.activeSessions} live now
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                <span>Stored Selfies</span>
                <Camera className="h-4 w-4 text-teal-700" aria-hidden="true" />
              </div>
              <p className="mt-2 text-3xl font-bold tabular-nums text-slate-900">
                {overview.counts.selfiesStored}
              </p>
              <p className="mt-1 text-xs text-slate-500">In private storage bucket</p>
            </div>
          </section>
        )}

        {/* Selfie Retention Controls */}
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-base font-semibold text-slate-900">Selfie Retention Purge</h2>
          <p className="mt-1 text-xs text-slate-600">
            Delete student selfie images older than the retention window from the private{" "}
            <code className="rounded bg-slate-100 px-1 py-0.5">selfies</code> bucket and clear{" "}
            <code className="rounded bg-slate-100 px-1 py-0.5">selfie_path</code> on matching
            attendance records. Attendance status &amp; timestamps are preserved.
          </p>

          <form onSubmit={handleRunRetention} className="mt-4 flex flex-wrap items-end gap-4">
            <div>
              <label htmlFor="daysOld" className="block text-xs font-medium text-slate-700">
                Retention Window (days)
              </label>
              <input
                id="daysOld"
                type="number"
                min={0}
                max={3650}
                required
                value={daysOld}
                onChange={(e) => setDaysOld(e.target.value)}
                className="mt-1 w-36 rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-700 focus:outline-none"
              />
            </div>

            <div className="flex items-center gap-1.5">
              {[7, 30, 90].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setDaysOld(String(preset))}
                  className={`min-h-[44px] rounded-lg border px-2.5 py-2 text-xs font-medium tabular-nums transition ${
                    daysOld === String(preset)
                      ? "border-teal-700 bg-teal-50 text-teal-800"
                      : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                  }`}
                >
                  {preset}d
                </button>
              ))}
            </div>

            <button
              type="submit"
              disabled={purging}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-red-700 px-4 py-2 text-sm font-semibold text-white transition hover:bg-red-800 disabled:opacity-50"
            >
              {purging ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Trash2 className="h-4 w-4" aria-hidden="true" />
              )}
              Purge Expired Selfies
            </button>
          </form>
        </section>

        {/* Teacher & Admin Profiles List */}
        <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-200 px-6 py-4">
            <h2 className="text-base font-semibold tabular-nums text-slate-900">
              Teachers &amp; Administrators ({overview?.profiles.length ?? 0})
            </h2>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <th scope="col" className="px-6 py-3">
                    Name
                  </th>
                  <th scope="col" className="px-6 py-3">
                    Email
                  </th>
                  <th scope="col" className="px-6 py-3">
                    Role
                  </th>
                  <th scope="col" className="px-6 py-3">
                    Courses
                  </th>
                  <th scope="col" className="px-6 py-3">
                    Joined
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {!overview || overview.profiles.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-6 py-8 text-center text-sm text-slate-500">
                      No profiles found.
                    </td>
                  </tr>
                ) : (
                  overview.profiles.map((p) => (
                    <tr key={p.id} className="hover:bg-slate-50/70">
                      <td className="px-6 py-3 font-medium text-slate-900">
                        {p.full_name || "--"}
                      </td>
                      <td className="px-6 py-3 text-xs text-slate-600">{p.email}</td>
                      <td className="px-6 py-3">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                            p.role === "admin"
                              ? "bg-teal-100 text-teal-800"
                              : "bg-slate-100 text-slate-700"
                          }`}
                        >
                          {p.role}
                        </span>
                      </td>
                      <td className="px-6 py-3 text-xs tabular-nums text-slate-700">
                        {p.courseCount}
                      </td>
                      <td className="px-6 py-3 text-xs tabular-nums text-slate-500">
                        {formatDate(p.created_at)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      </main>
    </div>
  );
}
