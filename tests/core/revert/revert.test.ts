import { revertExecute, RevertError } from "@/core/revert/revert";
import { logHalt } from "@/core/tenant/halt";
import { ledger, makeLedger } from "@/core/ledger/ledger";
import { expect, test, vi } from "vitest";

async function seedExecute(db: Parameters<typeof ledger.append>[0]) {
  await ledger.append(db, {
    tenant_id: "t1", actor: "n8n", action_type: "execute",
    subject_ref: { ledger_seq: 1 }, input_digest: "d",
    output: { channel: "whatsapp", target: "31640001122", ok: true, provider_ref: "wamid.X" },
  });
}

test("revert writes a revert entry (append-only, actor human)", async () => {
  const { db } = makeLedger();
  await seedExecute(db);

  const { revert, dispatched } = await revertExecute(
    { tenant_id: "t1", ledger_seq: 1, human_id: "salih", reason: "verkeerde lead" },
    { db, dispatchFn: vi.fn(async () => {}) },
  );

  expect(revert.action_type).toBe("revert");
  expect(revert.actor).toBe("human");
  expect(revert.subject_ref.ledger_seq).toBe(1);
  expect(dispatched).toBe(false); // no correction supplied
});

test("revert with a correction dispatches a compensating message", async () => {
  const { db } = makeLedger();
  await seedExecute(db);
  const dispatchFn = vi.fn(async () => {});

  const { dispatched } = await revertExecute(
    { tenant_id: "t1", ledger_seq: 1, human_id: "salih", reason: "fout", correction: "Excuus, negeer dit bericht." },
    { db, dispatchFn },
  );

  expect(dispatched).toBe(true);
  const intent = (dispatchFn.mock.calls[0] as unknown as [{ target: string; payload: { goal?: string; text?: string } }])[0];
  expect(intent.target).toBe("31640001122");
  expect(intent.payload.goal).toBe("revert");
});

test("an entry cannot be reverted twice", async () => {
  const { db } = makeLedger();
  await seedExecute(db);
  const deps = { db, dispatchFn: vi.fn(async () => {}) };
  await revertExecute({ tenant_id: "t1", ledger_seq: 1, human_id: "salih", reason: "x" }, deps);

  await expect(
    revertExecute({ tenant_id: "t1", ledger_seq: 1, human_id: "salih", reason: "x" }, deps),
  ).rejects.toBeInstanceOf(RevertError);
});

test("logHalt records a receipted, human-attributed status change", async () => {
  const { db } = makeLedger();
  const entry = await logHalt(db, { tenant_id: "t1", paused: true, human_id: "salih" });
  expect(entry.action_type).toBe("state_change");
  expect(entry.actor).toBe("human");
  expect((entry.output as { tenant_status: string }).tenant_status).toBe("paused");
});
