import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { updateCourseGeofenceSchema } from "@/lib/validation/course";

const uuidSchema = z.string().uuid();

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    if (!uuidSchema.safeParse(id).success) {
      return NextResponse.json({ error: "Invalid course ID" }, { status: 400 });
    }

    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { data: profile } = await supabase
      .from("profiles")
      .select("role")
      .eq("id", user.id)
      .maybeSingle();

    const role = profile?.role;
    if (role !== "teacher" && role !== "admin") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const body = await request.json().catch(() => null);
    const parsed = updateCourseGeofenceSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid geofence coordinates" },
        { status: 400 }
      );
    }

    const { data: existing, error: fetchErr } = await supabase
      .from("courses")
      .select("id, teacher_id")
      .eq("id", id)
      .maybeSingle();

    if (fetchErr) {
      return NextResponse.json({ error: fetchErr.message }, { status: 500 });
    }

    if (!existing) {
      return NextResponse.json({ error: "Classroom not found" }, { status: 404 });
    }

    if (role !== "admin" && existing.teacher_id !== user.id) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { default_lat, default_lng, default_radius_m } = parsed.data;

    const { data: updated, error: updateErr } = await supabase
      .from("courses")
      .update({
        default_lat,
        default_lng,
        default_radius_m,
      })
      .eq("id", id)
      .select("id, code, name, default_lat, default_lng, default_radius_m, strict_roster")
      .single();

    if (updateErr || !updated) {
      return NextResponse.json(
        { error: updateErr?.message ?? "Failed to update classroom geofence" },
        { status: 500 }
      );
    }

    // Keep any currently active sessions for this classroom in sync with the updated geofence.
    await supabase
      .from("sessions")
      .update({
        lat: default_lat,
        lng: default_lng,
        radius_m: default_radius_m,
      })
      .eq("course_id", id)
      .eq("status", "active");

    return NextResponse.json({ course: updated });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update classroom" },
      { status: 500 }
    );
  }
}
