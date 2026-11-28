import { requiresHumanGate } from "../gate/gate";
import type { GateAction } from "../trust/types";
import { buildPrompt } from "./prompt";
import {
  DecideParseError,
  ModelDecisionSchema,
  type DecideRequest,
  type DecideResponse,
  type ModelClient,
} from "./types";

// The stateless decision service (spec §4.5). Calls the frontier model with the
// assembled prompt, validates the JSON, computes requires_human_gate via the
// gate formula, and returns. NO side effects, NO DB writes — the caller logs.
export async function decide(req: DecideRequest, model: ModelClient): Promise<DecideResponse> {
  const { system, user } = buildPrompt(req);
  const raw = await model.complete({ system, user });

  let parsed;
  try {
    parsed = ModelDecisionSchema.parse(JSON.parse(raw));
  } catch (e) {
    throw new DecideParseError(`Brain returned invalid decision JSON: ${(e as Error).message}`);
  }

  const requires_human_gate =
    parsed.intent === "do_nothing"
      ? false
      : requiresHumanGate(parsed.intent as GateAction, req.trust_state, parsed.confidence, req.bundle.policy);

  return {
    intent: parsed.intent,
    draft: parsed.draft ?? null,
    confidence: parsed.confidence,
    rationale: parsed.rationale,
    requires_human_gate,
    suggested_send_at: parsed.suggested_send_at ?? null,
    state_transition: parsed.state_transition ?? null,
  };
}
