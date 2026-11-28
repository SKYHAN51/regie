-- Tenant isolation (spec §9): cross-tenant reads must be structurally impossible.
-- Every tenant-scoped table gets RLS keyed on a per-request setting
-- `regie.tenant_id`, set by the API layer before any query for that tenant.

alter table ledger        enable row level security;
alter table contact_event enable row level security;
alter table lead          enable row level security;
alter table trust_state   enable row level security;

create policy tenant_isolation_ledger        on ledger
  using (tenant_id = current_setting('regie.tenant_id')::uuid);
create policy tenant_isolation_contact_event on contact_event
  using (tenant_id = current_setting('regie.tenant_id')::uuid);
create policy tenant_isolation_lead          on lead
  using (tenant_id = current_setting('regie.tenant_id')::uuid);
create policy tenant_isolation_trust_state   on trust_state
  using (tenant_id = current_setting('regie.tenant_id')::uuid);

-- Insert must also be tenant-scoped.
create policy tenant_insert_ledger        on ledger        for insert
  with check (tenant_id = current_setting('regie.tenant_id')::uuid);
create policy tenant_insert_contact_event on contact_event for insert
  with check (tenant_id = current_setting('regie.tenant_id')::uuid);
create policy tenant_insert_lead          on lead          for insert
  with check (tenant_id = current_setting('regie.tenant_id')::uuid);
create policy tenant_insert_trust_state   on trust_state   for insert
  with check (tenant_id = current_setting('regie.tenant_id')::uuid);
