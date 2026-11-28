import type { GateAction, TrustLevel } from "./types";

export interface GatedDecision {
  action_type: GateAction;
  approved: boolean;
}

const PROMOTE_RATE = 0.9;
const PROMOTE_MIN_SAMPLES = 8;
const DEMOTE_WINDOW = 10;
const DEMOTE_REJECTIONS = 3;

/**
 * Trust graduation (spec §4.7). Over the last 20 gated decisions for an action
 * type: ≥90% approval over ≥8 samples → propose +1 (cap 3). A rejection spike
 * (≥3 in the last 10) → propose -1 (floor 0). Demotion is checked first.
 * Proposals are NEVER auto-applied — the owner confirms with one tap.
 */
export function evaluateGraduation(
  history: GatedDecision[],
  actionType: GateAction,
  currentLevel: TrustLevel,
): { propose: TrustLevel | null; reason: string } {
  const filtered = history.filter((h) => h.action_type === actionType);

  const last10 = filtered.slice(-DEMOTE_WINDOW);
  const rejections = last10.filter((h) => !h.approved).length;
  if (rejections >= DEMOTE_REJECTIONS) {
    const proposed = Math.max(currentLevel - 1, 0) as TrustLevel;
    if (proposed !== currentLevel) {
      return { propose: proposed, reason: `${rejections} afwijzingen in laatste ${last10.length}. Voorstel: autonomie verlagen` };
    }
  }

  const last20 = filtered.slice(-20);
  if (last20.length >= PROMOTE_MIN_SAMPLES) {
    const rate = last20.filter((h) => h.approved).length / last20.length;
    if (rate >= PROMOTE_RATE) {
      const proposed = Math.min(currentLevel + 1, 3) as TrustLevel;
      if (proposed !== currentLevel) {
        return { propose: proposed, reason: `${Math.round(rate * 100)}% goedgekeurd over ${last20.length}. Voorstel: autonomie verhogen` };
      }
    }
  }

  return { propose: null, reason: "geen wijziging" };
}
