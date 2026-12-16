-- Restrict new auth.users signups/OAuth accounts to @veltech.edu.in only

create or replace function public.enforce_veltech_email()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.email is null or lower(trim(new.email)) !~ '^[^@\s]+@veltech\.edu\.in$' then
    raise exception 'Only @veltech.edu.in email addresses are allowed.'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

revoke all on function public.enforce_veltech_email() from public, anon, authenticated;

drop trigger if exists check_veltech_email_before_insert on auth.users;
create trigger check_veltech_email_before_insert
  before insert on auth.users
  for each row execute procedure public.enforce_veltech_email();
