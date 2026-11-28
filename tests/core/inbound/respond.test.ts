import { resolve } from "node:path";
import { respondToInbound } from "@/core/inbound/respond";
import { makeLedger, ledger } from "@/core/ledger/ledger";
import { loadBundle } from "@/core/bundle/loader";
import { normalize } from "@/core/contact/normalizer";
import "@/core/contact/normalizers/telegram";
import type { Lead } from "@/core/lead/types";
import type { ModelClient } from "@/core/brain/types";
import { expect, test, vi } from "vitest";

const bundle = loadBundle(resolve(__dirname, "../../../bundles/skyhan.yaml"));

const model: ModelClient = {
  async complete() {
    return JSON.stringify({
      intent: "respond",
      draft: { channel: "telegram", text: "Hoi! Vertel kort wat er blijft liggen." },
      confidence: 0.86,
      rationale: "Nieuwe inbound-lead, direct beantwoorden.",
    });
  },
};

function inbound() {
  const event = normalize("telegram", {
    message: { chat: { id: 555 }, from: { id: 555, first_name: "Lead" }, date: 1751800000, text: "Hoi, kan je iets automatiseren?" },
  }, "t1");
  const lead: Lead = {
    id: "lead-1", tenant_id: "t1", contact_external_id: event.contact.external_id,
    state: "NEW", channel_first_seen: "telegram", created_at: "", updated_at: "",
  };
  return { event, lead };
}

test("inbound at trust 0 logs a decide and a gate_request (no dispatch)", async () => {
  const { db } = makeLedger();
  const { event, lead } = inbound();
  const dispatchFn = vi.fn(async () => {});

  const { outcome } = await respondToInbound(
    { event, lead, bundle, trustState: { levels: { respond: 0 } } },
    { db, model, dispatchFn },
  );

  expect(outcome).toBe("gate");
  expect(dispatchFn).not.toHaveBeenCalled();
  const entries = await ledger.getForTenant(db, "t1");
  expect(entries.map((e) => e.action_type)).toEqual(["decide", "gate_request"]);
  // the gate_request carries the concrete intent, targeted at the telegram chat id
  const gate = entries[1].output as { execute: { target: string; channel: string } };
  expect(gate.execute.target).toBe("555");
  expect(gate.execute.channel).toBe("telegram");
});

test("inbound at trust 2 with confidence dispatches straight away", async () => {
  const { db } = makeLedger();
  const { event, lead } = inbound();
  const dispatchFn = vi.fn(async () => {});

  const { outcome } = await respondToInbound(
    { event, lead, bundle, trustState: { levels: { respond: 2 } } },
    { db, model, dispatchFn },
  );

  expect(outcome).toBe("dispatch");
  expect(dispatchFn).toHaveBeenCalledTimes(1);
});
