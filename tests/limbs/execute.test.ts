import { dispatch, handleN8nCallback, type ExecuteIntent } from "@/limbs/execute";
import { makeLedger } from "@/core/ledger/ledger";
import { expect, test, vi } from "vitest";

const intent: ExecuteIntent = {
  tenant_id: "t1", ledger_seq: 3, channel: "whatsapp", target: "31640001122",
  payload: { text: "Hoi!", goal: "respond" },
};

test("dispatch posts the intent to the n8n execute webhook", async () => {
  const fetchMock = vi.fn(async () => new Response("ok"));
  await dispatch(intent, { fetch: fetchMock as unknown as typeof fetch, webhookBase: "https://n8n.example/regie", secret: "s3cret" });
  expect(fetchMock).toHaveBeenCalledTimes(1);
  const [url, opts] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
  expect(url).toBe("https://n8n.example/regie/execute");
  expect(JSON.parse(opts.body as string).target).toBe("31640001122");
});

test("n8n callback writes an execute ledger entry", async () => {
  const { db } = makeLedger();
  const entry = await handleN8nCallback(
    { tenant_id: "t1", ledger_seq: 3, channel: "whatsapp", target: "31640001122", ok: true, provider_ref: "wamid.X" },
    db,
  );
  expect(entry.action_type).toBe("execute");
  expect(entry.actor).toBe("n8n");
  expect(entry.subject_ref.ledger_seq).toBe(3);
});
