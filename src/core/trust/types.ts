// Trust ladder types (spec §4.7). The trust/gate action space is the brain's
// GATEABLE intents — distinct from the ledger's ActionType. Autonomy is earned
// per gate-action, like a real hire's probation ("proeftijd").
export type TrustLevel = 0 | 1 | 2 | 3;
// 0 = draft-only        (human approves every time)
// 1 = auto-after-delay  (auto unless human vetoes within N minutes)
// 2 = autonomous        (auto, fully logged)
// 3 = proactive         (autonomous AND may self-initiate, e.g. reactivation)

export type GateAction =
  | "respond"
  | "schedule_followup"
  | "propose_booking"
  | "reactivate"
  | "escalate";

export interface TrustState {
  levels: Partial<Record<GateAction, TrustLevel>>;
}
