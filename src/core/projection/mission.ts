import type { LedgerEntry } from "@/core/ledger/types";
import type { LeadState } from "@/core/lead/types";

// Pure projection of the Action Ledger into Mission Control view-state (spec §7).
// The control room derives EVERYTHING from the ledger — no separate source of
// truth, so every number on screen traces back to a hash-chained entry (`bron:`).

export interface FeedItem {
  seq: number;
  ts: string;
  actor: LedgerEntry["actor"];
  action_type: LedgerEntry["action_type"];
  rationale?: string;
  lead_id?: string;
  confidence?: number;
}

export interface GateItem {
  seq: number;          // the gate_request entry to resolve
  ts: string;
  lead_id?: string;
  intent?: string;
  draft_text?: string;
  confidence?: number;
  rationale?: string;
}

export interface WonReceipt {
  lead_id: string;
  value: number;
  seq: number;          // the state_change→WON entry (the receipt anchor)
  ts: string;
}

export interface MissionState {
  recoveredRevenue: number;
  wonReceipts: WonReceipt[];
  feed: FeedItem[];               // newest first
  approvalQueue: GateItem[];      // open gate_requests, oldest first
  leadBoard: Record<LeadState, number>;
}

const LEAD_STATES: LeadState[] = [
  "NEW", "RESPONDED", "NURTURING", "BOOKED", "WON", "LOST", "DORMANT",
];

// Shape of a gate_request's output (written by the heartbeat).
interface GateRequestOutput {
  decision?: { intent?: string; draft?: { text?: string } | null; confidence?: number; rationale?: string };
}
// Shape of a state_change entry's output.
interface StateChangeOutput {
  to?: LeadState;
  value_estimate?: number;
}

export function projectMission(input: LedgerEntry[]): MissionState {
  const entries = [...input].sort((a, b) => a.seq - b.seq);

  // Which gate_requests have been resolved (approved OR rejected)?
  const resolvedGateSeqs = new Set<number>();
  for (const e of entries) {
    if ((e.action_type === "gate_approve" || e.action_type === "gate_reject") && e.subject_ref.ledger_seq != null) {
      resolvedGateSeqs.add(e.subject_ref.ledger_seq);
    }
  }

  const approvalQueue: GateItem[] = [];
  const wonReceipts: WonReceipt[] = [];
  const leadState = new Map<string, LeadState>();

  for (const e of entries) {
    if (e.subject_ref.lead_id && !leadState.has(e.subject_ref.lead_id)) {
      leadState.set(e.subject_ref.lead_id, "NEW"); // first sighting defaults to NEW
    }

    if (e.action_type === "gate_request" && !resolvedGateSeqs.has(e.seq)) {
      const out = (e.output ?? {}) as GateRequestOutput;
      approvalQueue.push({
        seq: e.seq,
        ts: e.ts,
        lead_id: e.subject_ref.lead_id,
        intent: out.decision?.intent,
        draft_text: out.decision?.draft?.text ?? undefined,
        confidence: out.decision?.confidence,
        rationale: out.decision?.rationale,
      });
    }

    if (e.action_type === "state_change") {
      const out = (e.output ?? {}) as StateChangeOutput;
      if (out.to && e.subject_ref.lead_id) leadState.set(e.subject_ref.lead_id, out.to);
      if (out.to === "WON" && e.subject_ref.lead_id) {
        wonReceipts.push({
          lead_id: e.subject_ref.lead_id,
          value: out.value_estimate ?? 0,
          seq: e.seq,
          ts: e.ts,
        });
      }
    }
  }

  const leadBoard = Object.fromEntries(LEAD_STATES.map((s) => [s, 0])) as Record<LeadState, number>;
  for (const s of leadState.values()) leadBoard[s] += 1;

  const feed: FeedItem[] = entries
    .map((e) => ({
      seq: e.seq,
      ts: e.ts,
      actor: e.actor,
      action_type: e.action_type,
      rationale: e.rationale,
      lead_id: e.subject_ref.lead_id,
      confidence: e.confidence,
    }))
    .reverse();

  return {
    recoveredRevenue: wonReceipts.reduce((sum, r) => sum + r.value, 0),
    wonReceipts,
    feed,
    approvalQueue,
    leadBoard,
  };
}
