create table if not exists public.pharmacies (
  id text primary key,
  apple_map_place_id text,
  apple_map_url text,
  name text not null,
  address text not null default 'Lahore',
  lat double precision not null,
  lng double precision not null,
  phone text,
  website text,
  rating numeric(5, 2),
  rating_count integer,
  hours_status text not null default 'UNKNOWN'
    check (hours_status in ('VERIFIED_24_7', 'REPORTED_24_7', 'REGULAR_HOURS', 'UNKNOWN', 'CLOSED')),
  hours_raw text,
  hours_confidence text not null default 'low'
    check (hours_confidence in ('high', 'medium', 'low')),
  operating_category text not null default 'unknown'
    check (operating_category in ('24_hours', '20_hours', '15_hours', '12_hours', 'under_12', 'unknown')),
  daily_hours_duration numeric(5, 2) not null default 0,
  open_time_minutes integer,
  close_time_minutes integer,
  verification_status text not null default 'UNVERIFIED'
    check (verification_status in ('VERIFIED', 'VERIFIED_PLUS', 'UNVERIFIED', 'NEEDS_REVIEW')),
  verified_by text,
  verified_at timestamptz,
  data_source text not null default 'APPLE_MAPS_POI',
  discovered_at timestamptz not null default now(),
  last_updated timestamptz not null default now(),
  contact_status text not null default 'NOT_CONTACTED'
    check (contact_status in ('NOT_CONTACTED', 'CONTACTED', 'INTERESTED', 'REGISTERED', 'NOT_INTERESTED')),
  notes text,
  field_team_notes text,
  zone text not null default 'unknown',
  is_best_pharmacy boolean not null default false,
  is_recently_added boolean not null default false
);

create index if not exists pharmacies_zone_idx on public.pharmacies (zone);
create index if not exists pharmacies_operating_category_idx on public.pharmacies (operating_category);
create index if not exists pharmacies_apple_map_place_id_idx on public.pharmacies (apple_map_place_id) where apple_map_place_id is not null;

create table if not exists public.app_settings (
  id text primary key default 'global',
  sparse_pinned_ids text[] not null default '{}',
  sparse_excluded_ids text[] not null default '{}',
  updated_at timestamptz not null default now()
);

insert into public.app_settings (id, sparse_pinned_ids, sparse_excluded_ids)
values ('global', '{}', '{}')
on conflict (id) do nothing;

revoke all on public.pharmacies, public.app_settings from anon;
grant select, insert, update, delete on public.pharmacies, public.app_settings to authenticated, service_role;

alter table public.pharmacies enable row level security;
alter table public.app_settings enable row level security;

drop policy if exists pharmacies_admin_select on public.pharmacies;
create policy pharmacies_admin_select on public.pharmacies
  for select to authenticated
  using (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin');

drop policy if exists pharmacies_admin_insert on public.pharmacies;
create policy pharmacies_admin_insert on public.pharmacies
  for insert to authenticated
  with check (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin');

drop policy if exists pharmacies_admin_update on public.pharmacies;
create policy pharmacies_admin_update on public.pharmacies
  for update to authenticated
  using (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin')
  with check (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin');

drop policy if exists pharmacies_admin_delete on public.pharmacies;
create policy pharmacies_admin_delete on public.pharmacies
  for delete to authenticated
  using (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin');

drop policy if exists app_settings_admin_select on public.app_settings;
create policy app_settings_admin_select on public.app_settings
  for select to authenticated
  using (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin');

drop policy if exists app_settings_admin_insert on public.app_settings;
create policy app_settings_admin_insert on public.app_settings
  for insert to authenticated
  with check (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin');

drop policy if exists app_settings_admin_update on public.app_settings;
create policy app_settings_admin_update on public.app_settings
  for update to authenticated
  using (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin')
  with check (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin');

drop policy if exists app_settings_admin_delete on public.app_settings;
create policy app_settings_admin_delete on public.app_settings
  for delete to authenticated
  using (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin');

alter table public.pharmacies replica identity full;
alter table public.app_settings replica identity full;

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'pharmacies'
  ) then
    alter publication supabase_realtime add table public.pharmacies;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'app_settings'
  ) then
    alter publication supabase_realtime add table public.app_settings;
  end if;
end $$;
