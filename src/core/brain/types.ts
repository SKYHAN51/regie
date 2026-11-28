import { z } from "zod";
import type { Lead, LeadState } from "../lead/types";
import type { ContactEvent } from "../contact/types";
import type { VerticalBundle } from "../bundle/types";
import type { TrustState } from "../trust/types";

// Decision service contract (spec §4.5). The brain is STATELESS and
// side-effect-free: it proposes; the gate + n8n dispose.
export type Intent =
  | "respond"
  | "schedule_followup"
  | "propose_booking"
  | "reactivate"
  | "escalate"
  | "do_nothing";

export interface DecideRequest {
  tenant_id: string;
  lead: Lead;
  recent_events: ContactEvent[];
  bundle: VerticalBundle;
  trust_state: TrustState;
  now: string;
  situation?: string; // optional context hint (e.g. a follow-up after silence)
}

export interface DecideResponse {
  intent: Intent;
  draft?: { channel: string; text: string } | null;
  confidence: number;
  rationale: string;
  requires_human_gate: boolean; // COMPUTED by decide(), not returned by the model
  suggested_send_at?: string | null;
  state_transition?: LeadState | null;
}

// What the model is asked to return (requires_human_gate is added afterward).
// The optional fields carry `.catch(null)` so a stray/invalid value the model
// improvises (e.g. an empty-string state_transition) degrades to null instead of
// throwing away the whole decision — real models aren't perfectly schema-obedient.
export const ModelDecisionSchema = z.object({
  intent: z.enum([
    "respond", "schedule_followup", "propose_booking", "reactivate", "escalate", "do_nothing",
  ]),
  draft: z.object({ channel: z.string(), text: z.string() }).nullish().catch(null),
  confidence: z.coerce.number().catch(0.5),
  rationale: z.string().catch(""),
  suggested_send_at: z.string().nullish().catch(null),
  state_transition: z
    .enum(["NEW", "RESPONDED", "NURTURING", "BOOKED", "WON", "LOST", "DORMANT"])
    .nullish()
    .catch(null),
});

export interface ModelClient {
  complete(input: { system: string; user: string }): Promise<string>;
}

export class DecideParseError extends Error {}
