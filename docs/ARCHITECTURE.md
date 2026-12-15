# System Architecture — Attendance

## 1. Locked Tech Stack
- **Frontend & BFF**: Next.js (App Router, TypeScript, Tailwind CSS)
- **Database, Auth, Storage, Realtime**: Supabase (PostgreSQL + Supabase Auth + Private Storage Bucket + Realtime)
- **Deployment**: Vercel

## 2. High-Level Architecture
```
[Teacher Browser / Projector]           [Student Mobile Browser]
  - Login (Supabase Auth)                 - Scan QR -> /checkin?t=...
  - Start Session + Rotating QR           - Live Camera Selfie (MediaStream)
  - Live Roster + Selfie Review           - GPS Geolocation
  - CSV Export + Manual Override          - Device Token (HTTP-only cookie)
           |                                       |
           +-------------------+-------------------+
                               |
                    [Next.js App Router (Vercel)]
                      - /api/sessions/[id]/qr-token (HMAC-SHA256)
                      - /api/checkin (verify QR, GPS, device lock, upload selfie)
                      - /api/sessions/[id]/export (CSV)
                               |
                    [Supabase Platform]
                      - PostgreSQL + RLS
                      - Supabase Auth (Admins & Teachers)
                      - Private Storage (`selfies/` bucket)
                      - Supabase Realtime (attendance_records inserts)
```

## 3. Data Model (PostgreSQL)
- `profiles`: `id (uuid PK -> auth.users)`, `email`, `full_name`, `role ('admin' | 'teacher')`, `created_at`
- `courses`: `id (uuid PK)`, `code`, `name`, `teacher_id (FK -> profiles.id)`, `default_lat`, `default_lng`, `default_radius_m`, `strict_roster (boolean default false)`, `created_at`
- `course_students`: `id (uuid PK)`, `course_id (FK -> courses.id ON DELETE CASCADE)`, `roll_no (text)`, `college_email (text)`, `full_name (text)`, `phone (text)`, `extra (jsonb)`, `created_at`, `UNIQUE(course_id, roll_no)`
- `sessions`: `id (uuid PK)`, `course_id (FK -> courses.id)`, `teacher_id (FK -> profiles.id)`, `status ('active' | 'closed')`, `lat`, `lng`, `radius_m`, `qr_interval_sec (default 8)`, `started_at`, `ended_at`
- `attendance_records`:
  - `id (uuid PK)`
  - `session_id (FK -> sessions.id)`
  - `roll_no (text)`
  - `college_email (text)`
  - `phone (text)`
  - `selfie_path (text)` (private Supabase Storage path; nullable for manual overrides)
  - `lat (double precision)`, `lng (double precision)`, `distance_m (double precision)`
  - `device_hash (text)` (HMAC of HTTP-only device cookie ID)
  - `status ('present' | 'excused' | 'rejected')`
  - `source ('qr' | 'manual')`
  - `checked_in_at (timestamptz)`
  - Unique constraints: `UNIQUE(session_id, roll_no)`, `UNIQUE(session_id, college_email)`, `UNIQUE(session_id, device_hash)` (when `source = 'qr'`).

## 4. Security Boundaries
- **Rotating QR Token**: Stateless HMAC-SHA256 signed payload `{ sessionId, iat, exp, nonce }` using `QR_SIGNING_SECRET` (server-only env var). Rotates every 8s on projector; valid for 15s to absorb scan latency.
- **Geofence**: Server-side Haversine distance calculation between `(session.lat, session.lng)` and student `(lat, lng)` <= `session.radius_m`.
- **1-Device-Per-Session Lock**: `/api/checkin` reads/sets a signed HTTP-only `att_device_id` cookie, hashes it with `QR_SIGNING_SECRET`, and enforces `UNIQUE(session_id, device_hash)` in Postgres.
- **Row-Level Security (RLS)**:
  - `profiles`, `courses`, `sessions`: readable/writable by owning teacher or `admin`.
  - `attendance_records`: inserted only via `/api/checkin` (using `SUPABASE_SERVICE_ROLE_KEY` after server validation) or by owning teacher/admin for manual overrides; readable only by owning teacher/admin.
  - `selfies` bucket: private; accessed via short-lived signed URLs generated for authenticated owning teacher/admin.
