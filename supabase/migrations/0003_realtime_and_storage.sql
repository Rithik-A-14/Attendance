-- Attendance App — Realtime Publication & Private Selfies Storage Bucket

-- 1. Ensure public.attendance_records is published to supabase_realtime (idempotent)
do $$
begin
  if exists (
    select 1
    from pg_publication
    where pubname = 'supabase_realtime'
  ) then
    if not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'attendance_records'
    ) then
      alter publication supabase_realtime add table public.attendance_records;
    end if;
  else
    create publication supabase_realtime for table public.attendance_records;
  end if;
end
$$;

-- Capture full row data in WAL for UPDATE/DELETE Realtime events & RLS evaluation
alter table public.attendance_records replica identity full;

-- 2. Ensure private storage bucket 'selfies' exists and remains private (idempotent)
insert into storage.buckets (id, name, public)
values ('selfies', 'selfies', false)
on conflict (id) do update
set
  name = excluded.name,
  public = false;
