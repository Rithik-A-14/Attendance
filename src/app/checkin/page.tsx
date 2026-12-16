import type { Metadata } from "next";
import { Suspense } from "react";
import { QrCode } from "lucide-react";
import { CheckinClient } from "@/components/checkin-client";

export const metadata: Metadata = {
  title: "Student Check-In — Attendance",
  description: "Verify classroom attendance via rotating QR, GPS geofence, and live selfie.",
};

function CheckinLoadingFallback() {
  return (
    <main className="skeleton-delayed min-h-dvh bg-slate-50 px-4 py-5 text-slate-900">
      <div className="mx-auto w-full max-w-md space-y-4">
        <div className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-xs">
          <div className="flex items-center gap-2 font-semibold text-slate-900">
            <QrCode className="h-5 w-5 text-teal-700" aria-hidden="true" />
            <span>Attendance Check-In</span>
          </div>
          <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">
            Loading…
          </span>
        </div>
        <div className="h-44 animate-pulse rounded-2xl border border-slate-200 bg-white" />
        <div className="h-64 animate-pulse rounded-2xl border border-slate-200 bg-white" />
      </div>
    </main>
  );
}

export default function CheckinPage() {
  return (
    <Suspense fallback={<CheckinLoadingFallback />}>
      <CheckinClient />
    </Suspense>
  );
}
