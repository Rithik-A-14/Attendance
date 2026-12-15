import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { DashboardClient, type CourseSummary } from "@/components/dashboard-client";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const { data: courses } = await supabase
    .from("courses")
    .select("*, course_students(count)")
    .order("created_at", { ascending: false });

  return (
    <DashboardClient
      userEmail={user.email ?? ""}
      initialCourses={(courses as CourseSummary[]) ?? []}
    />
  );
}
