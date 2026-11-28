import { decide } from "@/core/brain/decide";
import type { DecideRequest, ModelClient } from "@/core/brain/types";
import { expect, test } from "vitest";

const mockModel: ModelClient = {
  complete: async () =>
    JSON.stringify({
      intent: "respond",
      draft: { channel: "whatsapp", text: "Hoi Jan! Morgen 14:00 is vrij, zal ik het voor je vastzetten?" },
      confidence: 0.82,
      rationale: "Inbound vraag over beschikbaarheid; direct antwoord met concreet slot.",
      suggested_send_at: null,
      state_transition: "RESPONDED",
    }),
};

function req(overrides: Partial<DecideRequest> = {}): DecideRequest {
  return {
    tenant_id: "t1",
    lead: {
      id: "l1", tenant_id: "t1", contact_external_id: "31640001122",
      state: "NEW", channel_first_seen: "whatsapp", created_at: "", updated_at: "",
    },
    recent_events: [],
    bundle: { policy: { min_confidence: { respond: 0.5 }, always_gate: [] } } as unknown as DecideRequest["bundle"],
    trust_state: { levels: { respond: 2 } },
    now: "2026-07-06T10:00:00Z",
    ...overrides,
  };
}

test("decide returns a validated DecideResponse and computes the gate (no gate when trusted+confident)", async () => {
  const res = await decide(req(), mockModel);
  expect(res.intent).toBe("respond");
  expect(res.confidence).toBeGreaterThan(0.8);
  expect(res.requires_human_gate).toBe(false);
  expect(res.draft?.text).toContain("Morgen");
});

test("decide gates when trust below autonomous", async () => {
  const res = await decide(req({ trust_state: { levels: { respond: 0 } } }), mockModel);
  expect(res.requires_human_gate).toBe(true);
});

test("decide throws on invalid model JSON", async () => {
  const bad: ModelClient = { complete: async () => "not json" };
  await expect(decide(req(), bad)).rejects.toThrow();
});

test("decide tolerates a stray state_transition (degrades to null, keeps the decision)", async () => {
  // Real models sometimes emit an empty string / off-enum value here.
  const sloppy: ModelClient = {
    complete: async () =>
      JSON.stringify({
        intent: "respond",
        draft: { channel: "telegram", text: "Hoi!" },
        confidence: 0.8,
        rationale: "ok",
        state_transition: "", // invalid — must not blow up the whole decision
      }),
  };
  const res = await decide(req(), sloppy);
  expect(res.intent).toBe("respond");
  expect(res.state_transition).toBeNull();
});
