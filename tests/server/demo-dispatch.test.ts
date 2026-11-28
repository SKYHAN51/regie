import { noopWebDispatch } from "@/server/demo-dispatch";
import { ledger, makeLedger } from "@/core/ledger/ledger";
import { expect, test } from "vitest";

test("writes a real execute ledger entry without calling any external service", async () => {
  const { db } = makeLedger();
  await noopWebDispatch(
    { tenant_id: "t1", ledger_seq: 3, channel: "web_form", target: "session-a", payload: { text: "hoi" } },
    db,
  );
  const entries = await ledger.getForTenant(db, "t1");
  expect(entries).toHaveLength(1);
  expect(entries[0].action_type).toBe("execute");
  expect(entries[0].actor).toBe("n8n");
  expect((entries[0].output as { provider_ref: string }).provider_ref).toBe("demo-noop");
});
