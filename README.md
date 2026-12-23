# Attendance

Classroom attendance web app for **Vel Tech (`@veltech.edu.in`)**: teachers upload any student Excel/CSV roster, project a session QR code, and verify check-ins with server-side GPS geofencing, a live front-camera selfie, and an HTTP-only device lock.

- **Production:** https://attendance-dev-core18.vercel.app
- **Status:** Active production deployment (Next.js 15 App Router on Vercel + Supabase)
- **Scope:** Single-institution (`@veltech.edu.in` enforced in UI, Zod validation, and PostgreSQL trigger)

---

## Why This Exists

Paper sign-in sheets and plain Google Forms allow students to share links with absent classmates. This app requires a student to be physically inside the classroom geofence (`300m` default radius), submit a live front-camera selfie, and check in once per device per session while the teacher's projector session is active.

### What It Does Not Do

- **No native mobile app** — students check in from any mobile browser (`/checkin`).
- **No automated face recognition** — selfies are stored in a private Supabase Storage bucket and audited visually by the teacher on the live roster.
- **No OS-level mock-GPS detection** — browsers rely on device location services; selfie review and in-room headcount remain the backstop against spoofed coordinates.

---

## Architecture & Check-In Flow

![Attendance system architecture showing Teacher Dashboard, Projector View, and Student Check-In connecting through Next.js 15 Middleware and APIs to Supabase Auth, PostgreSQL with RLS, Realtime, Private Selfies Storage, and Vercel Cron](docs/diagrams/architecture.svg)

### Student Check-In Sequence

![Sequence diagram of student QR scan, GPS and front selfie capture, POST /api/checkin validation, private bucket upload, PostgreSQL insert with device_hash, and Supabase Realtime update to the projector](docs/diagrams/checkin-sequence.svg)

---

## Features

- **Any-Format Roster Import (`xlsx`, `xls`, `csv`):** Parses spreadsheets in arbitrary column layouts with automatic header detection, interactive column mapping, and preservation of extra columns in `course_students.extra`.
- **Static Session QR:** Projector view (`/dashboard/sessions/[id]/projector`) fetches a signed HMAC-SHA256 QR token valid while the session is `active` and invalidates immediately when the teacher ends the session.
- **Server-Side Geofence & Editable Coordinates:** Haversine distance check against the session center (`300m` default radius, `10m–5000m` configurable) with an inline **Edit Geofence** panel on classroom cards that syncs active sessions.
- **Live Selfie & Private Storage:** Compresses front-camera captures client-side (`960px` max, `2MB` hard server limit) and uploads them to a private `selfies` bucket viewed via short-lived signed URLs.
- **One-Device-Per-Session Lock:** Issues an `HttpOnly`, `SameSite=Lax` `att_device_id` cookie and stores its HMAC-SHA256 `device_hash` in `attendance_records`.
- **Live Roster, Overrides & CSV Export:** Real-time attendance counts via Supabase Realtime, optimistic Present / Excused / Rejected overrides, manual walk-in entry, and downloadable session CSVs.
- **Automated Selfie Retention:** Daily Vercel Cron (`0 3 * * *`) calls `/api/cron/retention` to delete selfies older than `SELFIE_RETENTION_DAYS` (`30` by default).

---

## Data Model

```mermaid
erDiagram
  AUTH_USERS ||--|| PROFILES : "1:1 id"
  PROFILES ||--o{ COURSES : "teacher_id owns"
  COURSES ||--o{ COURSE_STUDENTS : "course_id roster"
  COURSES ||--o{ SESSIONS : "course_id"
  PROFILES ||--o{ SESSIONS : "teacher_id"
  SESSIONS ||--o{ ATTENDANCE_RECORDS : "session_id"

  PROFILES {
    uuid id PK
    text role "teacher | admin"
    text full_name
  }
  COURSES {
    uuid id PK
    text code
    text name
    double default_lat
    double default_lng
    int default_radius_m "default 300"
    boolean strict_roster
  }
  SESSIONS {
    uuid id PK
    text status "active | closed"
    double lat
    double lng
    int radius_m "default 300"
    int qr_interval_sec "default 120"
  }
  ATTENDANCE_RECORDS {
    uuid id PK
    text roll_no
    text college_email
    text device_hash
    double distance_m
    text selfie_path
    text status "present | excused | rejected"
    text source "qr | manual"
  }
```

---

## Quick Start

### Prerequisites

- **Node.js** 20+ and **npm**
- A **Supabase** project (PostgreSQL, Auth, Realtime, Storage)
- A **Vercel** project (optional, for production hosting and daily retention cron)

### 1. Install & Configure Environment

```bash
git clone https://github.com/Rithik-A-14/Attendance.git
cd Attendance
npm install
cp .env.example .env.local
```

Fill in `.env.local` (all server secrets stay out of git):

| Variable | Required | Purpose |
| :--- | :--- | :--- |
| `NEXT_PUBLIC_APP_URL` | Yes | Canonical app origin (e.g. `http://localhost:3000` or your Vercel URL) |
| `NEXT_PUBLIC_SUPABASE_URL` | Yes | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Yes | Supabase anonymous key for SSR/browser RLS clients |
| `SUPABASE_SERVICE_ROLE_KEY` | Yes | Server-only key for `/api/checkin`, signed selfie URLs, and retention |
| `QR_SIGNING_SECRET` | Yes | Random secret (`>= 32` characters) for HMAC-SHA256 QR tokens and `device_hash` |
| `CRON_SECRET` | Prod | Bearer token protecting `/api/cron/retention` |
| `SELFIE_RETENTION_DAYS` | No | Days before selfies are purged (defaults to `30`) |

### 2. Apply Database Migrations

Run the SQL migrations in [`supabase/migrations/`](supabase/migrations) in order (`0001` through `0007`) against your Supabase database:

1. `0001_initial_schema.sql` — Core tables, unique indexes, and initial RLS policies
2. `0002_fix_rls_recursion.sql` — Fixes recursive profile RLS policy evaluation
3. `0003_realtime_and_storage.sql` — Enables Realtime publication and creates the `selfies` bucket
4. `0004_tighten_rls_and_storage.sql` — Tightens storage and table RLS access
5. `0005_veltech_email_only.sql` — Adds `check_veltech_email_before_insert` trigger on `auth.users`
6. `0006_qr_interval_2min.sql` — Sets `sessions.qr_interval_sec` default to `120`
7. `0007_default_radius_300m.sql` — Sets default geofence radius to `300m`

> [!IMPORTANT]
> In **Supabase Dashboard -> Authentication -> Sign In / Providers -> Email**, toggle **Confirm email** to **OFF** if teachers should enter `/dashboard` immediately on signup without waiting for a confirmation link.

### 3. Run Locally & Verify

```bash
npm run dev       # Start Next.js dev server at http://localhost:3000
npm test          # Run Vitest unit tests (5 files, 46 tests)
npm run lint      # Run ESLint
npm run build     # Verify production Next.js build
```

---

## Routes & API Endpoints

| Surface | Path | Description |
| :--- | :--- | :--- |
| Public / Student | `/`, `/login`, `/checkin`, `/privacy` | Landing page, teacher auth, mobile QR check-in, privacy policy |
| Teacher / Admin | `/dashboard`, `/dashboard/courses/[id]`, `/dashboard/sessions/[id]`, `/dashboard/sessions/[id]/projector`, `/dashboard/admin` | Course management, roster history, live attendance audit, projector QR, retention controls |
| API | `GET/POST /api/courses`, `PATCH /api/courses/[id]` | Create classrooms with rosters; update geofence and sync active sessions |
| API | `POST /api/sessions`, `PATCH /api/sessions/[id]`, `GET /api/sessions/[id]/qr-token` | Start/close sessions and issue signed static session QR tokens |
| API | `POST /api/checkin`, `GET/POST /api/sessions/[id]/attendance`, `GET /api/sessions/[id]/export` | Student check-in, teacher overrides, and CSV export |
| Cron | `GET /api/cron/retention` | Purges expired selfies (`Authorization: Bearer $CRON_SECRET`) |

---

## Free-Tier Capacity & Known Limitations

Running on **Vercel Hobby ($0/mo)** + **Supabase Free ($0/mo)**:

- **Selfie Storage Bottleneck (`~8,500` check-ins / 30 days):** Supabase Free includes `1 GB` of Storage. At `~120 KB` average per compressed selfie, `1 GB` holds ~8,500 selfies before the 30-day retention cron purges older files. Lowering `SELFIE_RETENTION_DAYS` to `7` extends rolling capacity to ~34,000 check-ins/month.
- **Simultaneous Live Classrooms (`200` max):** Supabase Free allows `200` peak concurrent Realtime connections; only teacher `/dashboard` and `/projector` views open Realtime sockets.
- **In-Memory Idempotency Cache:** Idempotency keys in `/api/checkin`, `/api/courses`, and `/api/sessions` are stored per serverless instance (database unique constraints still prevent duplicate check-ins).
- **Supabase Free Inactivity Pause:** Free-tier Supabase projects pause after 7 days with zero database requests and do not include automated daily backups or Point-in-Time Recovery (PITR).
