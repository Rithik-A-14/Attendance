"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { QrCode, Loader2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { isAllowedVeltechEmail } from "@/lib/validation/email";

const VELTECH_ONLY_ERROR = "Only @veltech.edu.in email addresses are allowed.";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const errParam = params.get("error");
    if (errParam === "veltech_email_required") {
      setError(VELTECH_ONLY_ERROR);
    } else if (errParam === "auth_callback_failed") {
      setError("Authentication failed. Please sign in with your @veltech.edu.in email.");
    }
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const normalizedEmail = email.trim().toLowerCase();
    if (!isAllowedVeltechEmail(normalizedEmail)) {
      setError(VELTECH_ONLY_ERROR);
      return;
    }

    setLoading(true);

    try {
      const supabase = createClient();
      const { error: err } = await supabase.auth.signInWithPassword({
        email: normalizedEmail,
        password,
      });
      if (err) {
        setError("Invalid email or password.");
        return;
      }
      router.push("/dashboard");
      router.refresh();
    } catch {
      setError("Invalid email or password.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="min-h-screen flex items-center justify-center bg-slate-50 px-4 py-12">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        <Link href="/" className="inline-flex items-center gap-2 font-semibold text-slate-900">
          <QrCode className="h-5 w-5 text-teal-700" aria-hidden="true" />
          <span>Attendance</span>
        </Link>

        <h1 className="mt-6 text-2xl font-bold tracking-tight text-slate-900">
          Teacher &amp; Admin Sign In
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Manage classrooms, upload student rosters, and run live QR sessions.
        </p>

        {error && (
          <div role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label htmlFor="email" className="block text-sm font-medium text-slate-700">
              Institutional Email
            </label>
            <input
              id="email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="teacher@veltech.edu.in"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
            />
          </div>

          <div>
            <label htmlFor="password" className="block text-sm font-medium text-slate-700">
              Password
            </label>
            <input
              id="password"
              type="password"
              required
              minLength={10}
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-teal-800 disabled:opacity-50"
          >
            {loading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
            Sign In
          </button>
        </form>

        <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-center">
          <p className="text-xs text-slate-600">
            Explore all features with the pre-seeded admin account.
          </p>
          <button
            type="button"
            disabled={loading}
            onClick={() => {
              setEmail("demo@veltech.edu.in");
              setPassword("VelTechDemo@2026");
              setError(null);
            }}
            className="mt-2 inline-flex min-h-[40px] w-full items-center justify-center rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 transition hover:bg-slate-100 disabled:opacity-50"
          >
            Fill Demo Account
          </button>
        </div>

        <p className="mt-5 text-center text-xs text-slate-500">
          Public account registration is currently disabled.
        </p>

        <p className="mt-4 text-center text-xs text-slate-500">
          <Link href="/privacy" className="font-medium text-teal-700 hover:underline">
            Privacy Policy
          </Link>
        </p>
      </div>
    </main>
  );
}