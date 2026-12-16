import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isAllowedVeltechEmail } from "@/lib/validation/email";

function resolveBaseOrigin(request: Request): string {
  const configured =
    process.env.APP_URL?.trim() || process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (configured) {
    try {
      const parsed = new URL(configured);
      if (parsed.protocol === "http:" || parsed.protocol === "https:") {
        return parsed.origin;
      }
    } catch {
      // Fall back to request URL origin when configured URL is invalid.
    }
  }

  return new URL(request.url).origin;
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const origin = resolveBaseOrigin(request);
  const code = searchParams.get("code");

  if (code) {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      const userEmail = data.user?.email ?? "";
      if (!isAllowedVeltechEmail(userEmail)) {
        await supabase.auth.signOut();
        return NextResponse.redirect(`${origin}/login?error=veltech_email_required`);
      }
      return NextResponse.redirect(`${origin}/dashboard`);
    }
  }

  return NextResponse.redirect(`${origin}/login?error=auth_callback_failed`);
}
