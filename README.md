<div align="center">
  <img src="docs/images/logo.svg" alt="Attendance logo" width="72" height="72" />
  <h1>Attendance</h1>
  <p>
    <strong>Proxy-resistant classroom attendance for Vel Tech (<code>@veltech.edu.in</code>).</strong><br />
    Project a session QR code, verify student proximity with server-side GPS geofencing, capture a live front selfie, and sync attendance in real time.
  </p>

  <p>
    <a href="https://attendance-dev-core18.vercel.app">
      <img src="https://img.shields.io/badge/Live%20App-Vercel-0F766E?style=for-the-badge&logo=vercel&logoColor=white" alt="Live App on Vercel" />
    </a>
    <img src="https://img.shields.io/badge/Next.js-15.3-000000?style=for-the-badge&logo=nextdotjs&logoColor=white" alt="Next.js 15.3" />
    <img src="https://img.shields.io/badge/TypeScript-5.8-3178C6?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript 5.8" />
    <img src="https://img.shields.io/badge/Supabase-Postgres%20%2B%20RLS-3ECF8E?style=for-the-badge&logo=supabase&logoColor=white" alt="Supabase" />
    <img src="https://img.shields.io/badge/Tests-46%20Passing-16A34A?style=for-the-badge&logo=vitest&logoColor=white" alt="46 Vitest Tests Passing" />
    <a href="LICENSE">
      <img src="https://img.shields.io/badge/License-MIT-0F766E?style=for-the-badge" alt="MIT License" />
    </a>
  </p>

  <p>
    <a href="https://attendance-dev-core18.vercel.app">Live Deployment</a> ·
    <a href="#project-architecture">Architecture</a> ·
    <a href="#key-features">Features</a> ·
    <a href="#getting-started">Getting Started</a> ·
    <a href="#routes--api-endpoints">API Reference</a>
  </p>
</div>

---

## Overview

Traditional paper sign-in sheets and open web forms make proxy attendance trivial. **Attendance** locks each check-in to physical presence and a single browser device:

- **Institutional Auth (`@veltech.edu.in`):** Enforced in the UI, Zod schemas, and a PostgreSQL `BEFORE INSERT` trigger on `auth.users`.
- **No App Install for Students:** Students scan the classroom QR from any mobile browser (`/checkin`), grant GPS + front-camera access, and submit in seconds.
- **Private Selfie Audit:** Front-camera captures are stored in a private Supabase Storage bucket and viewed by teachers via short-lived signed URLs—no biometric AI or public image URLs.

---

## Technology Stack

| Layer | Technology | Version |
| :--- | :--- | :--- |
| **Framework** | ![Next.js](https://img.shields.io/badge/Next.js-000000?style=flat-square&logo=nextdotjs&logoColor=white) App Router + React 19 | `^15.3.3` / `19.1.0` |
| **Language** | ![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white) | `^5.8.3` |
| **Styling & Icons** | ![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS_v4-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white) + Lucide React | `^4.1.8` / `^0.511.0` |
| **Backend & DB** | ![Supabase](https://img.shields.io/badge/Supabase-3ECF8E?style=flat-square&logo=supabase&logoColor=white) Auth, PostgreSQL (RLS), Realtime, Storage | `^2.49.4` |
| **Validation & Parsing** | Zod, SheetJS (`xlsx`), `qrcode` | `^3.25.0` / `^0.18.5` / `^1.5.4` |
| **Testing** | ![Vitest](https://img.shields.io/badge/Vitest-6E9F18?style=flat-square&logo=vitest&logoColor=white) | `^3.1.4` |

---

## Project Architecture

![Attendance system architecture showing Teacher Dashboard, Projector View, and Student Check-In connecting through Next.js 15 Middleware and APIs to Supabase Auth, PostgreSQL with RLS, Realtime, Private Selfies Storage, and Vercel Cron](docs/diagrams/architecture.svg)

### Student Check-In Sequence

![Sequence diagram of student QR scan, GPS and front selfie capture, POST /api/checkin validation, private bucket upload, PostgreSQL insert with device_hash, and Supabase Realtime update to the projector](docs/diagrams/checkin-sequence.svg)

---

## Key Features

- **Flexible Excel & CSV Roster Import:** Upload `.xlsx`, `.xls`, or `.csv` files in any column layout with automatic header detection, interactive column mapping, and metadata preservation in `course_students.extra`.
- **Static Session QR Security:** Projector view (`/dashboard/sessions/[id]/projector`) renders a signed HMAC-SHA256 QR token valid while the session is `active` and invalidated immediately when the teacher ends the session.
- **Server-Side Geofence & Inline Editing:** Verifies Haversine distance on the server (`300m` default radius, `10m–5000m` range) with an **Edit Geofence** panel on classroom cards that updates active sessions immediately.
- **Live Front Selfie Verification:** Compresses captures client-side (`960px` max dimension, `2MB` server cap) and stores them in the private `selfies` bucket with automatic cleanup if a submission fails.
- **HTTP-Only Device Binding:** Issues an `HttpOnly`, `SameSite=Lax` `att_device_id` cookie and records its HMAC-SHA256 `device_hash` per session to block multi-student check-ins from one phone.
- **Real-Time Roster, Overrides & CSV Export:** Live counts via Supabase Realtime, optimistic `Present` / `Excused` / `Rejected` overrides, manual walk-in entries, and downloadable session CSV reports.
- **Automated Selfie Retention:** Daily Vercel Cron (`0 3 * * *`) invokes `/api/cron/retention` to purge expired selfies older than `SELFIE_RETENTION_DAYS` (`30` days default).

---

## Screenshots

| Landing Page | Interactive Check-In Simulator |
| :---: | :---: |
| ![Landing Page](docs/screenshots/landing.png) | ![Interactive Simulator](docs/screenshots/simulator.png) |

| Teacher Dashboard | Live Attendance Roster |
| :---: | :---: |
| ![Teacher Dashboard](docs/screenshots/dashboard.png) | ![Live Attendance Roster](docs/screenshots/roster.png) |

| Projector QR View | Teacher & Admin Sign In |
| :---: | :---: |
| ![Projector QR View](docs/screenshots/projector.png) | ![Teacher Sign In](docs/screenshots/login.png) |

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

## Project Structure

```text
├── docs/
│   ├── ARCHITECTURE.md            # System architecture notes
│   ├── PRD.md                     # Product requirements
│   ├── ROADMAP.md                 # Feature slice roadmap
│   ├── diagrams/                  # Exported static SVG diagrams
│   └── images/                    # Brand logo & visual assets
├── src/
│   ├── app/
│   │   ├── (auth)/login/          # @veltech.edu.in teacher sign-in & signup
│   │   ├── api/                   # Route handlers (courses, sessions, checkin, cron)
│   │   ├── checkin/               # Mobile student QR + GPS + selfie flow
│   │   ├── dashboard/             # Classroom, roster, projector & admin views
│   │   └── privacy/               # Public privacy policy page
│   ├── components/                # Client UI components
│   ├── lib/
│   │   ├── export/                # CSV export helpers
│   │   ├── roster/                # Excel/CSV spreadsheet parser
│   │   ├── security/              # HMAC QR tokens, Haversine geo, device hashing
│   │   ├── supabase/              # Browser, server, admin & middleware clients
│   │   └── validation/            # Zod schemas & @veltech.edu.in domain guard
│   └── middleware.ts              # Supabase session refresh
├── supabase/migrations/           # Ordered SQL migrations (0001 - 0007)
├── next.config.ts                 # Security headers (X-Frame-Options, CSP)
└── vercel.json                    # Daily selfie retention cron schedule
```

---

## Getting Started

### Prerequisites

- **Node.js** 20+ and **npm**
- A **Supabase** project (PostgreSQL, Auth, Realtime, Storage)
- A **Vercel** project (optional, for hosting and scheduled retention cron)

### 1. Clone & Configure Environment

```bash
git clone https://github.com/Rithik-A-14/Attendance.git
cd Attendance
npm install
cp .env.example .env.local
```

Configure the required variables in `.env.local`:

| Variable | Required | Purpose |
| :--- | :--- | :--- |
| `NEXT_PUBLIC_APP_URL` | Yes | Canonical app origin (e.g. `http://localhost:3000` or your Vercel URL) |
| `NEXT_PUBLIC_SUPABASE_URL` | Yes | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Yes | Supabase anonymous key for browser/SSR RLS clients |
| `SUPABASE_SERVICE_ROLE_KEY` | Yes | Server-only key for `/api/checkin`, signed selfie URLs, and retention |
| `QR_SIGNING_SECRET` | Yes | Random secret (`>= 32` characters) for HMAC-SHA256 QR tokens and `device_hash` |
| `CRON_SECRET` | Prod | Bearer token protecting `/api/cron/retention` |
| `SELFIE_RETENTION_DAYS` | No | Days before selfies are purged (defaults to `30`) |

### 2. Apply Database Migrations

Run the SQL files in [`supabase/migrations/`](supabase/migrations) in order (`0001` through `0007`):

1. `0001_initial_schema.sql` — Core tables, constraints, unique indexes, and initial RLS
2. `0002_fix_rls_recursion.sql` — Fixes recursive profile RLS evaluation
3. `0003_realtime_and_storage.sql` — Enables Realtime publication and `selfies` storage bucket
4. `0004_tighten_rls_and_storage.sql` — Tightens storage and table RLS policies
5. `0005_veltech_email_only.sql` — `auth.users` trigger restricting signups to `@veltech.edu.in`
6. `0006_qr_interval_2min.sql` — Sets `sessions.qr_interval_sec` default to `120`
7. `0007_default_radius_300m.sql` — Sets default geofence radius to `300m`

> [!IMPORTANT]
> In **Supabase Dashboard -> Authentication -> Sign In / Providers -> Email**, toggle **Confirm email** to **OFF** so new `@veltech.edu.in` accounts sign in immediately after signup without waiting for an email confirmation link.

### 3. Run Locally

```bash
npm run dev
```

Open `http://localhost:3000` in your browser.

---

## Testing & Quality

```bash
npm test       # Run Vitest unit tests (5 files, 46 tests)
npm run lint   # Run ESLint (0 warnings/errors)
npm run build  # Verify TypeScript & Next.js production build
```

---

## Routes & API Endpoints

| Surface | Path | Description |
| :--- | :--- | :--- |
| **Public / Student** | `/`, `/login`, `/checkin`, `/privacy` | Landing page, teacher auth, mobile QR check-in, privacy policy |
| **Teacher / Admin** | `/dashboard`, `/dashboard/courses/[id]`, `/dashboard/sessions/[id]`, `/dashboard/sessions/[id]/projector`, `/dashboard/admin` | Classroom management, roster history, live attendance audit, projector QR, retention controls |
| **Courses API** | `GET/POST /api/courses`, `PATCH /api/courses/[id]` | Create classrooms with rosters; update geofence and sync active sessions |
| **Sessions API** | `POST /api/sessions`, `PATCH /api/sessions/[id]`, `GET /api/sessions/[id]/qr-token` | Start/close sessions and issue signed static session QR tokens |
| **Attendance API** | `POST /api/checkin`, `GET/POST /api/sessions/[id]/attendance`, `GET /api/sessions/[id]/export` | Student check-in, teacher overrides, and CSV export |
| **Cron** | `GET /api/cron/retention` | Purges expired selfies (`Authorization: Bearer $CRON_SECRET`) |

---

## License

This project is licensed under the [MIT License](LICENSE) — Copyright © 2026 Rithik A.
