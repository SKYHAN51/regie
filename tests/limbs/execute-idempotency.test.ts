import { dispatch, DispatchError, handleN8nCallback, type ExecuteIntent } from "@/limbs/execute";
import { resolveGate } from "@/core/gate/resolve";
import { ledger, makeLedger } from "@/core/ledger/ledger";
import { describe, expect, test, vi } from "vitest";

// Phase 3 (spec 4.7): exactly one execute record per intent, and a failed send is never reported as sent.

const intent: ExecuteIntent = { tenant_id: "t1", ledger_seq: 4, channel: "whatsapp", target: "31640001122", payload: { text: "Hoi" } };

const deps = (fetch: unknown, secret = "s3cret") =>
  ({ fetch: fetch as typeof globalThis.fetch, webhookBase: "https://n8n.test", secret });

describe("dispatch", () => {
  test("sends an idempotency key derived from the intent", async () => {
    const fetch = vi.fn(async () => new Response("{}", { status: 200 }));
    await dispatch(intent, deps(fetch));
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://n8n.test/execute");
    expect((init.headers as Record<string, string>)["idempotency-key"]).toBe("t1:4");
    expect(JSON.parse(init.body as string)).toMatchObject({ idempotency_key: "t1:4" });
  });

  // Phase 3 (spec 4.9): n8n's execute webhook only acts for a caller that knows the dispatch secret.
  test("sends the dispatch secret as x-regie-dispatch-key", async () => {
    const fetch = vi.fn(async () => new Response("{}", { status: 200 }));
    await dispatch(intent, deps(fetch));
    const [, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect((init.headers as Record<string, string>)["x-regie-dispatch-key"]).toBe("s3cret");
  });

  test("refuses without a secret and never calls n8n", async () => {
    const fetch = vi.fn(async () => new Response("{}", { status: 200 }));
    await expect(dispatch(intent, deps(fetch, ""))).rejects.toThrow(DispatchError);
    expect(fetch).not.toHaveBeenCalled();
  });

  test("throws on a non-2xx answer and on a network error", async () => {
    const bad = vi.fn(async () => new Response("nope", { status: 500 }));
    await expect(dispatch(intent, deps(bad))).rejects.toThrow(DispatchError);
    const down = vi.fn(async () => { throw new TypeError("fetch failed"); });
    await expect(dispatch(intent, deps(down))).rejects.toThrow(DispatchError);
  });
});

describe("resolveGate with a failing send", () => {
  test("keeps the approval on the record but reports dispatched: false with the error", async () => {
    const { db } = makeLedger();
    await ledger.append(db, { tenant_id: "t1", actor: "ai_brain", action_type: "gate_request", subject_ref: {}, input_digest: "d", output: { execute: intent } });
    const res = await resolveGate({ tenant_id: "t1", ledger_seq: 1, decision: "approve", human_id: "operator" },
      { db, dispatchFn: async () => { throw new DispatchError("n8n answered 500"); } });
    expect(res).toMatchObject({ dispatched: false, error: "n8n answered 500", gate: { action_type: "gate_approve" } });
  });
});

describe("handleN8nCallback", () => {
  const callback = { tenant_id: "t1", ledger_seq: 4, channel: "whatsapp", target: "31640001122", ok: true, provider_ref: "wamid.1" };

  test("a repeated callback returns the existing execute entry instead of writing a second", async () => {
    const { db } = makeLedger();
    const first = await handleN8nCallback(callback, db);
    const again = await handleN8nCallback({ ...callback, provider_ref: "wamid.2" }, db);
    expect(again.seq).toBe(first.seq);
    expect((await db.allForTenant("t1")).filter((e) => e.action_type === "execute")).toHaveLength(1);
  });

  test("a callback during a halt is still recorded, and marked as such", async () => {
    const { db } = makeLedger();
    const e = await handleN8nCallback(callback, db, { duringHalt: true });
    expect(e.output).toMatchObject({ ok: true, during_halt: true });
  });
});

describe("emitDecision with a failing send", () => {
  test("an auto-dispatch that fails is reported as dispatch_failed and does not throw (a sweep keeps going)", async () => {
    const { emitDecision } = await import("@/core/brain/emit");
    const { db } = makeLedger();
    const decision = { intent: "respond", requires_human_gate: false, draft: { channel: "whatsapp", text: "Hoi" } } as never;
    const outcome = await emitDecision(db, { tenant_id: "t1", decideSeq: 1, decision, channel: "whatsapp", target: "316" },
      async () => { throw new DispatchError("n8n answered 503"); });
    expect(outcome).toBe("dispatch_failed");
  });
});
