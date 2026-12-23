"use client";

import {
  startTransition,
  useCallback,
  useEffect,
  useMemo,
  useOptimistic,
  useRef,
  useState,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Camera,
  Check,
  Download,
  ExternalLink,
  Loader2,
  MapPin,
  Monitor,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  UserCheck,
  UserMinus,
  UserX,
  Users,
  X,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { CommandMenu, type CommandAction } from "./command-menu";

export type RosterStatus = "present" | "absent" | "excused" | "rejected";
export type OverrideStatus = "present" | "excused" | "rejected";
export type AttendanceFilter = "all" | RosterStatus;

export interface RosterEntry {
  record_id: string | null;
  student_id: string | null;
  roll_no: string;
  full_name: string | null;
  college_email: string | null;
  phone: string | null;
  status: RosterStatus;
  source: "qr" | "manual" | null;
  distance_m: number | null;
  lat: number | null;
  lng: number | null;
  selfie_path: string | null;
  selfie_url: string | null;
  checked_in_at: string | null;
  in_roster: boolean;
}

export interface AttendanceCounts {
  total: number;
  present: number;
  absent: number;
  excused: number;
  rejected: number;
}

export interface SessionDetailInfo {
  id: string;
  course_id: string;
  status: "active" | "closed";
  lat: number;
  lng: number;
  radius_m: number;
  qr_interval_sec: number;
  started_at: string;
  ended_at: string | null;
}

export interface CourseDetailInfo {
  id: string;
  code: string;
  name: string;
  strict_roster: boolean;
}

interface SessionDetailClientProps {
  initialSession: SessionDetailInfo;
  course: CourseDetailInfo | null;
  initialRoster: RosterEntry[];
  initialCounts: AttendanceCounts;
}

const STATUS_BADGE: Record<RosterStatus, string> = {
  present: "bg-emerald-500/15 text-emerald-300 border-emerald-400/30",
  absent: "bg-white/10 text-[#CBD5D4] border-white/15",
  excused: "bg-sky-500/15 text-sky-300 border-sky-400/30",
  rejected: "bg-red-500/15 text-red-300 border-red-400/30",
};

const STATUS_LABEL: Record<RosterStatus, string> = {
  present: "Present",
  absent: "Absent",
  excused: "Excused",
  rejected: "Rejected",
};

function computeCounts(entries: RosterEntry[]): AttendanceCounts {
  return {
    total: entries.length,
    present: entries.filter((r) => r.status === "present").length,
    absent: entries.filter((r) => r.status === "absent").length,
    excused: entries.filter((r) => r.status === "excused").length,
    rejected: entries.filter((r) => r.status === "rejected").length,
  };
}

function formatTimestamp(iso: string | null): string {
  if (!iso) return "--";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "--";
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

function formatDateTime(iso: string | null): string {
  if (!iso) return "--";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "--";
  return d.toLocaleString([], {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function getRowKey(entry: RosterEntry): string {
  return entry.record_id ?? entry.student_id ?? `roll:${entry.roll_no}`;
}

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function runViewTransition(update: () => void): void {
  if (
    typeof document !== "undefined" &&
    "startViewTransition" in document &&
    typeof document.startViewTransition === "function" &&
    !prefersReducedMotion()
  ) {
    document.startViewTransition(update);
  } else {
    update();
  }
}

interface ToastState {
  id: number;
  message: string;
  onUndo?: () => void;
}

export function SessionDetailClient({
  initialSession,
  course,
  initialRoster,
  initialCounts,
}: SessionDetailClientProps) {
  const router = useRouter();
  const [session, setSession] = useState<SessionDetailInfo>(initialSession);
  const [roster, setRoster] = useState<RosterEntry[]>(initialRoster);
  const [counts, setCounts] = useState<AttendanceCounts>(initialCounts);
  const [filter, setFilter] = useState<AttendanceFilter>("all");
  const [search, setSearch] = useState("");
  const [realtimeLive, setRealtimeLive] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [updatingKey, setUpdatingKey] = useState<string | null>(null);
  const [closingSession, setClosingSession] = useState(false);
  const [pendingClose, setPendingClose] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [lastTimingNote, setLastTimingNote] = useState<string | null>(null);

  const [optimisticRoster, addOptimisticOverride] = useOptimistic(
    roster,
    (currentRoster: RosterEntry[], action: { rowKey: string; nextStatus: RosterStatus }) =>
      currentRoster.map((entry) =>
        getRowKey(entry) === action.rowKey ? { ...entry, status: action.nextStatus } : entry
      )
  );

  const optimisticCounts = useMemo(
    () => (optimisticRoster === roster ? counts : computeCounts(optimisticRoster)),
    [optimisticRoster, roster, counts]
  );

  // Manual student add form
  const [manualRollNo, setManualRollNo] = useState("");
  const [manualEmail, setManualEmail] = useState("");
  const [manualPhone, setManualPhone] = useState("");
  const [manualStatus, setManualStatus] = useState<OverrideStatus>("present");
  const [addingStudent, setAddingStudent] = useState(false);

  // Selfie preview bottom-sheet modal
  const [previewKey, setPreviewKey] = useState<string | null>(null);
  const [sheetDragY, setSheetDragY] = useState(0);
  const [isSheetDragging, setIsSheetDragging] = useState(false);
  const dragStartYRef = useRef<number | null>(null);
  const dragStartTimeRef = useRef<number>(0);
  const activePointerIdRef = useRef<number | null>(null);

  const previewEntry = useMemo(() => {
    if (!previewKey) return null;
    return optimisticRoster.find((r) => getRowKey(r) === previewKey) ?? null;
  }, [optimisticRoster, previewKey]);

  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toastIdRef = useRef(0);

  const dismissToast = useCallback(() => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    setToast(null);
  }, []);

  const showToast = useCallback((message: string, onUndo?: () => void) => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }
    const id = ++toastIdRef.current;
    setToast({ id, message, onUndo });
    toastTimerRef.current = setTimeout(() => {
      setToast((current) => (current?.id === id ? null : current));
      toastTimerRef.current = null;
    }, 6000);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    };
  }, []);

  const openSelfieModal = useCallback((rowKey: string) => {
    setSheetDragY(0);
    setIsSheetDragging(false);
    runViewTransition(() => setPreviewKey(rowKey));
  }, []);

  const closeSelfieModal = useCallback(() => {
    activePointerIdRef.current = null;
    dragStartYRef.current = null;
    setIsSheetDragging(false);
    setSheetDragY(0);
    runViewTransition(() => setPreviewKey(null));
  }, []);

  const inFlightRefreshRef = useRef(false);
  const queuedRefreshRef = useRef(false);

  const refreshAttendance = useCallback(async (showSpinner = false) => {
    if (inFlightRefreshRef.current) {
      queuedRefreshRef.current = true;
      return;
    }
    inFlightRefreshRef.current = true;
    if (showSpinner) setRefreshing(true);

    const reqStart = performance.now();
    try {
      const res = await fetch(`/api/sessions/${initialSession.id}/attendance`, {
        cache: "no-store",
      });
      const data = await res.json();
      const durationMs = Math.round(performance.now() - reqStart);
      if (!res.ok) {
        throw new Error(data.error ?? "Failed to refresh attendance");
      }
      if (data.session) setSession(data.session);
      if (Array.isArray(data.roster)) {
        setRoster(data.roster);
        setCounts(data.counts ?? computeCounts(data.roster));
      }
      setLastTimingNote(`Synced in ${durationMs}ms`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to refresh attendance");
    } finally {
      inFlightRefreshRef.current = false;
      if (showSpinner) setRefreshing(false);
      if (queuedRefreshRef.current) {
        queuedRefreshRef.current = false;
        void refreshAttendance(false);
      }
    }
  }, [initialSession.id]);

  // Subscribe to Supabase Realtime changes for this session's attendance_records
  useEffect(() => {
    const supabase = createClient();
    const channel = supabase
      .channel(`session-attendance-${initialSession.id}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "attendance_records",
          filter: `session_id=eq.${initialSession.id}`,
        },
        () => {
          void refreshAttendance(false);
          router.refresh();
        }
      )
      .subscribe((status) => {
        setRealtimeLive(status === "SUBSCRIBED");
      });

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [initialSession.id, refreshAttendance, router]);

  // Stale-while-revalidate on window focus, tab visibility, or reconnect
  useEffect(() => {
    function handleFocusOrOnline() {
      void refreshAttendance(false);
    }
    function handleVisibilityChange() {
      if (document.visibilityState === "visible") {
        void refreshAttendance(false);
      }
    }
    window.addEventListener("focus", handleFocusOrOnline);
    window.addEventListener("online", handleFocusOrOnline);
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      window.removeEventListener("focus", handleFocusOrOnline);
      window.removeEventListener("online", handleFocusOrOnline);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [refreshAttendance]);

  // Close selfie modal on Escape
  useEffect(() => {
    if (!previewKey) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") closeSelfieModal();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [previewKey, closeSelfieModal]);

  const filteredRoster = useMemo(() => {
    const q = search.trim().toLowerCase();
    return optimisticRoster.filter((entry) => {
      if (filter !== "all" && entry.status !== filter) return false;
      if (!q) return true;
      return (
        entry.roll_no.toLowerCase().includes(q) ||
        (entry.full_name ?? "").toLowerCase().includes(q) ||
        (entry.college_email ?? "").toLowerCase().includes(q) ||
        (entry.phone ?? "").toLowerCase().includes(q)
      );
    });
  }, [optimisticRoster, filter, search]);

  function handleOverride(
    entry: RosterEntry,
    nextStatus: OverrideStatus,
    options?: { isUndo?: boolean }
  ) {
    const rowKey = getRowKey(entry);
    const previousStatus = entry.status;
    setError(null);
    setUpdatingKey(rowKey);

    startTransition(async () => {
      addOptimisticOverride({ rowKey, nextStatus });
      try {
        const payload = entry.record_id
          ? { record_id: entry.record_id, status: nextStatus }
          : {
              roll_no: entry.roll_no,
              college_email: entry.college_email || undefined,
              phone: entry.phone || undefined,
              status: nextStatus,
            };

        const res = await fetch(`/api/sessions/${session.id}/attendance`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error ?? "Failed to update attendance");
        }

        await refreshAttendance(false);
        if (options?.isUndo) {
          showToast(`Reverted ${entry.roll_no} to ${STATUS_LABEL[nextStatus]}.`);
        } else {
          const canUndo = previousStatus !== "absent" && previousStatus !== nextStatus;
          showToast(
            `Marked ${entry.roll_no} as ${STATUS_LABEL[nextStatus]}.`,
            canUndo
              ? () => {
                  dismissToast();
                  handleOverride(
                    { ...entry, status: nextStatus },
                    previousStatus,
                    { isUndo: true }
                  );
                }
              : undefined
          );
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to update attendance");
      } finally {
        setUpdatingKey(null);
      }
    });
  }

  async function handleAddStudentManually(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setAddingStudent(true);

    try {
      const res = await fetch(`/api/sessions/${session.id}/attendance`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          roll_no: manualRollNo.trim(),
          college_email: manualEmail.trim() || undefined,
          phone: manualPhone.trim() || undefined,
          status: manualStatus,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error ?? "Failed to add student");
      }

      showToast(
        `Saved manual attendance (${STATUS_LABEL[manualStatus]}) for ${manualRollNo.trim()}.`
      );
      setManualRollNo("");
      setManualEmail("");
      setManualPhone("");
      setManualStatus("present");
      await refreshAttendance(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to add student");
    } finally {
      setAddingStudent(false);
    }
  }

  const commitCloseSession = useCallback(async () => {
    setError(null);
    setClosingSession(true);
    try {
      const res = await fetch(`/api/sessions/${session.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "closed" }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error ?? "Failed to close session");
      }
      if (data.session) {
        setSession((prev) => ({ ...prev, ...data.session }));
      } else {
        setSession((prev) => ({ ...prev, status: "closed", ended_at: new Date().toISOString() }));
      }
      showToast("Session closed. Manual overrides and CSV export remain available.");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to close session");
    } finally {
      setClosingSession(false);
    }
  }, [router, session.id, showToast]);

  const cancelPendingClose = useCallback(() => {
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    setPendingClose(false);
    dismissToast();
  }, [dismissToast]);

  function handleCloseSession() {
    if (pendingClose || closingSession) return;
    setError(null);
    setPendingClose(true);
    closeTimerRef.current = setTimeout(() => {
      closeTimerRef.current = null;
      setPendingClose(false);
      void commitCloseSession();
    }, 6000);
    showToast("Closing session in 6s...", cancelPendingClose);
  }

  function handleSheetPointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    if ((e.target as HTMLElement).closest("button, a, input, select, textarea")) return;
    activePointerIdRef.current = e.pointerId;
    dragStartYRef.current = e.clientY - sheetDragY;
    dragStartTimeRef.current = performance.now();
    setIsSheetDragging(true);
    e.currentTarget.setPointerCapture?.(e.pointerId);
  }

  function handleSheetPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (!isSheetDragging || activePointerIdRef.current !== e.pointerId) return;
    if (dragStartYRef.current === null) return;
    const deltaY = Math.max(0, e.clientY - dragStartYRef.current);
    setSheetDragY(deltaY);
  }

  function handleSheetPointerEnd(e: React.PointerEvent<HTMLDivElement>) {
    if (activePointerIdRef.current !== e.pointerId) return;
    const deltaY =
      dragStartYRef.current !== null ? Math.max(0, e.clientY - dragStartYRef.current) : sheetDragY;
    const elapsedMs = Math.max(1, performance.now() - dragStartTimeRef.current);
    const velocityPxPerMs = deltaY / elapsedMs;

    activePointerIdRef.current = null;
    dragStartYRef.current = null;
    setIsSheetDragging(false);

    if (deltaY > 100 || (deltaY > 24 && velocityPxPerMs > 0.5)) {
      closeSelfieModal();
    } else {
      setSheetDragY(0);
    }
  }

  const tabs: { key: AttendanceFilter; label: string; count: number }[] = [
    { key: "all", label: "All", count: optimisticCounts.total },
    { key: "present", label: "Present", count: optimisticCounts.present },
    { key: "absent", label: "Absent", count: optimisticCounts.absent },
    { key: "excused", label: "Excused", count: optimisticCounts.excused },
    { key: "rejected", label: "Rejected", count: optimisticCounts.rejected },
  ];

  const commandActions = useMemo<CommandAction[]>(
    () => [
      {
        id: "refresh-roster",
        label: "Refresh Attendance Roster",
        keywords: ["sync", "reload"],
        onSelect: () => void refreshAttendance(true),
      },
      {
        id: "open-projector",
        label: "Open Projector QR",
        keywords: ["qr", "projector"],
        onSelect: () => router.push(`/dashboard/sessions/${session.id}/projector`),
      },
    ],
    [refreshAttendance, router, session.id]
  );

  return (
    <div className="min-h-screen bg-[#0B1112] text-[#F1F5F4]">
      <header className="border-b border-white/10 bg-[#111B1C]">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-6 py-4">
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-1.5 font-medium text-[#9FB0AE] transition hover:text-[#F1F5F4]"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Dashboard
            </Link>
            {course && (
              <>
                <span className="text-white/25">/</span>
                <Link
                  href={`/dashboard/courses/${course.id}`}
                  className="font-medium text-[#9FB0AE] transition hover:text-[#F1F5F4]"
                >
                  {course.code}
                </Link>
              </>
            )}
            <span className="text-white/25">/</span>
            <span className="font-semibold text-[#F1F5F4]">Live Attendance Roster</span>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <CommandMenu actions={commandActions} />
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium ${
                realtimeLive
                  ? "border-emerald-400/30 bg-emerald-500/15 text-emerald-300"
                  : "border-white/15 bg-[#0B1112] text-[#9FB0AE]"
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  realtimeLive ? "bg-emerald-400 animate-pulse" : "bg-[#7D918F]"
                }`}
              />
              {realtimeLive ? "Realtime Live" : "Connecting Realtime"}
            </span>

            <button
              type="button"
              onClick={() => void refreshAttendance(true)}
              disabled={refreshing}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-white/15 bg-[#0B1112] px-3 py-1.5 text-xs font-medium text-[#CBD5D4] transition hover:border-white/30 hover:text-[#F1F5F4] disabled:opacity-50 sm:min-h-0"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`}
                aria-hidden="true"
              />
              Refresh
            </button>

            <a
              href={`/api/sessions/${session.id}/export`}
              download
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-white/15 bg-[#0B1112] px-3 py-1.5 text-xs font-semibold text-[#F1F5F4] transition hover:border-white/30 sm:min-h-0"
            >
              <Download className="h-3.5 w-3.5 text-[#2DD4BF]" aria-hidden="true" />
              Download CSV
            </a>

            <Link
              href={`/dashboard/sessions/${session.id}/projector`}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-[#2DD4BF] px-3.5 py-1.5 text-xs font-bold text-[#091414] transition hover:bg-[#5EEAD4] sm:min-h-0"
            >
              <Monitor className="h-3.5 w-3.5" aria-hidden="true" />
              Projector QR
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-6 py-8">
        {/* Session metadata header */}
        <section className="flex flex-wrap items-start justify-between gap-4 rounded-2xl border border-white/12 bg-[#111B1C] p-6">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              {course && (
                <span className="rounded-md bg-[#0F766E]/30 px-2.5 py-0.5 font-mono text-xs font-bold text-[#2DD4BF]">
                  {course.code}
                </span>
              )}
              <span
                className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                  session.status === "active"
                    ? "bg-emerald-500/15 text-emerald-300"
                    : "bg-white/10 text-[#CBD5D4]"
                }`}
              >
                {session.status === "active" ? "Active Session" : "Closed"}
              </span>
              {course?.strict_roster && (
                <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 text-xs font-medium text-amber-300">
                  Strict Roster
                </span>
              )}
              {lastTimingNote && (
                <span className="font-mono text-xs tabular-nums text-[#2DD4BF]">
                  {lastTimingNote}
                </span>
              )}
            </div>
            <h1 className="mt-2 text-2xl font-bold tracking-tight text-[#F1F5F4]">
              {course?.name ?? "Class Session"}
            </h1>
            <p className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs tabular-nums text-[#9FB0AE]">
              <span>Started: {formatDateTime(session.started_at)}</span>
              {session.ended_at && <span>Ended: {formatDateTime(session.ended_at)}</span>}
              <span className="inline-flex items-center gap-1">
                <MapPin className="h-3.5 w-3.5 text-[#2DD4BF]" aria-hidden="true" />
                {session.lat.toFixed(4)}, {session.lng.toFixed(4)} · {session.radius_m}m radius
              </span>
              <span>Static session QR</span>
            </p>
          </div>

          {session.status === "active" && (
            <button
              type="button"
              onClick={handleCloseSession}
              disabled={closingSession || pendingClose}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-red-400/40 bg-red-950/40 px-3.5 py-2 text-xs font-semibold text-red-200 transition hover:bg-red-950/70 disabled:opacity-50 sm:min-h-0"
            >
              {(closingSession || pendingClose) && (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              )}
              {pendingClose ? "Closing..." : "End Session"}
            </button>
          )}
        </section>

        {error && (
          <div
            role="alert"
            className="flex items-center justify-between rounded-xl border border-red-400/40 bg-red-950/40 px-4 py-3 text-sm text-red-200"
          >
            <span>{error}</span>
            <button
              type="button"
              onClick={() => setError(null)}
              aria-label="Dismiss error"
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg sm:min-h-0 sm:min-w-0"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Summary Cards */}
        <section aria-label="Attendance summary" className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <button
            type="button"
            onClick={() => runViewTransition(() => setFilter("present"))}
            className="rounded-2xl border border-emerald-400/30 bg-[#111B1C] p-4 text-left transition hover:border-emerald-400/60"
          >
            <div className="flex items-center justify-between text-xs font-medium text-emerald-300">
              <span>Present</span>
              <UserCheck className="h-4 w-4" aria-hidden="true" />
            </div>
            <p className="mt-2 text-3xl font-bold tabular-nums text-[#F1F5F4]">
              {optimisticCounts.present}
            </p>
            <p className="mt-1 text-xs tabular-nums text-[#9FB0AE]">
              {optimisticCounts.total > 0
                ? `${Math.round((optimisticCounts.present / optimisticCounts.total) * 100)}% of ${optimisticCounts.total}`
                : "0 students"}
            </p>
          </button>

          <button
            type="button"
            onClick={() => runViewTransition(() => setFilter("absent"))}
            className="rounded-2xl border border-white/12 bg-[#111B1C] p-4 text-left transition hover:border-white/30"
          >
            <div className="flex items-center justify-between text-xs font-medium text-[#CBD5D4]">
              <span>Absent</span>
              <UserMinus className="h-4 w-4" aria-hidden="true" />
            </div>
            <p className="mt-2 text-3xl font-bold tabular-nums text-[#F1F5F4]">
              {optimisticCounts.absent}
            </p>
            <p className="mt-1 text-xs text-[#9FB0AE]">Enrolled without check-in</p>
          </button>

          <button
            type="button"
            onClick={() => runViewTransition(() => setFilter("excused"))}
            className="rounded-2xl border border-sky-400/30 bg-[#111B1C] p-4 text-left transition hover:border-sky-400/60"
          >
            <div className="flex items-center justify-between text-xs font-medium text-sky-300">
              <span>Excused</span>
              <Users className="h-4 w-4" aria-hidden="true" />
            </div>
            <p className="mt-2 text-3xl font-bold tabular-nums text-[#F1F5F4]">
              {optimisticCounts.excused}
            </p>
            <p className="mt-1 text-xs text-[#9FB0AE]">Teacher excused</p>
          </button>

          <button
            type="button"
            onClick={() => runViewTransition(() => setFilter("rejected"))}
            className="rounded-2xl border border-red-400/30 bg-[#111B1C] p-4 text-left transition hover:border-red-400/60"
          >
            <div className="flex items-center justify-between text-xs font-medium text-red-300">
              <span>Rejected</span>
              <UserX className="h-4 w-4" aria-hidden="true" />
            </div>
            <p className="mt-2 text-3xl font-bold tabular-nums text-[#F1F5F4]">
              {optimisticCounts.rejected}
            </p>
            <p className="mt-1 text-xs text-[#9FB0AE]">Flagged or denied</p>
          </button>
        </section>

        {/* Manual Override / Add Student Form */}
        <section className="rounded-2xl border border-white/12 bg-[#111B1C] p-5">
          <div className="flex items-center gap-2">
            <Plus className="h-4 w-4 text-[#2DD4BF]" aria-hidden="true" />
            <h2 className="text-sm font-bold text-[#F1F5F4]">Add or Override Student Manually</h2>
          </div>
          <p className="mt-0.5 text-xs text-[#9FB0AE]">
            Use this for students with dead batteries, GPS drift, or walk-in additions.
          </p>

          <form
            onSubmit={handleAddStudentManually}
            className="mt-4 grid gap-3 sm:grid-cols-5 sm:items-end"
          >
            <div>
              <label htmlFor="manualRollNo" className="block text-xs font-medium text-[#CBD5D4]">
                Roll No *
              </label>
              <input
                id="manualRollNo"
                type="text"
                required
                value={manualRollNo}
                onChange={(e) => setManualRollNo(e.target.value)}
                placeholder="CS2401"
                className="mt-1 w-full rounded-lg border border-white/15 bg-[#0B1112] px-3 py-2 text-sm text-[#F1F5F4] placeholder:text-[#6B7E7C] focus:border-[#2DD4BF] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="manualEmail" className="block text-xs font-medium text-[#CBD5D4]">
                College Email (optional)
              </label>
              <input
                id="manualEmail"
                type="email"
                value={manualEmail}
                onChange={(e) => setManualEmail(e.target.value)}
                placeholder="student@veltech.edu.in"
                className="mt-1 w-full rounded-lg border border-white/15 bg-[#0B1112] px-3 py-2 text-sm text-[#F1F5F4] placeholder:text-[#6B7E7C] focus:border-[#2DD4BF] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="manualPhone" className="block text-xs font-medium text-[#CBD5D4]">
                Phone (optional)
              </label>
              <input
                id="manualPhone"
                type="text"
                value={manualPhone}
                onChange={(e) => setManualPhone(e.target.value)}
                placeholder="9876543210"
                className="mt-1 w-full rounded-lg border border-white/15 bg-[#0B1112] px-3 py-2 text-sm text-[#F1F5F4] placeholder:text-[#6B7E7C] focus:border-[#2DD4BF] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="manualStatus" className="block text-xs font-medium text-[#CBD5D4]">
                Status
              </label>
              <select
                id="manualStatus"
                value={manualStatus}
                onChange={(e) => setManualStatus(e.target.value as OverrideStatus)}
                className="mt-1 w-full rounded-lg border border-white/15 bg-[#0B1112] px-3 py-2 text-sm text-[#F1F5F4] focus:border-[#2DD4BF] focus:outline-none"
              >
                <option value="present">Present</option>
                <option value="excused">Excused</option>
                <option value="rejected">Rejected</option>
              </select>
            </div>

            <button
              type="submit"
              disabled={addingStudent}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg bg-[#2DD4BF] px-4 text-sm font-bold text-[#091414] transition hover:bg-[#5EEAD4] disabled:opacity-50 sm:h-[38px] sm:min-h-0"
            >
              {addingStudent ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Check className="h-4 w-4" aria-hidden="true" />
              )}
              Save Entry
            </button>
          </form>
        </section>

        {/* Filter Tabs + Search + Table */}
        <section className="rounded-2xl border border-white/12 bg-[#111B1C]">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-5 py-4">
            <div role="tablist" aria-label="Filter by status" className="flex flex-wrap gap-1.5">
              {tabs.map((tab) => {
                const active = filter === tab.key;
                return (
                  <button
                    key={tab.key}
                    role="tab"
                    type="button"
                    aria-selected={active}
                    onClick={() => runViewTransition(() => setFilter(tab.key))}
                    className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition sm:min-h-0 ${
                      active
                        ? "bg-[#2DD4BF] text-[#091414]"
                        : "bg-[#0B1112] text-[#CBD5D4] hover:bg-white/10"
                    }`}
                  >
                    <span>{tab.label}</span>
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[11px] tabular-nums ${
                        active ? "bg-[#091414]/20 text-[#091414]" : "bg-white/10 text-[#CBD5D4]"
                      }`}
                    >
                      {tab.count}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="relative w-full sm:w-64">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#7D918F]"
                aria-hidden="true"
              />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search roll no, name, email..."
                aria-label="Search students"
                className="w-full rounded-lg border border-white/15 bg-[#0B1112] py-1.5 pl-9 pr-3 text-xs text-[#F1F5F4] placeholder:text-[#6B7E7C] focus:border-[#2DD4BF] focus:outline-none"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-white/10 bg-[#0B1112] text-xs font-semibold uppercase tracking-wide text-[#9FB0AE]">
                  <th scope="col" className="px-4 py-3">
                    Student
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Contact
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Status
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Check-In &amp; GPS
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Selfie
                  </th>
                  <th scope="col" className="px-4 py-3 text-right">
                    Quick Override
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {filteredRoster.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center text-sm text-[#9FB0AE]">
                      {optimisticRoster.length === 0
                        ? "No enrolled students or check-ins yet for this session."
                        : "No students match the selected filter."}
                    </td>
                  </tr>
                ) : (
                  filteredRoster.map((entry) => {
                    const rowKey = getRowKey(entry);
                    const isUpdating = updatingKey === rowKey;
                    return (
                      <tr key={rowKey} className="hover:bg-white/[0.02]">
                        <td className="px-4 py-3 align-middle">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono text-xs font-semibold text-[#F1F5F4]">
                              {entry.roll_no}
                            </span>
                            {!entry.in_roster && (
                              <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-medium text-amber-300">
                                Walk-in
                              </span>
                            )}
                          </div>
                          {entry.full_name && (
                            <p className="mt-0.5 text-xs text-[#9FB0AE]">{entry.full_name}</p>
                          )}
                        </td>

                        <td className="px-4 py-3 align-middle text-xs text-[#CBD5D4]">
                          <p className="truncate max-w-[220px]">{entry.college_email ?? "--"}</p>
                          <p className="mt-0.5 text-[#9FB0AE]">{entry.phone ?? "--"}</p>
                        </td>

                        <td className="px-4 py-3 align-middle">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                                STATUS_BADGE[entry.status]
                              }`}
                            >
                              {STATUS_LABEL[entry.status]}
                            </span>
                            {entry.source && (
                              <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-medium uppercase text-[#CBD5D4]">
                                {entry.source}
                              </span>
                            )}
                          </div>
                        </td>

                        <td className="px-4 py-3 align-middle text-xs tabular-nums text-[#CBD5D4]">
                          <p>{formatTimestamp(entry.checked_in_at)}</p>
                          <p className="mt-0.5 text-[#9FB0AE]">
                            {entry.distance_m !== null && entry.distance_m !== undefined
                              ? `${Math.round(entry.distance_m)}m from room`
                              : "--"}
                          </p>
                        </td>

                        <td className="px-4 py-3 align-middle">
                          {entry.selfie_url ? (
                            <button
                              type="button"
                              onClick={() => openSelfieModal(rowKey)}
                              className="group relative inline-flex items-center overflow-hidden rounded-lg border border-white/15 bg-[#0B1112] focus-visible:outline-2 focus-visible:outline-[#2DD4BF]"
                              aria-label={`View selfie for ${entry.roll_no}`}
                            >
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={entry.selfie_url}
                                alt={`Check-in selfie for ${entry.roll_no}`}
                                className="h-11 w-11 object-cover transition group-hover:scale-105"
                              />
                            </button>
                          ) : entry.selfie_path ? (
                            <span
                              title="Selfie stored in private bucket; signed preview unavailable without service role key."
                              className="inline-flex items-center gap-1 rounded-md border border-white/15 bg-[#0B1112] px-2 py-1 text-[11px] text-[#9FB0AE]"
                            >
                              <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                              Stored
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-xs text-[#6B7E7C]">
                              <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                              --
                            </span>
                          )}
                        </td>

                        <td className="px-4 py-3 align-middle text-right">
                          <div className="inline-flex items-center gap-1">
                            {(["present", "excused", "rejected"] as const).map((targetStatus) => {
                              const isCurrent = entry.status === targetStatus;
                              const styleMap: Record<OverrideStatus, string> = {
                                present: isCurrent
                                  ? "bg-emerald-500 text-[#091414] border-emerald-500"
                                  : "bg-[#0B1112] text-emerald-300 border-emerald-400/30 hover:bg-emerald-500/15",
                                excused: isCurrent
                                  ? "bg-sky-500 text-[#091414] border-sky-500"
                                  : "bg-[#0B1112] text-sky-300 border-sky-400/30 hover:bg-sky-500/15",
                                rejected: isCurrent
                                  ? "bg-red-500 text-white border-red-500"
                                  : "bg-[#0B1112] text-red-300 border-red-400/30 hover:bg-red-500/15",
                              };
                              return (
                                <button
                                  key={targetStatus}
                                  type="button"
                                  disabled={isUpdating || isCurrent}
                                  onClick={() => handleOverride(entry, targetStatus)}
                                  className={`min-h-[44px] rounded-md border px-2.5 py-1 text-xs font-medium transition disabled:opacity-60 sm:min-h-0 sm:px-2 ${styleMap[targetStatus]}`}
                                >
                                  {STATUS_LABEL[targetStatus]}
                                </button>
                              );
                            })}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>
      </main>

      {/* Selfie Audit Preview Bottom-Sheet Modal */}
      {previewEntry && previewEntry.selfie_url && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="selfie-modal-title"
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/70 p-0 sm:items-center sm:p-4"
          onClick={closeSelfieModal}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            onPointerDown={handleSheetPointerDown}
            onPointerMove={handleSheetPointerMove}
            onPointerUp={handleSheetPointerEnd}
            onPointerCancel={handleSheetPointerEnd}
            style={{
              transform: sheetDragY > 0 ? `translateY(${sheetDragY}px)` : undefined,
              transition:
                isSheetDragging || prefersReducedMotion()
                  ? "none"
                  : "transform 320ms cubic-bezier(0.22, 1, 0.36, 1)",
            }}
            className="w-full max-w-md touch-pan-x overflow-hidden rounded-t-2xl border border-slate-200 bg-white shadow-xl sm:rounded-2xl"
          >
            <div className="flex justify-center pt-2.5 sm:hidden" aria-hidden="true">
              <div className="h-1.5 w-10 rounded-full bg-slate-300" />
            </div>

            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
              <div>
                <h2 id="selfie-modal-title" className="text-sm font-semibold text-slate-900">
                  Selfie Audit · {previewEntry.roll_no}
                </h2>
                {previewEntry.full_name && (
                  <p className="text-xs text-slate-500">{previewEntry.full_name}</p>
                )}
              </div>
              <button
                type="button"
                onClick={closeSelfieModal}
                aria-label="Close selfie preview"
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="bg-slate-900">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={previewEntry.selfie_url}
                alt={`Full-size selfie for ${previewEntry.roll_no}`}
                className="max-h-[420px] w-full object-contain"
              />
            </div>

            <div className="space-y-3 p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                <span>{previewEntry.college_email ?? "--"}</span>
                <span className="tabular-nums">
                  {formatTimestamp(previewEntry.checked_in_at)}
                  {previewEntry.distance_m !== null
                    ? ` · ${Math.round(previewEntry.distance_m)}m`
                    : ""}
                </span>
              </div>

              <div className="flex items-center justify-between gap-2 border-t border-slate-100 pt-3">
                <a
                  href={previewEntry.selfie_url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-h-[44px] items-center gap-1 text-xs font-medium text-teal-700 hover:underline sm:min-h-0"
                >
                  Open original
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </a>

                <div className="flex items-center gap-1.5">
                  {(["present", "excused", "rejected"] as const).map((targetStatus) => (
                    <button
                      key={targetStatus}
                      type="button"
                      disabled={
                        previewEntry.status === targetStatus ||
                        updatingKey === getRowKey(previewEntry)
                      }
                      onClick={() => handleOverride(previewEntry, targetStatus)}
                      className={`min-h-[44px] rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition disabled:opacity-50 sm:min-h-0 ${
                        targetStatus === "rejected"
                          ? "border-red-200 bg-red-50 text-red-700 hover:bg-red-100"
                          : targetStatus === "excused"
                          ? "border-sky-200 bg-sky-50 text-sky-800 hover:bg-sky-100"
                          : "border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                      }`}
                    >
                      {STATUS_LABEL[targetStatus]}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Undo Toast */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-4 right-4 z-50 flex max-w-sm items-center gap-3 rounded-xl border border-slate-800 bg-slate-900 px-4 py-3 text-sm text-white shadow-lg"
        >
          <span className="flex-1">{toast.message}</span>
          {toast.onUndo && (
            <button
              type="button"
              onClick={toast.onUndo}
              className="inline-flex min-h-[44px] items-center rounded-lg bg-teal-600 px-3 py-1 text-xs font-semibold text-white transition hover:bg-teal-500 sm:min-h-0"
            >
              Undo
            </button>
          )}
          <button
            type="button"
            onClick={dismissToast}
            aria-label="Dismiss notification"
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-slate-400 transition hover:text-white sm:min-h-0 sm:min-w-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
    </div>
  );
}