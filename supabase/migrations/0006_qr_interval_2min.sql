-- Increase default QR rotation interval from 8s to 120s (2 minutes) and allow up to 600s

alter table public.sessions
  drop constraint if exists sessions_qr_interval_sec_check;

alter table public.sessions
  alter column qr_interval_sec set default 120,
  add constraint sessions_qr_interval_sec_check check (qr_interval_sec between 3 and 600);

update public.sessions
set qr_interval_sec = 120
where status = 'active' and qr_interval_sec < 120;
