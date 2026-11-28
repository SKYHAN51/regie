-- Action Ledger (spec §4.4): append-only, hash-chained, per-tenant monotonic seq.
create table ledger (
  seq bigint not null,
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  ts timestamptz not null default now(),
  actor text not null,
  action_type text not null,
  subject_ref jsonb not null default '{}',
  input_digest text not null,
  output jsonb not null,
  rationale text,
  confidence double precision,
  model_used text,
  human_id text,
  prev_hash text not null,
  hash text not null,
  unique (tenant_id, seq)
);

-- Append-only: block UPDATE and DELETE for everyone. A correction is a new
-- entry (e.g. a `revert` row), never a mutation.
create rule ledger_no_update as on update to ledger do instead nothing;
create rule ledger_no_delete as on delete to ledger do instead nothing;
