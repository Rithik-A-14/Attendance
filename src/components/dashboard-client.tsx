"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  MapPin,
  Plus,
  Users,
  LogOut,
  QrCode,
  Loader2,
  BookOpen,
  Play,
  History,
  Shield,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { CommandMenu, type CommandAction } from "./command-menu";
import { RosterUpload } from "./roster-upload";
import type { NormalizedStudentRow } from "@/lib/roster/parse-spreadsheet";

export interface CourseSummary {
  id: string;
  code: string;
  name: string;
  default_lat: number;
  default_lng: number;
  default_radius_m: number;
  strict_roster: boolean;
  course_students?: { count: number }[];
}

interface DashboardClientProps {
  userEmail: string;
  initialCourses: CourseSummary[];
}

export function DashboardClient({ userEmail, initialCourses }: DashboardClientProps) {
  const router = useRouter();
  const [courses, setCourses] = useState<CourseSummary[]>(initialCourses);
  const [showForm, setShowForm] = useState(initialCourses.length === 0);

  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [lat, setLat] = useState("");
  const [lng, setLng] = useState("");
  const [radius, setRadius] = useState("300");
  const [locationNote, setLocationNote] = useState<string | null>(null);
  const [strictRoster, setStrictRoster] = useState(false);
  const [students, setStudents] = useState<NormalizedStudentRow[]>([]);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [startingCourseId, setStartingCourseId] = useState<string | null>(null);
  const [sessionError, setSessionError] = useState<{
    courseId: string;
    message: string;
  } | null>(null);
  const [editingCourseId, setEditingCourseId] = useState<string | null>(null);
  const [editLat, setEditLat] = useState("");
  const [editLng, setEditLng] = useState("");
  const [editRadius, setEditRadius] = useState("");
  const [savingGeofence, setSavingGeofence] = useState(false);
  const [editGeofenceError, setEditGeofenceError] = useState<string | null>(null);
  const [lastTimingNote, setLastTimingNote] = useState<string | null>(null);
  const [activeElapsedMs, setActiveElapsedMs] = useState(0);

  const createCourseKeyRef = useRef<string | null>(null);
  const startSessionKeysRef = useRef<Record<string, string>>({});

  const isBusy = submitting || startingCourseId !== null || savingGeofence;

  useEffect(() => {
    if (!isBusy) {
      setActiveElapsedMs(0);
      return;
    }
    const start = performance.now();
    const id = window.setInterval(() => {
      setActiveElapsedMs(Math.round(performance.now() - start));
    }, 100);
    return () => window.clearInterval(id);
  }, [isBusy]);

  // Stale-while-revalidate on window focus, online reconnect, or visible tab
  useEffect(() => {
    const revalidate = () => {
      router.refresh();
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        router.refresh();
      }
    };
    window.addEventListener("focus", revalidate);
    window.addEventListener("online", revalidate);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("focus", revalidate);
      window.removeEventListener("online", revalidate);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [router]);

  function resetCreateCourseKey() {
    createCourseKeyRef.current = null;
  }

  function handleStudentsReady(rows: NormalizedStudentRow[]) {
    resetCreateCourseKey();
    setStudents(rows);
  }

  function useCurrentLocation() {
    if (!navigator.geolocation) {
      setError("Geolocation is not supported by your browser.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        resetCreateCourseKey();
        const accuracyM = Math.round(pos.coords.accuracy);
        setLat(pos.coords.latitude.toFixed(6));
        setLng(pos.coords.longitude.toFixed(6));
        setLocationNote(
          accuracyM > 100
            ? `Captured (±${accuracyM}m accuracy — laptop/Wi-Fi location can be 200–500m off; consider increasing radius or pasting exact coordinates from Google Maps).`
            : `Captured (±${accuracyM}m accuracy).`
        );
        setError(null);
      },
      (err) => setError(`Location error: ${err.message}`),
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }

  async function handleCreateCourse(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setError(null);
    setSubmitting(true);

    if (!createCourseKeyRef.current) {
      createCourseKeyRef.current = crypto.randomUUID();
    }

    const reqStart = performance.now();
    try {
      const res = await fetch("/api/courses", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": createCourseKeyRef.current,
        },
        body: JSON.stringify({
          code,
          name,
          default_lat: Number(lat),
          default_lng: Number(lng),
          default_radius_m: Number(radius),
          strict_roster: strictRoster,
          students,
        }),
      });
      const data = await res.json();
      const durationMs = Math.round(performance.now() - reqStart);
      if (!res.ok) {
        throw new Error(data.error ?? "Failed to create classroom");
      }

      resetCreateCourseKey();
      setCourses((prev) => [
        { ...data.course, course_students: [{ count: data.studentCount ?? 0 }] },
        ...prev,
      ]);
      setLastTimingNote(`Classroom saved in ${durationMs}ms`);
      setCode("");
      setName("");
      setStudents([]);
      setShowForm(false);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create classroom");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleStartSession(courseId: string) {
    if (startingCourseId) return;
    setSessionError(null);
    setStartingCourseId(courseId);

    if (!startSessionKeysRef.current[courseId]) {
      startSessionKeysRef.current[courseId] = crypto.randomUUID();
    }

    const reqStart = performance.now();
    try {
      const res = await fetch("/api/sessions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": startSessionKeysRef.current[courseId],
        },
        body: JSON.stringify({ course_id: courseId }),
      });
      const data = await res.json().catch(() => ({}));
      const durationMs = Math.round(performance.now() - reqStart);
      if (!res.ok || !data.session?.id) {
        throw new Error(data.error ?? "Failed to start live session");
      }

      delete startSessionKeysRef.current[courseId];
      setLastTimingNote(`Session started in ${durationMs}ms`);
      router.push(`/dashboard/sessions/${data.session.id}/projector`);
    } catch (err) {
      setSessionError({
        courseId,
        message: err instanceof Error ? err.message : "Failed to start live session",
      });
      setStartingCourseId(null);
    }
  }

  function startEditingGeofence(c: CourseSummary) {
    setEditingCourseId(c.id);
    setEditLat(String(c.default_lat));
    setEditLng(String(c.default_lng));
    setEditRadius(String(c.default_radius_m));
    setEditGeofenceError(null);
  }

  function useCurrentLocationForEdit() {
    if (!navigator.geolocation) {
      setEditGeofenceError("Geolocation is not supported by your browser.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setEditLat(pos.coords.latitude.toFixed(6));
        setEditLng(pos.coords.longitude.toFixed(6));
        setEditGeofenceError(null);
      },
      (err) => setEditGeofenceError(`Location error: ${err.message}`),
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }

  async function handleSaveGeofence(e: React.FormEvent, courseId: string) {
    e.preventDefault();
    if (savingGeofence) return;
    setEditGeofenceError(null);
    setSavingGeofence(true);
    const reqStart = performance.now();
    try {
      const res = await fetch(`/api/courses/${courseId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          default_lat: Number(editLat),
          default_lng: Number(editLng),
          default_radius_m: Number(editRadius),
        }),
      });
      const data = await res.json().catch(() => ({}));
      const durationMs = Math.round(performance.now() - reqStart);
      if (!res.ok || !data.course) {
        throw new Error(data.error ?? "Failed to update geofence");
      }
      setCourses((prev) =>
        prev.map((item) =>
          item.id === courseId ? { ...item, ...data.course } : item
        )
      );
      setLastTimingNote(`Geofence updated in ${durationMs}ms`);
      setEditingCourseId(null);
      router.refresh();
    } catch (err) {
      setEditGeofenceError(err instanceof Error ? err.message : "Failed to update geofence");
    } finally {
      setSavingGeofence(false);
    }
  }

  const handleSignOut = useCallback(async () => {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push("/login");
    router.refresh();
  }, [router]);

  const commandActions = useMemo<CommandAction[]>(
    () => [
      {
        id: "new-classroom",
        label: showForm ? "Close New Classroom Form" : "New Classroom",
        keywords: ["create", "course", "classroom", "add"],
        onSelect: () => setShowForm((v) => !v),
      },
      {
        id: "refresh-dashboard",
        label: "Refresh",
        keywords: ["reload", "sync", "courses"],
        onSelect: () => router.refresh(),
      },
      {
        id: "sign-out",
        label: "Sign Out",
        keywords: ["logout", "exit"],
        onSelect: () => {
          void handleSignOut();
        },
      },
    ],
    [showForm, router, handleSignOut]
  );

  return (
    <div className="min-h-screen bg-[#0B1112] text-[#F1F5F4]">
      <header className="border-b border-white/10 bg-[#111B1C]">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-4">
          <Link href="/" className="flex items-center gap-2 font-bold tracking-tight text-[#F1F5F4]">
            <QrCode className="h-5 w-5 text-[#2DD4BF]" aria-hidden="true" />
            <span>Attendance</span>
          </Link>
          <div className="flex items-center gap-2 sm:gap-3">
            <span className="hidden text-xs text-[#9FB0AE] sm:inline">{userEmail}</span>
            <CommandMenu actions={commandActions} />
            <Link
              href="/dashboard/admin"
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-white/15 bg-[#0B1112] px-3 py-1.5 text-xs font-medium text-[#CBD5D4] transition hover:border-white/30 hover:text-[#F1F5F4]"
            >
              <Shield className="h-3.5 w-3.5 text-[#2DD4BF]" aria-hidden="true" />
              Admin
            </Link>
            <button
              type="button"
              data-no-prerender
              onClick={handleSignOut}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-white/15 bg-[#0B1112] px-3 py-1.5 text-xs font-medium text-[#CBD5D4] transition hover:border-white/30 hover:text-[#F1F5F4]"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              Sign Out
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-6 py-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-[#F1F5F4]">Classrooms</h1>
            <p className="mt-1 text-sm text-[#9FB0AE]">
              Create classrooms, upload student Excel rosters, and launch live QR sessions.
            </p>
            {lastTimingNote && (
              <p className="mt-1.5 font-mono text-xs tabular-nums text-[#2DD4BF]" role="status">
                {lastTimingNote}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() => setShowForm((v) => !v)}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-[#2DD4BF] px-4 py-2 text-sm font-bold text-[#091414] transition hover:bg-[#5EEAD4]"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            {showForm ? "Cancel" : "New Classroom"}
          </button>
        </div>

        {showForm && (
          <form
            onSubmit={handleCreateCourse}
            className="mt-6 space-y-5 rounded-2xl border border-white/12 bg-[#111B1C] p-6"
          >
            <h2 className="text-lg font-bold text-[#F1F5F4]">Create Classroom</h2>

            {error && (
              <div role="alert" className="rounded-lg border border-red-400/40 bg-red-950/40 px-3.5 py-2.5 text-sm text-red-200">
                {error}
              </div>
            )}

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="courseCode" className="block text-sm font-medium text-[#CBD5D4]">
                  Course Code
                </label>
                <input
                  id="courseCode"
                  type="text"
                  required
                  value={code}
                  onChange={(e) => {
                    resetCreateCourseKey();
                    setCode(e.target.value);
                  }}
                  placeholder="CS101"
                  className="mt-1 w-full rounded-lg border border-white/15 bg-[#0B1112] px-3 py-2 text-sm text-[#F1F5F4] placeholder:text-[#6B7E7C] focus:border-[#2DD4BF] focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="courseName" className="block text-sm font-medium text-[#CBD5D4]">
                  Classroom / Course Name
                </label>
                <input
                  id="courseName"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => {
                    resetCreateCourseKey();
                    setName(e.target.value);
                  }}
                  placeholder="Data Structures — Section A"
                  className="mt-1 w-full rounded-lg border border-white/15 bg-[#0B1112] px-3 py-2 text-sm text-[#F1F5F4] placeholder:text-[#6B7E7C] focus:border-[#2DD4BF] focus:outline-none"
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <label htmlFor="lat" className="block text-sm font-medium text-[#CBD5D4]">
                  Classroom Latitude
                </label>
                <input
                  id="lat"
                  type="number"
                  step="any"
                  required
                  value={lat}
                  onChange={(e) => {
                    resetCreateCourseKey();
                    setLat(e.target.value);
                  }}
                  placeholder="13.17705"
                  className="mt-1 w-full rounded-lg border border-white/15 bg-[#0B1112] px-3 py-2 text-sm text-[#F1F5F4] placeholder:text-[#6B7E7C] focus:border-[#2DD4BF] focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="lng" className="block text-sm font-medium text-[#CBD5D4]">
                  Classroom Longitude
                </label>
                <input
                  id="lng"
                  type="number"
                  step="any"
                  required
                  value={lng}
                  onChange={(e) => {
                    resetCreateCourseKey();
                    setLng(e.target.value);
                  }}
                  placeholder="80.09769"
                  className="mt-1 w-full rounded-lg border border-white/15 bg-[#0B1112] px-3 py-2 text-sm text-[#F1F5F4] placeholder:text-[#6B7E7C] focus:border-[#2DD4BF] focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="radius" className="block text-sm font-medium text-[#CBD5D4]">
                  Geofence Radius (m)
                </label>
                <input
                  id="radius"
                  type="number"
                  min={10}
                  max={5000}
                  required
                  value={radius}
                  onChange={(e) => {
                    resetCreateCourseKey();
                    setRadius(e.target.value);
                  }}
                  className="mt-1 w-full rounded-lg border border-white/15 bg-[#0B1112] px-3 py-2 text-sm text-[#F1F5F4] focus:border-[#2DD4BF] focus:outline-none"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={useCurrentLocation}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-white/15 bg-[#0B1112] px-3 py-1.5 text-xs font-medium text-[#CBD5D4] transition hover:border-white/30 hover:text-[#F1F5F4]"
              >
                <MapPin className="h-3.5 w-3.5 text-[#2DD4BF]" aria-hidden="true" />
                Use My Current Location
              </button>

              <label className="inline-flex items-center gap-2 text-xs text-[#CBD5D4]">
                <input
                  type="checkbox"
                  checked={strictRoster}
                  onChange={(e) => {
                    resetCreateCourseKey();
                    setStrictRoster(e.target.checked);
                  }}
                  className="rounded border-white/25 bg-[#0B1112] text-[#2DD4BF] focus:ring-[#2DD4BF]"
                />
                Strict roster mode (only enrolled students can check in)
              </label>
            </div>

            {locationNote && (
              <p className="text-xs text-amber-300" role="status">
                {locationNote}
              </p>
            )}

            <RosterUpload onStudentsReady={handleStudentsReady} />

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[#2DD4BF] px-5 py-2.5 text-sm font-bold text-[#091414] transition hover:bg-[#5EEAD4] disabled:opacity-50"
              >
                {submitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                <span className="tabular-nums">
                  {submitting ? `Saving… ${(activeElapsedMs / 1000).toFixed(1)}s` : "Save Classroom"}
                </span>
              </button>
            </div>
          </form>
        )}

        <section className="mt-8 grid gap-4 sm:grid-cols-2">
          {courses.length === 0 ? (
            <div className="col-span-full rounded-2xl border border-dashed border-white/15 bg-[#111B1C] p-10 text-center">
              <BookOpen className="mx-auto h-8 w-8 text-[#7D918F]" aria-hidden="true" />
              <p className="mt-3 text-sm font-medium text-[#F1F5F4]">No classrooms yet</p>
              <p className="mt-1 text-xs text-[#9FB0AE]">
                Create your first classroom above and upload a student Excel sheet.
              </p>
            </div>
          ) : (
            courses.map((c) => {
              const count = c.course_students?.[0]?.count ?? 0;
              return (
                <div
                  key={c.id}
                  className="flex flex-col justify-between rounded-2xl border border-white/12 bg-[#111B1C] p-5"
                >
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="rounded-md bg-[#0F766E]/30 px-2 py-0.5 font-mono text-xs font-bold text-[#2DD4BF]">
                        {c.code}
                      </span>
                      <span className="inline-flex items-center gap-1 text-xs tabular-nums text-[#9FB0AE]">
                        <Users className="h-3.5 w-3.5" aria-hidden="true" />
                        {count} students
                      </span>
                    </div>
                    <h3 className="mt-2.5 text-base font-bold text-[#F1F5F4]">{c.name}</h3>
                    <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-xs text-[#9FB0AE]">
                      <span className="font-mono tabular-nums">
                        Geofence: {c.default_lat.toFixed(4)}, {c.default_lng.toFixed(4)} · {c.default_radius_m}m
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          editingCourseId === c.id
                            ? setEditingCourseId(null)
                            : startEditingGeofence(c)
                        }
                        className="font-semibold text-[#2DD4BF] hover:underline"
                      >
                        {editingCourseId === c.id ? "Close" : "Edit Geofence"}
                      </button>
                    </div>
                    {editingCourseId === c.id && (
                      <form
                        onSubmit={(e) => void handleSaveGeofence(e, c.id)}
                        className="mt-3 space-y-2.5 rounded-xl border border-white/12 bg-[#0B1112] p-3"
                      >
                        {editGeofenceError && (
                          <p role="alert" className="text-xs text-red-300">
                            {editGeofenceError}
                          </p>
                        )}
                        <div className="grid grid-cols-3 gap-2">
                          <label className="block text-[11px] font-medium text-[#9FB0AE]">
                            Lat
                            <input
                              type="number"
                              step="any"
                              required
                              value={editLat}
                              onChange={(e) => setEditLat(e.target.value)}
                              className="mt-0.5 w-full rounded-md border border-white/15 bg-[#111B1C] px-2 py-1 text-xs text-[#F1F5F4]"
                            />
                          </label>
                          <label className="block text-[11px] font-medium text-[#9FB0AE]">
                            Lng
                            <input
                              type="number"
                              step="any"
                              required
                              value={editLng}
                              onChange={(e) => setEditLng(e.target.value)}
                              className="mt-0.5 w-full rounded-md border border-white/15 bg-[#111B1C] px-2 py-1 text-xs text-[#F1F5F4]"
                            />
                          </label>
                          <label className="block text-[11px] font-medium text-[#9FB0AE]">
                            Radius (m)
                            <input
                              type="number"
                              min={10}
                              max={5000}
                              required
                              value={editRadius}
                              onChange={(e) => setEditRadius(e.target.value)}
                              className="mt-0.5 w-full rounded-md border border-white/15 bg-[#111B1C] px-2 py-1 text-xs text-[#F1F5F4]"
                            />
                          </label>
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={useCurrentLocationForEdit}
                            className="inline-flex min-h-[36px] items-center gap-1 rounded-md border border-white/15 bg-[#111B1C] px-2.5 py-1 text-[11px] font-medium text-[#CBD5D4] hover:border-white/30"
                          >
                            <MapPin className="h-3 w-3 text-[#2DD4BF]" aria-hidden="true" />
                            Use GPS
                          </button>
                          <button
                            type="submit"
                            disabled={savingGeofence}
                            className="inline-flex min-h-[36px] items-center gap-1 rounded-md bg-[#2DD4BF] px-3 py-1 text-[11px] font-bold text-[#091414] hover:bg-[#5EEAD4] disabled:opacity-50"
                          >
                            {savingGeofence ? `Saving… ${(activeElapsedMs / 1000).toFixed(1)}s` : "Save"}
                          </button>
                        </div>
                      </form>
                    )}
                  </div>
                  <div className="mt-4 border-t border-white/10 pt-3">
                    {sessionError?.courseId === c.id && (
                      <p role="alert" className="mb-2 text-xs text-red-300">
                        {sessionError.message}
                      </p>
                    )}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => void handleStartSession(c.id)}
                        disabled={startingCourseId !== null}
                        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-[#0F766E] px-3.5 py-2 text-xs font-bold text-white transition hover:bg-[#14B8A6] hover:text-[#091414] disabled:opacity-50"
                      >
                        {startingCourseId === c.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                        ) : (
                          <Play className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        <span className="tabular-nums">
                          {startingCourseId === c.id
                            ? `Starting… ${(activeElapsedMs / 1000).toFixed(1)}s`
                            : "Start Live Session"}
                        </span>
                      </button>

                      <Link
                        href={`/dashboard/courses/${c.id}`}
                        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-white/15 bg-[#0B1112] px-3 py-2 text-xs font-medium text-[#CBD5D4] transition hover:border-white/30 hover:text-[#F1F5F4]"
                      >
                        <History className="h-3.5 w-3.5" aria-hidden="true" />
                        Sessions
                      </Link>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </section>
      </main>
    </div>
  );
}
