"use client";

import Image from "next/image";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { isAllowedVeltechEmail } from "@/lib/validation/email";
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  Loader2,
  MapPin,
  QrCode,
  RefreshCw,
  RotateCcw,
  Upload,
} from "lucide-react";

const PROFILE_STORAGE_KEY = "attendance_student_profile";
const MAX_SELFIE_DIMENSION = 960;
const MAX_SELFIE_BYTES = 2 * 1024 * 1024;
const ALLOWED_DATA_URL_RE = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/;

interface StudentProfile {
  roll_no: string;
  college_email: string;
  phone: string;
}

type GeoState =
  | { status: "idle" | "locating" }
  | { status: "ready"; lat: number; lng: number; accuracy: number }
  | { status: "error"; message: string };

type CameraMode = "starting" | "live" | "captured" | "unavailable";

interface CheckinSuccess {
  record: {
    id?: string;
    session_id: string;
    roll_no: string;
    college_email: string;
    status: string;
    distance_m: number;
    checked_in_at: string;
  };
  course?: {
    id: string;
    code: string;
    name: string;
  };
}

interface SubmitErrorState {
  status: number;
  message: string;
  distanceM?: number;
  radiusM?: number;
}

function estimateBase64Bytes(dataUrl: string): number {
  const match = ALLOWED_DATA_URL_RE.exec(dataUrl);
  if (!match) return Number.POSITIVE_INFINITY;
  const b64 = match[2];
  const padding = b64.endsWith("==") ? 2 : b64.endsWith("=") ? 1 : 0;
  return Math.floor((b64.length * 3) / 4) - padding;
}

function generateIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function saveStudentProfile(profile: StudentProfile): void {
  try {
    window.localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // Ignore storage quota or private-mode restrictions.
  }
}

export function CheckinClient() {
  const searchParams = useSearchParams();
  const token = searchParams.get("t")?.trim() ?? "";

  const [rollNo, setRollNo] = useState("");
  const [collegeEmail, setCollegeEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [profileRestored, setProfileRestored] = useState(false);
  const [profileHydrated, setProfileHydrated] = useState(false);

  const [geoState, setGeoState] = useState<GeoState>({ status: "idle" });

  const [cameraMode, setCameraMode] = useState<CameraMode>("starting");
  const [videoReady, setVideoReady] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [selfieDataUrl, setSelfieDataUrl] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<SubmitErrorState | null>(null);
  const [success, setSuccess] = useState<CheckinSuccess | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const mountedRef = useRef(true);
  const idempotencyKeyRef = useRef<string | null>(null);

  const stopCameraStream = useCallback(() => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setVideoReady(false);
  }, []);

  const requestLocation = useCallback(() => {
    if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
      setGeoState({
        status: "error",
        message:
          "Geolocation is not supported by your browser. Ask your teacher for a manual override.",
      });
      return;
    }

    setGeoState({ status: "locating" });
    navigator.geolocation.getCurrentPosition(
      (position) => {
        if (!mountedRef.current) return;
        setGeoState({
          status: "ready",
          lat: position.coords.latitude,
          lng: position.coords.longitude,
          accuracy: position.coords.accuracy,
        });
      },
      (err) => {
        if (!mountedRef.current) return;
        let message = "Unable to read GPS location. Tap Retry GPS to try again.";
        if (err.code === 1) {
          message =
            "Location permission denied. Enable location access in browser settings and tap Retry GPS.";
        } else if (err.code === 2) {
          message =
            "GPS position unavailable. Move near a window or enable device location services, then retry.";
        } else if (err.code === 3) {
          message = "GPS request timed out. Tap Retry GPS to acquire a fresh fix.";
        }
        setGeoState({ status: "error", message });
      },
      {
        enableHighAccuracy: true,
        timeout: 15000,
        maximumAge: 10000,
      }
    );
  }, []);

  const startCamera = useCallback(async () => {
    stopCameraStream();
    setCameraError(null);

    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== "function"
    ) {
      setCameraMode("unavailable");
      setCameraError(
        "Live camera preview is unavailable in this browser. Use the camera capture button below."
      );
      return;
    }

    setCameraMode("starting");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user" },
        audio: false,
      });

      if (!mountedRef.current) {
        for (const track of stream.getTracks()) {
          track.stop();
        }
        return;
      }

      streamRef.current = stream;
      setCameraMode("live");

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        videoRef.current.play().catch(() => {
          // Autoplay promise rejections are handled via user interaction / metadata events.
        });
      }
    } catch (err) {
      if (!mountedRef.current) return;
      setCameraMode("unavailable");
      const name = err instanceof DOMException ? err.name : "";
      if (name === "NotAllowedError" || name === "PermissionDeniedError") {
        setCameraError(
          "Camera permission was denied. Allow camera access and retry, or use the capture button below."
        );
      } else {
        setCameraError(
          "Front camera stream could not start. Use the native camera capture button below."
        );
      }
    }
  }, [stopCameraStream]);

  // Hydrate saved student details from localStorage on mount.
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(PROFILE_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<StudentProfile>;
        const restoredRoll =
          typeof parsed.roll_no === "string" ? parsed.roll_no : "";
        const restoredEmail =
          typeof parsed.college_email === "string" ? parsed.college_email : "";
        const restoredPhone =
          typeof parsed.phone === "string" ? parsed.phone : "";

        if (restoredRoll || restoredEmail || restoredPhone) {
          setRollNo(restoredRoll);
          setCollegeEmail(restoredEmail);
          setPhone(restoredPhone);
          setProfileRestored(true);
        }
      }
    } catch {
      // Ignore malformed localStorage data.
    } finally {
      setProfileHydrated(true);
    }
  }, []);

  // Keep cached profile updated for quick recovery if a QR token rotates before submission.
  useEffect(() => {
    if (!profileHydrated) return;
    if (!rollNo && !collegeEmail && !phone) return;
    saveStudentProfile({
      roll_no: rollNo,
      college_email: collegeEmail,
      phone,
    });
  }, [profileHydrated, rollNo, collegeEmail, phone]);

  // Attach active MediaStream whenever the video element renders in live mode.
  useEffect(() => {
    if (cameraMode === "live" && videoRef.current && streamRef.current) {
      if (videoRef.current.srcObject !== streamRef.current) {
        videoRef.current.srcObject = streamRef.current;
      }
      videoRef.current.play().catch(() => {});
    }
  }, [cameraMode]);

  // Reset the idempotency key whenever the check-in payload inputs or QR token change.
  const geoLat = geoState.status === "ready" ? geoState.lat : null;
  const geoLng = geoState.status === "ready" ? geoState.lng : null;
  useEffect(() => {
    idempotencyKeyRef.current = null;
  }, [token, rollNo, collegeEmail, phone, selfieDataUrl, geoLat, geoLng]);

  // Start GPS & front camera automatically when a valid ?t= token parameter is present.
  useEffect(() => {
    mountedRef.current = true;
    if (token) {
      requestLocation();
      void startCamera();
    }
    return () => {
      mountedRef.current = false;
      stopCameraStream();
    };
  }, [token, requestLocation, startCamera, stopCameraStream]);

  function captureSelfie() {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || video.videoWidth === 0 || video.videoHeight === 0) {
      setCameraError("Camera is still warming up. Wait a moment and tap Capture again.");
      return;
    }

    const scale = Math.min(
      1,
      MAX_SELFIE_DIMENSION / Math.max(video.videoWidth, video.videoHeight)
    );
    const width = Math.max(1, Math.round(video.videoWidth * scale));
    const height = Math.max(1, Math.round(video.videoHeight * scale));

    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      setCameraError("Unable to initialize camera snapshot canvas.");
      return;
    }

    ctx.drawImage(video, 0, 0, width, height);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.85);
    stopCameraStream();
    setSelfieDataUrl(dataUrl);
    setCameraMode("captured");
    setCameraError(null);
    setSubmitError(null);
  }

  function handleFallbackFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    setCameraError(null);
    setSubmitError(null);

    const objectUrl = URL.createObjectURL(file);
    const img = new window.Image();

    img.onload = () => {
      try {
        const canvas = canvasRef.current;
        if (!canvas) {
          throw new Error("Snapshot canvas unavailable");
        }
        const scale = Math.min(
          1,
          MAX_SELFIE_DIMENSION / Math.max(img.naturalWidth || 1, img.naturalHeight || 1)
        );
        const width = Math.max(1, Math.round((img.naturalWidth || 640) * scale));
        const height = Math.max(1, Math.round((img.naturalHeight || 480) * scale));

        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          throw new Error("Snapshot context unavailable");
        }
        ctx.drawImage(img, 0, 0, width, height);
        const compressed = canvas.toDataURL("image/jpeg", 0.85);
        if (estimateBase64Bytes(compressed) > MAX_SELFIE_BYTES) {
          setCameraError("Captured photo is still larger than 2MB. Please retake.");
          return;
        }
        setSelfieDataUrl(compressed);
        setCameraMode("captured");
      } catch {
        setCameraError("Could not process captured photo. Please try again.");
      } finally {
        URL.revokeObjectURL(objectUrl);
      }
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      const reader = new FileReader();
      reader.onload = () => {
        const result = typeof reader.result === "string" ? reader.result : "";
        if (
          ALLOWED_DATA_URL_RE.test(result) &&
          estimateBase64Bytes(result) <= MAX_SELFIE_BYTES
        ) {
          setSelfieDataUrl(result);
          setCameraMode("captured");
        } else {
          setCameraError(
            "Please upload a JPEG, PNG, or WebP selfie under 2MB."
          );
        }
      };
      reader.onerror = () => {
        setCameraError("Could not read selected photo. Please try again.");
      };
      reader.readAsDataURL(file);
    };

    img.src = objectUrl;
  }

  function handleRetakeSelfie() {
    setSelfieDataUrl(null);
    setCameraError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
    void startCamera();
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setSubmitError(null);

    if (!token) {
      setSubmitError({
        status: 400,
        message: "Missing QR token. Scan the live QR code on the projector.",
      });
      return;
    }

    const trimmedRoll = rollNo.trim();
    const trimmedEmail = collegeEmail.trim().toLowerCase();
    const trimmedPhone = phone.trim();

    if (!isAllowedVeltechEmail(trimmedEmail)) {
      setSubmitError({
        status: 400,
        message: "Only @veltech.edu.in email addresses are allowed.",
      });
      return;
    }

    saveStudentProfile({
      roll_no: trimmedRoll,
      college_email: trimmedEmail,
      phone: trimmedPhone,
    });

    if (geoState.status !== "ready") {
      setSubmitError({
        status: 400,
        message:
          geoState.status === "locating"
            ? "Still acquiring your GPS coordinates. Please wait a moment and tap Check In."
            : "Classroom GPS location is required. Tap Retry GPS above before checking in.",
      });
      return;
    }

    if (!selfieDataUrl) {
      setSubmitError({
        status: 400,
        message: "Please capture a live selfie before submitting attendance.",
      });
      return;
    }

    if (!idempotencyKeyRef.current) {
      idempotencyKeyRef.current = generateIdempotencyKey();
    }
    const idempotencyKey = idempotencyKeyRef.current;

    setSubmitting(true);
    try {
      const response = await fetch("/api/checkin", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": idempotencyKey,
        },
        body: JSON.stringify({
          token,
          roll_no: trimmedRoll,
          college_email: trimmedEmail,
          phone: trimmedPhone,
          lat: geoState.lat,
          lng: geoState.lng,
          selfie_data_url: selfieDataUrl,
        }),
      });

      let data: Partial<CheckinSuccess> & {
        error?: string;
        distanceM?: number;
        radius_m?: number;
      } = {};
      try {
        data = await response.json();
      } catch {
        data = {};
      }

      if (!response.ok || !data.record) {
        setSubmitError({
          status: response.status,
          message: data.error ?? "Check-in failed. Please try again.",
          distanceM: data.distanceM,
          radiusM: data.radius_m,
        });
        return;
      }

      stopCameraStream();
      idempotencyKeyRef.current = null;
      setSuccess({
        record: data.record,
        course: data.course,
      });
    } catch {
      setSubmitError({
        status: 0,
        message:
          "Network error while submitting check-in. Check your connection and tap Check In again.",
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="min-h-dvh bg-slate-50 px-4 pb-[max(2.5rem,env(safe-area-inset-bottom))] pt-[max(1.25rem,env(safe-area-inset-top))] text-slate-900">
      <div className="mx-auto w-full max-w-md space-y-4">
        <header className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-xs">
          <div className="flex items-center gap-2 font-semibold text-slate-900">
            <QrCode className="h-5 w-5 text-teal-700" aria-hidden="true" />
            <span>Attendance Check-In</span>
          </div>
          <span
            className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
              token
                ? "bg-teal-50 text-teal-800"
                : "bg-amber-50 text-amber-800"
            }`}
          >
            {token ? "QR Scanned" : "No QR Token"}
          </span>
        </header>

        {!token ? (
          <section
            role="alert"
            className="rounded-2xl border border-amber-200 bg-white p-6 text-center shadow-sm"
          >
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-amber-50 text-amber-700">
              <QrCode className="h-6 w-6" aria-hidden="true" />
            </div>
            <h1 className="mt-3 text-lg font-semibold text-slate-900">
              Scan Classroom QR Code
            </h1>
            <p className="mt-1.5 text-sm text-slate-600">
              This check-in link is missing a QR token. Open your phone camera and scan the live QR
              code projected by your teacher.
            </p>
          </section>
        ) : success ? (
          <section
            role="status"
            className="rounded-2xl border border-emerald-200 bg-white p-6 shadow-sm"
          >
            <div className="flex flex-col items-center text-center">
              <div className="flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
                <CheckCircle2 className="h-8 w-8" aria-hidden="true" />
              </div>
              <span className="mt-3 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold uppercase tracking-wide text-emerald-800">
                Present
              </span>
              <h1 className="mt-2 text-2xl font-bold text-slate-900">
                Attendance Recorded
              </h1>
              {success.course && (
                <p className="mt-1 text-sm font-medium text-teal-800">
                  {success.course.code} — {success.course.name}
                </p>
              )}
            </div>

            <dl className="mt-6 divide-y divide-slate-100 rounded-xl border border-slate-200 bg-slate-50/70 text-sm">
              <div className="flex items-center justify-between px-4 py-3">
                <dt className="text-slate-500">Status</dt>
                <dd className="font-semibold capitalize text-emerald-700">
                  {success.record.status}
                </dd>
              </div>
              <div className="flex items-center justify-between px-4 py-3">
                <dt className="text-slate-500">Roll Number</dt>
                <dd className="font-medium text-slate-900">
                  {success.record.roll_no}
                </dd>
              </div>
              <div className="flex items-center justify-between px-4 py-3">
                <dt className="text-slate-500">Distance</dt>
                <dd className="font-medium tabular-nums text-slate-900">
                  {Math.round(success.record.distance_m)}m from room
                </dd>
              </div>
              <div className="flex items-center justify-between px-4 py-3">
                <dt className="text-slate-500">Checked In At</dt>
                <dd className="font-medium tabular-nums text-slate-900">
                  {new Date(success.record.checked_in_at).toLocaleString()}
                </dd>
              </div>
            </dl>

            <p className="mt-4 text-center text-xs text-slate-500">
              Your details remain saved on this device for your next class. You may close this tab.
            </p>
            <p className="mt-2 text-center text-xs text-slate-500">
              <Link href="/privacy" className="font-medium text-teal-700 hover:underline">
                Privacy Policy
              </Link>
            </p>
          </section>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Step 1: GPS Location Card */}
            <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <MapPin className="h-4 w-4 text-teal-700" aria-hidden="true" />
                  <h2 className="text-sm font-semibold text-slate-900">
                    1. Classroom GPS Location
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={requestLocation}
                  disabled={geoState.status === "locating"}
                  className="inline-flex min-h-[44px] touch-manipulation items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1 text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${
                      geoState.status === "locating" ? "animate-spin" : ""
                    }`}
                    aria-hidden="true"
                  />
                  Retry GPS
                </button>
              </div>

              <div className="mt-2.5 text-xs" role="status">
                {geoState.status === "locating" || geoState.status === "idle" ? (
                  <p className="flex items-center gap-2 text-slate-600">
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-teal-700" aria-hidden="true" />
                    Acquiring GPS coordinates…
                  </p>
                ) : geoState.status === "ready" ? (
                  <div className="space-y-1">
                    <p className="flex items-center gap-1.5 font-medium tabular-nums text-emerald-700">
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      Location locked (±{Math.round(geoState.accuracy)}m accuracy)
                    </p>
                    <p className="tabular-nums text-slate-500">
                      {geoState.lat.toFixed(5)}, {geoState.lng.toFixed(5)}
                    </p>
                    {geoState.accuracy > 100 && (
                      <p className="text-amber-700">
                        Accuracy is low indoors; tap Retry GPS near a window if needed.
                      </p>
                    )}
                  </div>
                ) : geoState.status === "error" ? (
                  <p className="text-red-700">{geoState.message}</p>
                ) : null}
              </div>
            </section>

            {/* Step 2: Live Selfie Card */}
            <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Camera className="h-4 w-4 text-teal-700" aria-hidden="true" />
                  <h2 className="text-sm font-semibold text-slate-900">
                    2. Live Front Selfie
                  </h2>
                </div>
                {cameraMode === "captured" && (
                  <button
                    type="button"
                    onClick={handleRetakeSelfie}
                    className="inline-flex min-h-[44px] touch-manipulation items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    Retake
                  </button>
                )}
              </div>

              <canvas ref={canvasRef} className="hidden" aria-hidden="true" />

              {cameraError && (
                <p role="alert" className="mt-2.5 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
                  {cameraError}
                </p>
              )}

              <div className="mt-3">
                {cameraMode === "captured" && selfieDataUrl ? (
                  <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-950">
                    <Image
                      src={selfieDataUrl}
                      alt="Captured student selfie preview"
                      width={640}
                      height={480}
                      unoptimized
                      className="aspect-[4/3] w-full object-cover"
                    />
                  </div>
                ) : cameraMode === "unavailable" ? (
                  <div className="space-y-3 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4 text-center">
                    <p className="text-xs text-slate-600">
                      Capture a selfie using your phone camera:
                    </p>
                    <label className="inline-flex min-h-[44px] cursor-pointer touch-manipulation items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-teal-800">
                      <Upload className="h-4 w-4" aria-hidden="true" />
                      Take Selfie Photo
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/*"
                        capture="user"
                        onChange={handleFallbackFileChange}
                        className="sr-only"
                      />
                    </label>
                    <div>
                      <button
                        type="button"
                        onClick={() => void startCamera()}
                        className="inline-flex min-h-[44px] touch-manipulation items-center justify-center px-2 text-xs font-medium text-teal-700 hover:underline"
                      >
                        Retry live camera stream
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    <div className="relative overflow-hidden rounded-xl border border-slate-200 bg-slate-900">
                      <video
                        ref={videoRef}
                        autoPlay
                        playsInline
                        muted
                        onLoadedMetadata={() => setVideoReady(true)}
                        onCanPlay={() => setVideoReady(true)}
                        className="aspect-[4/3] w-full -scale-x-100 object-cover"
                      />
                      {cameraMode === "starting" && (
                        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-slate-900/80 text-xs text-white">
                          <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                          <span>Starting front camera…</span>
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={captureSelfie}
                      disabled={cameraMode !== "live" || !videoReady}
                      className="flex min-h-[44px] w-full touch-manipulation items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:opacity-50"
                    >
                      <Camera className="h-4 w-4" aria-hidden="true" />
                      Capture Selfie
                    </button>
                  </div>
                )}
              </div>
            </section>

            {/* Step 3: Student Details Form */}
            <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3.5">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900">
                  3. Student Details
                </h2>
                {profileRestored && (
                  <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                    Restored from device
                  </span>
                )}
              </div>

              <div>
                <label
                  htmlFor="roll_no"
                  className="block text-sm font-medium text-slate-700"
                >
                  Roll Number
                </label>
                <input
                  id="roll_no"
                  name="roll_no"
                  type="text"
                  required
                  autoComplete="off"
                  autoCapitalize="characters"
                  enterKeyHint="next"
                  value={rollNo}
                  onChange={(e) => setRollNo(e.target.value)}
                  placeholder="CS2401"
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-base text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20 sm:text-sm"
                />
              </div>

              <div>
                <label
                  htmlFor="college_email"
                  className="block text-sm font-medium text-slate-700"
                >
                  College Email
                </label>
                <input
                  id="college_email"
                  name="college_email"
                  type="email"
                  inputMode="email"
                  required
                  autoComplete="email"
                  autoCapitalize="none"
                  enterKeyHint="next"
                  value={collegeEmail}
                  onChange={(e) => setCollegeEmail(e.target.value)}
                  placeholder="student@veltech.edu.in"
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-base text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20 sm:text-sm"
                />
              </div>

              <div>
                <label
                  htmlFor="phone"
                  className="block text-sm font-medium text-slate-700"
                >
                  Phone Number
                </label>
                <input
                  id="phone"
                  name="phone"
                  type="tel"
                  inputMode="tel"
                  required
                  autoComplete="tel"
                  enterKeyHint="done"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+91 98765 43210"
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-base text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20 sm:text-sm"
                />
              </div>
            </section>

            {submitError && (
              <div
                role="alert"
                className={`rounded-2xl border p-4 text-sm ${
                  submitError.status === 409
                    ? "border-amber-200 bg-amber-50 text-amber-900"
                    : "border-red-200 bg-red-50 text-red-800"
                }`}
              >
                <div className="flex items-start gap-2.5">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <div className="space-y-1.5">
                    <p className="font-semibold">
                      {submitError.status === 409
                        ? "Already Checked In"
                        : submitError.status === 401
                          ? "QR Code Expired"
                          : "Check-In Blocked"}
                    </p>
                    <p className="text-xs leading-relaxed">{submitError.message}</p>
                    {submitError.status === 401 && (
                      <p className="text-xs font-medium">
                        Your details are saved — point your phone at the projector to scan the latest QR.
                      </p>
                    )}
                    {submitError.status === 403 && submitError.distanceM !== undefined && (
                      <button
                        type="button"
                        onClick={requestLocation}
                        className="mt-1 inline-flex min-h-[44px] touch-manipulation items-center gap-1 rounded-lg border border-red-300 bg-white px-3 py-1 text-xs font-medium text-red-800 hover:bg-red-50"
                      >
                        <RefreshCw className="h-3 w-3" aria-hidden="true" />
                        Refresh GPS
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="flex min-h-[48px] w-full touch-manipulation items-center justify-center gap-2 rounded-xl bg-teal-700 px-5 py-3 text-base font-semibold text-white shadow-sm transition hover:bg-teal-800 disabled:opacity-60"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  Verifying Check-In…
                </>
              ) : (
                "Mark Attendance Present"
              )}
            </button>

            <p className="text-center text-xs text-slate-500">
              <Link href="/privacy" className="font-medium text-teal-700 hover:underline">
                Privacy Policy
              </Link>
            </p>
          </form>
        )}
      </div>
    </main>
  );
}