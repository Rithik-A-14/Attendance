# Product Requirements Document (PRD) — Attendance

## 1. Overview
A responsive, web-only attendance tracking system for a single educational institution. Teachers/admins manage courses and live class sessions from a web dashboard; students check in frictionlessly on their phone browser by scanning a rotating QR code and submitting their details, GPS location, and a live selfie.

## 2. Target Users & Roles
- **Admin** (authenticated): Manages institution settings, teachers, courses, and data retention/exports.
- **Teacher** (authenticated): Creates courses/sessions, projects the rotating QR code, monitors live check-ins, reviews selfies, performs manual overrides/excuses, and exports attendance CSVs.
- **Student** (unauthenticated frictionless check-in): Scans the classroom QR code in their mobile browser, grants camera + GPS permissions, and submits college email, roll number, phone number, and a live selfie.

## 3. Core Flows

### 3.1 Teacher / Admin Auth
- Email/password + optional Google OAuth via Supabase Auth.
- Role-based access (`admin`, `teacher`) enforced server-side and via Supabase RLS.

### 3.2 Classroom Creation & Flexible Student Roster Upload (Teacher)
- Teacher creates a classroom/course (name, code, default geofence lat/lng + radius) and uploads a **student Excel/CSV sheet (`.xlsx`, `.xls`, `.csv`) in any structure**.
- The app auto-detects the header row and suggests column mappings (`Roll No`, `College Email`, `Name`, `Phone`, plus optional extra fields) with a 5-row preview so the teacher can confirm/adjust before saving.
- Storing the classroom roster enables **Present vs. Absent** tracking against enrolled students and optional roster verification during QR check-in.

### 3.3 Live Session & Rotating QR (Teacher)
- Teacher selects a course, configures geofence center (lat/lng) + radius (e.g., 50m–200m, or "use current location"), and starts a session.
- Projector view displays a large, high-contrast QR code encoding a signed, short-lived token rotating every **5–10 seconds**, plus a live check-in counter and recent check-in feed.

### 3.4 Student QR Check-In
1. Student scans QR -> opens `/checkin?t=<signed_token>`.
2. Browser requests **GPS location** and **front camera** (live selfie capture — file upload from gallery disabled via `capture="user"` + live canvas/MediaStream snapshot).
3. Student enters **College Email**, **Roll Number**, and **Phone Number** (convenience-cached in `localStorage` for future classes, editable).
4. Submission validates:
   - QR token signature & expiration (with small clock-skew grace window, e.g. 15s total lifetime).
   - GPS coordinates within session geofence radius (Haversine distance).
   - **1-device-per-session lock**: A browser/device token (`localStorage` + HTTP-only cookie) cannot submit for two different roll numbers/emails in the same session, and a roll number cannot check in twice for the same session.
5. Student sees immediate confirmation (`Present` + timestamp) or clear error reason (expired QR, outside geofence, already checked in).

### 3.5 Review, Manual Override & Export (Teacher)
- Teacher views full classroom roster (**Present**, **Absent**, **Excused**, **Rejected**): check-in timestamp, roll no, name, college email, phone, GPS distance, and selfie thumbnail (clickable for inspection).
- Teacher can manually mark a student `Present` / `Excused` / `Rejected` (e.g., dead battery, GPS drift, or suspicious selfie).
- Export session or course attendance summary as **CSV**.

## 4. Non-Goals (v1)
- Native/Expo iOS or Android apps.
- Custom ESP32 / NFC / RFID / biometric hardware terminals.
- Multi-tenant SaaS billing or cross-institution isolation.
- Automated AI face-recognition matching (selfies are stored for teacher visual audit).

## 5. Privacy, Security & Edge Cases
- **PII & Selfie Retention**: Selfies stored in a private Supabase Storage bucket (signed URLs for teacher/admin only); configurable retention policy (e.g., auto-purge selfies after 30/90 days).
- **Anti-Spoofing**: HMAC-SHA256 signed rotating QR tokens, server-side geofence check, single-session device lock, live camera capture.
- **Edge Cases**: GPS denied/inaccurate -> clear prompt + teacher manual override; QR scanned right as it rotates -> 15s token validity window; duplicate tap -> idempotent or clear "already checked in" state.
