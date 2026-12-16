-- Security Hardening: Tighten RLS, function grants, storage limits, and roll-number uniqueness

-- 1. Prevent public.profiles privilege escalation
revoke update on public.profiles from anon, authenticated;
grant update (full_name) on public.profiles to authenticated;

drop policy if exists "Users can update own profile" on public.profiles;
create policy "Users can update own profile"
  on public.profiles for update
  using (auth.uid() = id)
  with check (
    auth.uid() = id
    and role = (select p.role from public.profiles p where p.id = auth.uid())
    and email = (select p.email from public.profiles p where p.id = auth.uid())
  );

-- 2. Restrict SECURITY DEFINER function execution
revoke all on function public.handle_new_user() from public, anon, authenticated;
revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

do $$
begin
  revoke all on function public.rls_auto_enable() from public, anon, authenticated;
exception
  when undefined_function or insufficient_privilege then null;
end
$$;

-- 3. Harden selfies storage bucket (2MB limit, image MIME types only)
update storage.buckets
set
  file_size_limit = 2097152,
  allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp']
where id = 'selfies';

-- 4. Case-insensitive roll-number uniqueness per session
create unique index if not exists idx_attendance_unique_roll_ci
  on public.attendance_records (session_id, lower(roll_no));
