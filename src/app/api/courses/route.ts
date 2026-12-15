import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createCourseSchema } from "@/lib/validation/course";

export async function GET() {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { data, error } = await supabase
      .from("courses")
      .select("*, course_students(count)")
      .order("created_at", { ascending: false });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ courses: data ?? [] });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to fetch courses" },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const parsed = createCourseSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const { students, ...courseInput } = parsed.data;

    const { data: course, error: courseErr } = await supabase
      .from("courses")
      .insert({
        ...courseInput,
        teacher_id: user.id,
      })
      .select()
      .single();

    if (courseErr || !course) {
      return NextResponse.json(
        { error: courseErr?.message ?? "Failed to create classroom" },
        { status: 500 }
      );
    }

    if (students.length > 0) {
      const rows = students.map((s) => ({
        course_id: course.id,
        roll_no: s.roll_no,
        college_email: s.college_email ?? null,
        full_name: s.full_name ?? null,
        phone: s.phone ?? null,
        extra: s.extra ?? {},
      }));

      const { error: rosterErr } = await supabase
        .from("course_students")
        .upsert(rows, { onConflict: "course_id,roll_no" });

      if (rosterErr) {
        return NextResponse.json(
          { error: `Classroom created, but roster import failed: ${rosterErr.message}` },
          { status: 500 }
        );
      }
    }

    return NextResponse.json({ course, studentCount: students.length }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create classroom" },
      { status: 500 }
    );
  }
}
