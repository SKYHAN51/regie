import type { GateAction, TrustState } from "../trust/types";

export const AUTONOMOUS_THRESHOLD = 2;
const DEFAULT_MIN_CONFIDENCE = 0.7;

export interface GatePolicy {
  min_confidence: Record<string, number>;
  always_gate: string[];
}

// Human-gate formula (spec §4.6): gate if trust below autonomous, OR confidence
// below the action's min, OR the action is always-gated. Missing trust level
// defaults to 0 (draft-only); missing min_confidence defaults to 0.7.
export function requiresHumanGate(
  actionType: GateAction,
  trust: TrustState,
  confidence: number,
  policy: GatePolicy,
): boolean {
  const level = trust.levels[actionType] ?? 0;
  const min = policy.min_confidence[actionType] ?? DEFAULT_MIN_CONFIDENCE;
  return level < AUTONOMOUS_THRESHOLD || confidence < min || policy.always_gate.includes(actionType);
}
