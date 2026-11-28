import type { Lead } from "./types";

// Storage surface for leads. Production is Supabase-backed with the same
// interface; the in-memory version backs tests and the scheduler unit tests.
export interface LeadStore {
  getByContact(tenant_id: string, contact_external_id: string): Promise<Lead | null>;
  insert(lead: Lead): Promise<void>;
  update(lead: Lead): Promise<void>;
  activeLeads(tenant_id: string): Promise<Lead[]>; // not LOST/WON — candidates for follow-up
}

const TERMINAL: Lead["state"][] = ["LOST"];

export function makeLeadStore(): LeadStore & { _all(): Lead[] } {
  const rows: Lead[] = [];
  return {
    async getByContact(tenant_id, contact_external_id) {
      return rows.find((l) => l.tenant_id === tenant_id && l.contact_external_id === contact_external_id) ?? null;
    },
    async insert(lead) {
      rows.push(structuredClone(lead));
    },
    async update(lead) {
      const i = rows.findIndex((l) => l.id === lead.id);
      if (i >= 0) rows[i] = structuredClone(lead);
    },
    async activeLeads(tenant_id) {
      return rows.filter((l) => l.tenant_id === tenant_id && !TERMINAL.includes(l.state)).map((l) => structuredClone(l));
    },
    _all() {
      return rows;
    },
  };
}
