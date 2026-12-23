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
  const [elapsedMs, setElapsedMs] = useState(0);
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

  useEffect(() => {
    if (!loading) {
      setElapsedMs(0);
      return;
    }
    const start = performance.now();
    const id = window.setInterval(() => {
      setElapsedMs(Math.round(performance.now() - start));
    }, 100);
    return () => window.clearInterval(id);
  }, [loading]);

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
    <main className="min-h-screen flex items-center justify-center bg-[#0B1112] px-4 py-12 text-[#F1F5F4]">
      <div className="w-full max-w-md rounded-2xl border border-white/12 bg-[#111B1C] p-8 shadow-2xl">
        <Link href="/" className="inline-flex items-center gap-2 font-bold tracking-tight text-[#F1F5F4]">
          <QrCode className="h-5 w-5 text-[#2DD4BF]" aria-hidden="true" />
          <span>Attendance</span>
        </Link>

        <h1 className="mt-6 text-2xl font-bold tracking-tight text-[#F1F5F4]">
          Teacher &amp; Admin Sign In
        </h1>
        <p className="mt-1 text-sm text-[#9FB0AE]">
          Manage classrooms, upload student rosters, and run live QR sessions.
        </p>

        {error && (
          <div role="alert" className="mt-4 rounded-lg border border-red-400/40 bg-red-950/40 px-3.5 py-2.5 text-sm text-red-200">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label htmlFor="email" className="block text-sm font-medium text-[#CBD5D4]">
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
              className="mt-1 w-full rounded-lg border border-white/15 bg-[#0B1112] px-3 py-2 text-sm text-[#F1F5F4] placeholder:text-[#6B7E7C] focus:border-[#2DD4BF] focus:outline-none focus:ring-2 focus:ring-[#2DD4BF]/25"
            />
          </div>

          <div>
            <label htmlFor="password" className="block text-sm font-medium text-[#CBD5D4]">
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
              className="mt-1 w-full rounded-lg border border-white/15 bg-[#0B1112] px-3 py-2 text-sm text-[#F1F5F4] placeholder:text-[#6B7E7C] focus:border-[#2DD4BF] focus:outline-none focus:ring-2 focus:ring-[#2DD4BF]/25"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-[#2DD4BF] px-4 py-2.5 text-sm font-bold text-[#091414] transition hover:bg-[#5EEAD4] disabled:opacity-50"
          >
            {loading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
            <span className="tabular-nums">
              {loading ? `Signing in… ${(elapsedMs / 1000).toFixed(1)}s` : "Sign In"}
            </span>
          </button>
        </form>

        <div className="mt-5 rounded-xl border border-white/10 bg-[#0B1112] p-3.5 text-center">
          <p className="text-xs text-[#9FB0AE]">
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
            className="mt-2 inline-flex min-h-[44px] w-full items-center justify-center rounded-lg border border-white/15 bg-[#111B1C] px-3 py-1.5 text-xs font-semibold text-[#F1F5F4] transition hover:border-white/35 disabled:opacity-50"
          >
            Fill Demo Account
          </button>
        </div>

        <p className="mt-5 text-center text-xs text-[#7D918F]">
          Public account registration is currently disabled.
        </p>

        <p className="mt-4 text-center text-xs text-[#7D918F]">
          <Link href="/privacy" className="font-medium text-[#2DD4BF] hover:underline">
            Privacy Policy
          </Link>
        </p>
      </div>
    </main>
  );
}
