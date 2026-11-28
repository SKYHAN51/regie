import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { requireEnv } from "@/config/env";
import type { LedgerDB } from "@/core/ledger/ledger";
import { rowToEntry } from "@/core/ledger/row";
import type { LedgerEntry } from "@/core/ledger/types";
import type { LeadStore } from "@/core/lead/store";
import type { Lead } from "@/core/lead/types";
import type { Tenant, TenantStatus } from "@/core/tenant/types";
import type { TrustState, GateAction, TrustLevel } from "@/core/trust/types";

// Production-backed adapters implementing the SAME LedgerDB / LeadStore
// interfaces the in-memory versions do (spec §6). All integrity logic lives in
// the core and is exercised once against the in-memory db; these are thin,
// tenant-scoped mappers onto Supabase. Live wiring/smoke test happens at go-live.

let _client: SupabaseClient | null = null;
export function supabase(): SupabaseClient {
  if (!_client) {
    _client = createClient(requireEnv("SUPABASE_URL"), requireEnv("SUPABASE_SERVICE_KEY"), {
      auth: { persistSession: false },
    });
  }
  return _client;
}

// Non-terminal states are follow-up candidates for the heartbeat.
const TERMINAL: Lead["state"][] = ["LOST"];

export function ledgerDB(client: SupabaseClient = supabase()): LedgerDB {
  return {
    async lastForTenant(tenant_id) {
      const { data, error } = await client
        .from("ledger")
        .select("*")
        .eq("tenant_id", tenant_id)
        .order("seq", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw new Error(`ledger.lastForTenant: ${error.message}`);
      return data ? rowToEntry(data) : null;
    },
    async insert(entry) {
      const { error } = await client.from("ledger").insert(entry);
      if (error) throw new Error(`ledger.insert: ${error.message}`);
    },
    async allForTenant(tenant_id) {
      const { data, error } = await client
        .from("ledger")
        .select("*")
        .eq("tenant_id", tenant_id)
        .order("seq", { ascending: true });
      if (error) throw new Error(`ledger.allForTenant: ${error.message}`);
      // Phase 3 (spec 4.1): back to the entry the core hashed, so the chain verifies on real rows.
      return (data ?? []).map(rowToEntry);
    },
    async legacyUntilSeq(tenant_id) {
      const { data, error } = await client.from("ledger_epoch").select("legacy_until_seq").eq("tenant_id", tenant_id).maybeSingle();
      if (error) throw new Error(`ledger_epoch: ${error.message}`);
      return data ? Number(data.legacy_until_seq) : 0;
    },
  };
}

export async function getTenant(tenant_id: string, client: SupabaseClient = supabase()): Promise<Tenant | null> {
  const { data, error } = await client.from("tenant").select("*").eq("id", tenant_id).maybeSingle();
  if (error) throw new Error(`tenant.get: ${error.message}`);
  return (data as Tenant | null) ?? null;
}

// Flip the kill switch. `tick` reads this status and halts a paused tenant.
// Phase 3 (spec 4.2): the status and its hash-chained ledger entry commit in one transaction
// (`halt_tenant`, migration 0008), so a halt can never exist without its record.
export async function haltTenantAtomic(
  tenant_id: string,
  status: TenantStatus,
  entry: LedgerEntry,
  client: SupabaseClient = supabase(),
): Promise<void> {
  const { error } = await client.rpc("halt_tenant", { p_tenant: tenant_id, p_status: status, p_entry: entry });
  if (error) throw new Error(`halt_tenant: ${error.message}`);
}

// Per-tenant trust levels (autonomy per gate-action). Missing rows = level 0
// (draft-only), so a brand-new tenant gates everything — the founder-safe default.
export async function getTrustState(tenant_id: string, client: SupabaseClient = supabase()): Promise<TrustState> {
  const { data, error } = await client.from("trust_state").select("action_type, level").eq("tenant_id", tenant_id);
  if (error) throw new Error(`trust.get: ${error.message}`);
  const levels: TrustState["levels"] = {};
  for (const row of (data ?? []) as { action_type: GateAction; level: number }[]) {
    levels[row.action_type] = row.level as TrustLevel;
  }
  return { levels };
}

export function leadStore(client: SupabaseClient = supabase()): LeadStore {
  return {
    async getByContact(tenant_id, contact_external_id) {
      const { data, error } = await client
        .from("lead")
        .select("*")
        .eq("tenant_id", tenant_id)
        .eq("contact_external_id", contact_external_id)
        .maybeSingle();
      if (error) throw new Error(`lead.getByContact: ${error.message}`);
      return (data as Lead | null) ?? null;
    },
    async insert(lead) {
      const { error } = await client.from("lead").insert(lead);
      if (error) throw new Error(`lead.insert: ${error.message}`);
    },
    async update(lead) {
      const { error } = await client
        .from("lead")
        .update({ ...lead, updated_at: new Date().toISOString() })
        .eq("id", lead.id);
      if (error) throw new Error(`lead.update: ${error.message}`);
    },
    async activeLeads(tenant_id) {
      const { data, error } = await client
        .from("lead")
        .select("*")
        .eq("tenant_id", tenant_id)
        .not("state", "in", `(${TERMINAL.join(",")})`);
      if (error) throw new Error(`lead.activeLeads: ${error.message}`);
      return (data as Lead[]) ?? [];
    },
  };
}
