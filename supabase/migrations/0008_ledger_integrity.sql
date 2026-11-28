-- Phase 3 hardening (docs/superpowers/specs/2026-11-22-regie-hardening-design.md, 4.1, 4.2, 4.3, 4.7).
-- Additive: one column, one table, triggers, an index and a function. The silent rules from 0002 are replaced.

-- 4.1 Hash format. Rows written before Phase 3 are v1; the app writes v2 from now on.
alter table ledger add column hash_v smallint not null default 1 check (hash_v in (1, 2));

-- 4.1 The legacy boundary: per tenant, the last seq written in the v1 format. The verifier counts a v1
-- entry after it as tampering, so an edited v2 entry cannot hide behind "legacy". Recorded now, and closed
-- once with close_legacy_epoch() right after the v2 code is live (rollout step).
create table ledger_epoch (
  tenant_id uuid primary key,
  legacy_until_seq bigint not null
);
insert into ledger_epoch (tenant_id, legacy_until_seq)
  select tenant_id, max(seq) from ledger group by tenant_id;

create or replace function close_legacy_epoch() returns void language plpgsql as $$
begin
  insert into ledger_epoch (tenant_id, legacy_until_seq)
    select tenant_id, max(seq) from ledger where hash_v = 1 group by tenant_id
  on conflict (tenant_id) do update set legacy_until_seq = excluded.legacy_until_seq;
end $$;

-- 4.2 Append-only that fails loudly: a blocked write raises instead of silently changing 0 rows.
drop rule if exists ledger_no_update on ledger;
drop rule if exists ledger_no_delete on ledger;

create or replace function ledger_append_only() returns trigger language plpgsql as $$
begin
  raise exception 'ledger is append-only: % refused', tg_op using errcode = 'insufficient_privilege';
end $$;

create trigger ledger_no_update_delete before update or delete on ledger
  for each row execute function ledger_append_only();
create trigger ledger_no_truncate before truncate on ledger
  for each statement execute function ledger_append_only();

-- 4.7 One execute entry per intent, even when n8n calls back twice at once. v2 rows only: older rows may
-- already hold duplicates, which the index must not trip over.
create unique index ledger_one_execute_per_intent on ledger (tenant_id, ((subject_ref->>'ledger_seq')))
  where action_type = 'execute' and hash_v = 2;

-- 4.2/4.3 The halt and its record in one transaction: both are written, or neither is. The app computes
-- the hash-chained entry; this function only stores it next to the status flip.
create or replace function halt_tenant(p_tenant uuid, p_status text, p_entry jsonb) returns void
language plpgsql as $$
begin
  if p_status not in ('active', 'paused') then
    raise exception 'invalid tenant status %', p_status;
  end if;
  if (p_entry->>'tenant_id')::uuid is distinct from p_tenant then
    raise exception 'halt entry belongs to another tenant';
  end if;
  update tenant set status = p_status where id = p_tenant;
  if not found then
    raise exception 'tenant % not found', p_tenant;
  end if;
  insert into ledger select * from jsonb_populate_record(null::ledger, p_entry);
end $$;

-- Supabase grants its public API roles (anon, authenticated: the anon key) EXECUTE on every new function
-- and ALL on every new table. The pieces above are for the server's service role only, and `tenant` (no
-- RLS since 0001) holds the halt switch, so: RLS on, no policies (the service role bypasses RLS), and no
-- EXECUTE for the API roles. Regie reads and writes only with the service key, so nothing else changes.
alter table ledger_epoch enable row level security;
alter table tenant enable row level security;

revoke execute on function halt_tenant(uuid, text, jsonb) from public;
revoke execute on function close_legacy_epoch() from public;
revoke execute on function ledger_append_only() from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke execute on function halt_tenant(uuid, text, jsonb) from anon, authenticated;
    revoke execute on function close_legacy_epoch() from anon, authenticated;
    revoke execute on function ledger_append_only() from anon, authenticated;
  end if;
end $$;
