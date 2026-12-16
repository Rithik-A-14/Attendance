-- Increase default geofence radius from 100m to 300m for new courses and sessions

alter table public.courses
  alter column default_radius_m set default 300;

alter table public.sessions
  alter column radius_m set default 300;
