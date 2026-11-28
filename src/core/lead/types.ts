// Lead & state (spec §4.3). A Lead is a contact's journey toward recovered
// revenue. The state machine is pure and sector-agnostic — what DRIVES a
// transition differs per vertical, but that lives in playbooks (Plane 2), not here.
export type LeadState =
  | "NEW"        // inbound captured, not yet handled
  | "RESPONDED"  // first reply sent
  | "NURTURING"  // follow-up sequence active
  | "BOOKED"     // appointment / conversion secured
  | "WON"        // revenue realized → counts toward recovered revenue
  | "LOST"       // explicit no, or expired
  | "DORMANT";   // past customer, reactivation candidate

export interface Lead {
  id: string;
  tenant_id: string;
  contact_external_id: string;
  state: LeadState;
  channel_first_seen: string;
  value_estimate?: number; // for the recovered-revenue counter
  created_at: string;
  updated_at: string;
  dormant_since?: string;
}
