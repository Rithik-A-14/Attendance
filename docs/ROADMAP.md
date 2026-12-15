# Vertical-Slice Roadmap — Attendance

Each slice delivers end-to-end working functionality (DB + API + UI + Tests + Visual Verification) and stops for user approval before the next slice.

## Slice 1: Foundation, Auth, Classroom Creation & Flexible Excel Roster
- Next.js (App Router, TypeScript, Tailwind) scaffold + Supabase client/server setup + schema migrations & RLS (`profiles`, `courses`, `course_students`, `sessions`, `attendance_records`).
- Teacher/Admin login & signup (email/password + Google OAuth), protected `/dashboard` route.
- Create/list/edit Classrooms/Courses (name, code, default classroom geofence lat/lng + radius) with **flexible Excel/CSV student sheet upload** (`.xlsx`/`.xls`/`.csv` in any structure: auto-detect header row + column mapping preview -> save to `course_students`).
- **Verify**: Unit tests (auth guard, Excel header/column auto-mapper, validation), `npm run build` + `lint`, browser screenshot of login, classroom creation + Excel mapping UI.

## Slice 2: Live Session & Rotating QR Projector
- Teacher starts/ends a class session from a course.
- `/api/sessions/[id]/qr-token` issues HMAC-SHA256 signed rotating QR tokens (8s rotation, 15s validity).
- Full-screen Projector View (`/dashboard/sessions/[id]/projector`) rendering live rotating QR + session timer + live check-in count.
- **Verify**: Unit tests for HMAC token signing/expiry, `build` + `lint`, browser screenshot of projector QR view.

## Slice 3: Frictionless Student QR Check-In (Details + Live Selfie + GPS)
- Public `/checkin?t=<token>` mobile-first responsive page.
- Live camera selfie capture (MediaStream / `capture="user"`), GPS geolocation capture, and student form (College Email, Roll No, Phone, saved in `localStorage` for convenience).
- `/api/checkin` validates HMAC token, Haversine geofence, HTTP-only device lock, uploads selfie to private Supabase Storage, and inserts `attendance_records`.
- **Verify**: Unit/integration tests (valid check-in, expired QR, out-of-geofence, duplicate roll/device rejection), `build` + `lint`, mobile-viewport browser screenshot.

## Slice 4: Live Attendance Feed, Selfie Audit & Manual Override
- Session detail view (`/dashboard/sessions/[id]`) with Supabase Realtime live updates.
- Teacher views check-ins with signed-URL selfie thumbnails, GPS distance badge, and status.
- Manual override (`Present` / `Excused` / `Rejected`) and add-student-manually modal.
- **Verify**: Tests for override/RLS, `build` + `lint`, browser screenshot of live session roster & selfie modal.

## Slice 5: CSV Export & Admin / Retention Controls
- Export session or course attendance report as CSV (`/api/sessions/[id]/export`).
- Admin view: manage teachers, institution overview, and selfie retention/purge action.
- **Verify**: CSV export tests, `security-review` pass, `build` + `lint`, browser screenshot of admin & export flow.
