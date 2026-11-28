import { ingest } from "@/core/ingest/ingest";
import { makeLedger } from "@/core/ledger/ledger";
import { makeLeadStore } from "@/core/lead/store";
import { expect, test } from "vitest";

const waBody = {
  from: "31640001122",
  profile: { name: "Jan" },
  text: { body: "Hallo, is er plek morgen?" },
  timestamp: "1751800000",
};

test("ingest produces one observe entry and a NEW lead", async () => {
  const { db, ledger } = makeLedger();
  const store = makeLeadStore();
  const { event, lead } = await ingest("whatsapp", waBody, "t1", { db, store });

  expect(event.channel).toBe("whatsapp");
  const entries = await ledger.getForTenant(db, "t1");
  expect(entries).toHaveLength(1);
  expect(entries[0].action_type).toBe("observe");
  expect(lead.state).toBe("NEW");
  expect(store._all()).toHaveLength(1);
});

test("second inbound from same contact does not create a duplicate lead", async () => {
  const { db, ledger } = makeLedger();
  const store = makeLeadStore();
  await ingest("whatsapp", waBody, "t1", { db, store });
  await ingest("whatsapp", { ...waBody, text: { body: "Nog steeds?" } }, "t1", { db, store });
  expect(store._all()).toHaveLength(1);
  expect(await ledger.getForTenant(db, "t1")).toHaveLength(2); // two observes, one lead
});
