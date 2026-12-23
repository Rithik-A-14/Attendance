"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Alert, Button, Card, Input, Label, TextField } from "@heroui/react";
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
    <main className="flex min-h-screen items-center justify-center bg-[#0B1112] px-4 py-12 text-[#F1F5F4]">
      <Card className="w-full max-w-md border border-white/12 bg-[#111B1C] p-6 sm:p-8">
        <Card.Header className="flex flex-col items-start gap-2 p-0">
          <Link href="/" className="inline-flex items-center gap-2 font-bold tracking-tight text-[#F1F5F4]">
            <QrCode className="h-5 w-5 text-[#2DD4BF]" aria-hidden="true" />
            <span>Attendance</span>
          </Link>
          <Card.Title className="mt-3 text-2xl font-bold tracking-tight text-[#F1F5F4]">
            Teacher &amp; Admin Sign In
          </Card.Title>
          <Card.Description className="text-sm text-[#9FB0AE]">
            Manage classrooms, upload student rosters, and run live QR sessions.
          </Card.Description>
        </Card.Header>

        <Card.Content className="mt-6 space-y-5 p-0">
          {error && (
            <Alert status="danger">
              <Alert.Indicator />
              <Alert.Content>
                <Alert.Description>{error}</Alert.Description>
              </Alert.Content>
            </Alert>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <TextField name="email" type="email" isRequired value={email} onChange={setEmail}>
              <Label className="text-sm font-medium text-[#CBD5D4]">Institutional Email</Label>
              <Input
                autoComplete="email"
                placeholder="teacher@veltech.edu.in"
                className="w-full border border-white/15 bg-[#0B1112] text-[#F1F5F4]"
              />
            </TextField>

            <TextField name="password" type="password" isRequired value={password} onChange={setPassword}>
              <Label className="text-sm font-medium text-[#CBD5D4]">Password</Label>
              <Input
                minLength={10}
                autoComplete="current-password"
                className="w-full border border-white/15 bg-[#0B1112] text-[#F1F5F4]"
              />
            </TextField>

            <Button
              type="submit"
              variant="primary"
              fullWidth
              isDisabled={loading}
              className="min-h-[44px] font-bold"
            >
              {loading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              <span className="tabular-nums">
                {loading ? `Signing in… ${(elapsedMs / 1000).toFixed(1)}s` : "Sign In"}
              </span>
            </Button>
          </form>

          <div className="rounded-xl border border-white/10 bg-[#0B1112] p-3.5 text-center">
            <p className="text-xs text-[#9FB0AE]">
              Explore all features with the pre-seeded admin account.
            </p>
            <Button
              type="button"
              variant="secondary"
              fullWidth
              isDisabled={loading}
              onPress={() => {
                setEmail("demo@veltech.edu.in");
                setPassword("VelTechDemo@2026");
                setError(null);
              }}
              className="mt-2 min-h-[44px] font-semibold"
            >
              Fill Demo Account
            </Button>
          </div>
        </Card.Content>

        <Card.Footer className="mt-5 flex flex-col items-center gap-2 p-0 text-xs text-[#7D918F]">
          <p>Public account registration is currently disabled.</p>
          <Link href="/privacy" className="font-medium text-[#2DD4BF] hover:underline">
            Privacy Policy
          </Link>
        </Card.Footer>
      </Card>
    </main>
  );
}
