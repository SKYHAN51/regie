// @vitest-environment node
import { expect, test } from "vitest";
import { POST as message } from "@/app/api/demo/message/route";
import { POST as approve } from "@/app/api/demo/approve/route";

// 2026-12-01 cost guards: both public demo routes refuse a session id that is not a UUID with a 400,
// before the rate limit, the tenant lookup or any write. No env is set here, so reaching any of those
// would throw instead of answering 400.
const post = (body: unknown) =>
  new Request("http://localhost/api/demo", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

test("the message route refuses a long session id before anything else", async () => {
  const res = await message(post({ session_id: "x".repeat(100_000), text: "hoi" }));
  expect(res.status).toBe(400);
});

test("the approve route refuses a long session id before anything else", async () => {
  const res = await approve(post({ session_id: "x".repeat(100_000), ledger_seq: 1, decision: "approve" }));
  expect(res.status).toBe(400);
});
