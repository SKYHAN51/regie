-- Trust ladder state (spec §4.7): autonomy level per (tenant, gate-action).
create table trust_state (
  tenant_id uuid not null,
  action_type text not null,
  level int not null default 0 check (level between 0 and 3),
  updated_at timestamptz not null default now(),
  unique (tenant_id, action_type)
);
