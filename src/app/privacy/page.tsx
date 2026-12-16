import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, QrCode, ShieldCheck } from "lucide-react";

export const metadata: Metadata = {
  title: "Privacy Policy — Attendance",
  description:
    "How Attendance collects, uses, stores, and retains classroom check-in and teacher account data.",
};

export default function PrivacyPage() {
  return (
    <main className="min-h-screen flex flex-col justify-between bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-6 py-4">
          <Link
            href="/"
            className="flex items-center gap-2 font-semibold tracking-tight text-slate-900"
          >
            <QrCode className="h-5 w-5 text-teal-700" aria-hidden="true" />
            <span>Attendance</span>
          </Link>
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-teal-700 hover:underline"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Back to Home
          </Link>
        </div>
      </header>

      <article className="mx-auto w-full max-w-4xl px-6 py-12 space-y-8">
        <div>
          <div className="inline-flex items-center gap-2 rounded-full bg-teal-50 px-3 py-1 text-xs font-semibold text-teal-800">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            Single-Institution Platform Notice
          </div>
          <h1 className="mt-3 text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
            Privacy Policy
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            This notice explains what personal data the Attendance platform collects, why it is
            processed, which third-party services host it, and how long it is retained.
          </p>
        </div>

        <section className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
          <h2 className="text-xl font-semibold text-slate-900">
            1. Data Collected by Database Table
          </h2>
          <p className="text-sm text-slate-600">
            We collect only the information required to authenticate teachers, manage course
            rosters, and verify in-person student check-ins:
          </p>
          <dl className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-slate-50/70 text-sm">
            <div className="px-4 py-3 sm:grid sm:grid-cols-3 sm:gap-4">
              <dt className="font-mono text-xs font-semibold text-slate-800 sm:pt-0.5">
                profiles
              </dt>
              <dd className="mt-1 text-slate-700 sm:col-span-2 sm:mt-0">
                Teacher and administrator account fields: <code className="text-xs">email</code>,{" "}
                <code className="text-xs">full_name</code>, and{" "}
                <code className="text-xs">role</code>.
              </dd>
            </div>
            <div className="px-4 py-3 sm:grid sm:grid-cols-3 sm:gap-4">
              <dt className="font-mono text-xs font-semibold text-slate-800 sm:pt-0.5">
                course_students
              </dt>
              <dd className="mt-1 text-slate-700 sm:col-span-2 sm:mt-0">
                Course roster entries uploaded by teachers: <code className="text-xs">roll_no</code>,{" "}
                <code className="text-xs">college_email</code>,{" "}
                <code className="text-xs">full_name</code>, <code className="text-xs">phone</code>,
                and any custom roster columns included in the uploaded spreadsheet.
              </dd>
            </div>
            <div className="px-4 py-3 sm:grid sm:grid-cols-3 sm:gap-4">
              <dt className="font-mono text-xs font-semibold text-slate-800 sm:pt-0.5">
                sessions
              </dt>
              <dd className="mt-1 text-slate-700 sm:col-span-2 sm:mt-0">
                Classroom session configuration: classroom <code className="text-xs">lat</code>,{" "}
                <code className="text-xs">lng</code>, geofence <code className="text-xs">radius</code>
                , and session <code className="text-xs">timestamps</code>.
              </dd>
            </div>
            <div className="px-4 py-3 sm:grid sm:grid-cols-3 sm:gap-4">
              <dt className="font-mono text-xs font-semibold text-slate-800 sm:pt-0.5">
                attendance_records
              </dt>
              <dd className="mt-1 text-slate-700 sm:col-span-2 sm:mt-0">
                Student check-in submissions: <code className="text-xs">roll_no</code>,{" "}
                <code className="text-xs">college_email</code>,{" "}
                <code className="text-xs">phone</code>, live selfie photo stored in the private{" "}
                <code className="text-xs">selfies</code> bucket, GPS{" "}
                <code className="text-xs">lat</code>/<code className="text-xs">lng</code>/
                <code className="text-xs">distance_m</code>, an HTTP-only HMAC-hashed{" "}
                <code className="text-xs">att_device_id</code> cookie, and check-in{" "}
                <code className="text-xs">timestamp</code>.
              </dd>
            </div>
          </dl>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-6 space-y-3">
          <h2 className="text-xl font-semibold text-slate-900">2. Purpose of Processing</h2>
          <ul className="list-disc pl-5 space-y-1.5 text-sm text-slate-700">
            <li>
              <strong>Teacher authentication:</strong> Signing in authorized teachers and
              administrators to manage courses, rosters, and live QR sessions.
            </li>
            <li>
              <strong>Geofenced attendance verification:</strong> Confirming that a student
              check-in originates within the configured classroom radius.
            </li>
            <li>
              <strong>Proxy and duplicate prevention:</strong> Using rotating signed QR tokens,
              live selfies, and the HMAC-hashed <code className="text-xs">att_device_id</code>{" "}
              cookie to prevent duplicate or remote proxy check-ins.
            </li>
            <li>
              <strong>CSV export:</strong> Allowing course teachers to export verified attendance
              records for institutional record-keeping.
            </li>
          </ul>
          <p className="rounded-xl border border-teal-200 bg-teal-50/70 px-4 py-3 text-sm font-medium text-teal-900">
            We do not sell personal data, we do not use advertising trackers, and we do not use
            student or teacher data (including selfies) for AI model processing or training.
          </p>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-6 space-y-3">
          <h2 className="text-xl font-semibold text-slate-900">3. Third-Party Processors</h2>
          <p className="text-sm text-slate-600">
            The platform relies on the following infrastructure and authentication providers:
          </p>
          <ul className="list-disc pl-5 space-y-1.5 text-sm text-slate-700">
            <li>
              <strong>Supabase (<code className="text-xs">eu-west-1</code>):</strong> Provides
              Authentication, PostgreSQL database storage, and private object Storage for student
              selfies.
            </li>
            <li>
              <strong>Google OAuth:</strong> Optional sign-in provider for teachers who choose
              &ldquo;Continue with Google&rdquo;.
            </li>
            <li>
              <strong>Web hosting provider:</strong> Serves the web application and processes
              encrypted HTTPS requests.
            </li>
          </ul>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-6 space-y-3">
          <h2 className="text-xl font-semibold text-slate-900">4. Retention &amp; Deletion</h2>
          <p className="text-sm text-slate-700">
            Student selfies uploaded to the private <code className="text-xs">selfies</code>{" "}
            storage bucket follow a <strong>30-day automated retention schedule</strong> and are
            automatically deleted after 30 days, or earlier if manually purged by an administrator.
          </p>
          <p className="text-sm text-slate-600">
            Course rosters and attendance records are retained for institutional course
            administration and may be deleted by authorized teachers or administrators.
          </p>
        </section>
      </article>

      <footer className="border-t border-slate-200 bg-white py-5 text-center text-xs text-slate-500">
        <span>Attendance — Single-Institution Web Platform</span>
        <span className="mx-2" aria-hidden="true">
          ·
        </span>
        <Link href="/" className="font-medium text-teal-700 hover:underline">
          Home
        </Link>
        <span className="mx-2" aria-hidden="true">
          ·
        </span>
        <Link href="/login" className="font-medium text-teal-700 hover:underline">
          Teacher Login
        </Link>
      </footer>
    </main>
  );
}
