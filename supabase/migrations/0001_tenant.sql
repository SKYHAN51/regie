-- Tenant (spec §4.1).
create table tenant (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  region text not null check (region in ('EU','TR')),
  vertical_bundle_id text not null,
  status text not null default 'active' check (status in ('active','paused')),
  created_at timestamptz not null default now()
);
