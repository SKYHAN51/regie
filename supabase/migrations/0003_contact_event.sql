-- Contact-Event (spec §4.2): the canonical normalized shape every channel
-- collapses into. Stored for provenance; downstream code reads the Lead, not this.
create table contact_event (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  occurred_at timestamptz not null,
  received_at timestamptz not null default now(),
  channel text not null,
  direction text not null check (direction in ('inbound','outbound')),
  contact jsonb not null default '{}',
  thread_id text not null,
  payload jsonb not null default '{}',
  raw_ref text not null
);

create index contact_event_tenant_thread on contact_event (tenant_id, thread_id);
