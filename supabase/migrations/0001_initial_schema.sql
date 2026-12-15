-- Attendance App — Initial Schema & Row-Level Security

create extension if not exists pgcrypto;

-- 1. Profiles (Teachers & Admins)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  full_name text,
  role text not null default 'teacher' check (role in ('admin', 'teacher')),
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

create policy "Users can view own profile"
  on public.profiles for select
  using (auth.uid() = id);

create or replace function public.is_admin()
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'admin'
  );
$$;

create policy "Admins can view all profiles"
  on public.profiles for select
  using (public.is_admin());

create policy "Users can update own profile"
  on public.profiles for update
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- Auto-create profile on signup
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, full_name, role)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name', ''),
    'teacher'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- 2. Courses / Classrooms
create table if not exists public.courses (
  id uuid primary key default gen_random_uuid(),
  code text not null,
  name text not null,
  teacher_id uuid not null references public.profiles(id) on delete cascade,
  default_lat double precision not null,
  default_lng double precision not null,
  default_radius_m integer not null default 100 check (default_radius_m between 10 and 5000),
  strict_roster boolean not null default false,
  created_at timestamptz not null default now()
);

alter table public.courses enable row level security;

create policy "Teachers manage own courses"
  on public.courses for all
  using (auth.uid() = teacher_id)
  with check (auth.uid() = teacher_id);

create policy "Admins manage all courses"
  on public.courses for all
  using (public.is_admin());

-- 3. Enrolled Classroom Students (from flexible Excel/CSV upload)
create table if not exists public.course_students (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  roll_no text not null,
  college_email text,
  full_name text,
  phone text,
  extra jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique (course_id, roll_no)
);

create index if not exists idx_course_students_course_id on public.course_students(course_id);

alter table public.course_students enable row level security;

create policy "Teachers manage students in own courses"
  on public.course_students for all
  using (
    exists (
      select 1 from public.courses c
      where c.id = course_id and c.teacher_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.courses c
      where c.id = course_id and c.teacher_id = auth.uid()
    )
  );

-- 4. Live Class Sessions
create table if not exists public.sessions (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  teacher_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'active' check (status in ('active', 'closed')),
  lat double precision not null,
  lng double precision not null,
  radius_m integer not null default 100 check (radius_m between 10 and 5000),
  qr_interval_sec integer not null default 8 check (qr_interval_sec between 3 and 60),
  started_at timestamptz not null default now(),
  ended_at timestamptz
);

create index if not exists idx_sessions_course_id on public.sessions(course_id);

alter table public.sessions enable row level security;

create policy "Teachers manage own sessions"
  on public.sessions for all
  using (auth.uid() = teacher_id)
  with check (auth.uid() = teacher_id);

-- 5. Attendance Records
create table if not exists public.attendance_records (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.sessions(id) on delete cascade,
  roll_no text not null,
  college_email text not null,
  phone text not null,
  selfie_path text,
  lat double precision,
  lng double precision,
  distance_m double precision,
  device_hash text,
  status text not null default 'present' check (status in ('present', 'excused', 'rejected')),
  source text not null default 'qr' check (source in ('qr', 'manual')),
  checked_in_at timestamptz not null default now(),
  unique (session_id, roll_no),
  unique (session_id, college_email)
);

create unique index if not exists idx_attendance_unique_device_qr
  on public.attendance_records(session_id, device_hash)
  where source = 'qr' and device_hash is not null;

create index if not exists idx_attendance_session_id on public.attendance_records(session_id);

alter table public.attendance_records enable row level security;

create policy "Teachers view and override own session attendance"
  on public.attendance_records for all
  using (
    exists (
      select 1 from public.sessions s
      where s.id = session_id and s.teacher_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.sessions s
      where s.id = session_id and s.teacher_id = auth.uid()
    )
  );

-- 6. Private Storage Bucket for Student Selfies
insert into storage.buckets (id, name, public)
values ('selfies', 'selfies', false)
on conflict (id) do nothing;
