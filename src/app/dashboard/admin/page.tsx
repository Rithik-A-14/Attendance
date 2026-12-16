import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft, ShieldAlert } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { AdminDashboardClient } from "@/components/admin-dashboard-client";

export const dynamic = "force-dynamic";

export default async function AdminDashboardPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();

  if (profile?.role !== "admin") {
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
            className="mt-5 inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white transition hover:bg-teal-800"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Return to Dashboard
          </Link>
        </div>
      </main>
    );
  }

  return <AdminDashboardClient />;
}
