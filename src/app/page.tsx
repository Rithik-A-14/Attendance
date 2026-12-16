import Link from "next/link";
import { ArrowRight, QrCode, ShieldCheck, FileSpreadsheet } from "lucide-react";

export default function HomePage() {
  return (
    <main className="min-h-screen flex flex-col justify-between bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-2 font-semibold tracking-tight text-slate-900">
            <QrCode className="h-5 w-5 text-teal-700" aria-hidden="true" />
            <span>Attendance</span>
          </div>
          <Link
            href="/login"
            className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-sm font-medium text-white transition hover:bg-teal-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
          >
            Teacher Login
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      </header>

      <section className="mx-auto max-w-5xl px-6 py-16">
        <div className="max-w-2xl">
          <p className="text-xs font-semibold uppercase tracking-widest text-teal-700">
            Classroom Verification
          </p>
          <h1 className="mt-3 text-4xl font-bold tracking-tight text-slate-900 sm:text-5xl">
            Proxy-resistant attendance in seconds.
          </h1>
          <p className="mt-4 text-lg text-slate-600">
            Teachers upload any student Excel sheet, project a rotating QR code, and verify
            check-ins with GPS geofencing and live student selfies.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link
              href="/login"
              className="inline-flex items-center gap-2 rounded-lg bg-teal-700 px-5 py-3 text-sm font-semibold text-white transition hover:bg-teal-800"
            >
              Open Teacher Dashboard
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </div>

        <div className="mt-14 grid gap-6 sm:grid-cols-3">
          <div className="rounded-xl border border-slate-200 bg-white p-6">
            <FileSpreadsheet className="h-6 w-6 text-teal-700" aria-hidden="true" />
            <h2 className="mt-3 font-semibold text-slate-900">Any Excel Structure</h2>
            <p className="mt-1.5 text-sm text-slate-600">
              Upload .xlsx, .xls, or .csv in any column format with automatic header detection and mapping.
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-6">
            <QrCode className="h-6 w-6 text-teal-700" aria-hidden="true" />
            <h2 className="mt-3 font-semibold text-slate-900">Rotating QR + GPS</h2>
            <p className="mt-1.5 text-sm text-slate-600">
              Signed tokens rotate every few seconds and verify classroom proximity on the server.
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-6">
            <ShieldCheck className="h-6 w-6 text-teal-700" aria-hidden="true" />
            <h2 className="mt-3 font-semibold text-slate-900">Frictionless Student Check-In</h2>
            <p className="mt-1.5 text-sm text-slate-600">
              Students scan with any phone browser, submit roll number, email, phone, and a live selfie.
            </p>
          </div>
        </div>
      </section>

      <footer className="border-t border-slate-200 bg-white py-5 text-center text-xs text-slate-500">
        <span>Attendance — Single-Institution Web Platform</span>
        <span className="mx-2" aria-hidden="true">
          ·
        </span>
        <Link href="/privacy" className="font-medium text-teal-700 hover:underline">
          Privacy Policy
        </Link>
      </footer>
    </main>
  );
}
