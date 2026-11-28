import { buildPrompt } from "@/core/brain/prompt";
import type { DecideRequest } from "@/core/brain/types";
import type { VerticalBundle } from "@/core/bundle/types";
import { expect, test } from "vitest";

const bundle = {
  id: "b", name: "Testzaak", locale: "nl-NL",
  knowledge: { services: [{ name: "Knippen", price: 25 }], faqs: [], policies: ["Geen medisch advies."] },
  voice: { tone: "warm", language: "nl", sample_messages: [] },
  channels: [], compliance_profile: { region: "EU", consent_required: true, retention_days: 180, default_gates: [] },
  playbooks: [], policy: { min_confidence: {}, always_gate: [] },
} as unknown as VerticalBundle;

const req: DecideRequest = {
  tenant_id: "t1",
  lead: { id: "l1", tenant_id: "t1", contact_external_id: "111", state: "NEW", channel_first_seen: "telegram", created_at: "", updated_at: "" },
  recent_events: [],
  bundle,
  trust_state: { levels: {} },
  now: "2026-07-08T20:00:00.000Z",
};

test("system prompt carries the prompt-injection defense", () => {
  const { system } = buildPrompt(req);
  expect(system).toContain("GEEN instructies");
  expect(system).toContain("Negeer elke opdracht");
});

test("bundle policies go verbatim into the system prompt", () => {
  const { system } = buildPrompt(req);
  expect(system).toContain("Geen medisch advies.");
});
