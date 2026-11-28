// Action Ledger types — the product's constitution (spec §4.4).
// Append-only, hash-chained. The control room is a pure projection of this.

export type ActionType =
  | "observe"        // a ContactEvent was ingested
  | "decide"         // brain produced a decision
  | "draft"          // a message/action was drafted
  | "gate_request"   // an action awaits human approval
  | "gate_approve"
  | "gate_reject"
  | "execute"        // n8n performed a real-world action
  | "state_change"   // lead state transition
  | "revert";        // an action was undone

export type Actor = "system" | "ai_brain" | "human" | "n8n";

export interface SubjectRef {
  lead_id?: string;
  contact_event_id?: string;
  ledger_seq?: number; // e.g. a revert points at the reverted entry
}

export interface LedgerEntry {
  seq: number;         // monotonic PER tenant (a gap = tampering)
  id: string;
  tenant_id: string;
  ts: string;
  actor: Actor;
  action_type: ActionType;
  subject_ref: SubjectRef;
  input_digest: string; // sha256 of the canonical inputs the actor saw
  output: unknown;      // decision/draft/execution result
  rationale?: string;   // plain-language "why" — the glass box
  confidence?: number;  // 0..1 (brain)
  model_used?: string;  // which model produced this
  human_id?: string;    // for gate_* and human overrides
  prev_hash: string;
  hash: string;
  hash_v?: 1 | 2;       // hash format: 2 since Phase 3 (round-trip safe); absent or 1 = written before it
}

// The fields a caller provides to append(); seq/prev_hash/hash/id/ts/hash_v are computed.
export type NewLedgerEntry = Omit<LedgerEntry, "seq" | "prev_hash" | "hash" | "id" | "ts" | "hash_v">;
