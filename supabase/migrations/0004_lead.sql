-- Lead (spec §4.3): a contact's journey toward recovered revenue. One lead per
-- (tenant, contact); state is driven by the pure state machine + playbooks.
create table lead (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  contact_external_id text not null,
  state text not null default 'NEW'
    check (state in ('NEW','RESPONDED','NURTURING','BOOKED','WON','LOST','DORMANT')),
  channel_first_seen text not null,
  value_estimate double precision,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  dormant_since timestamptz,
  unique (tenant_id, contact_external_id)
);

create index lead_tenant_state on lead (tenant_id, state);
