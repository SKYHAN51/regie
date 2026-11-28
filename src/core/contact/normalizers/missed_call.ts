import { randomUUID } from "node:crypto";
import { registerNormalizer } from "../normalizer";
import type { ContactEvent } from "../types";

interface MissedCallRaw {
  phone: string;
  name?: string;
  duration_s?: number;
  timestamp?: string;
}

registerNormalizer("missed_call", (raw, tenant_id): ContactEvent => {
  const r = raw as MissedCallRaw;
  const id = randomUUID();
  const occurred_at = r.timestamp
    ? new Date(Number(r.timestamp) * 1000).toISOString()
    : new Date().toISOString();
  return {
    id,
    tenant_id,
    occurred_at,
    received_at: new Date().toISOString(),
    channel: "missed_call",
    direction: "inbound",
    contact: { external_id: r.phone, phone: r.phone, name: r.name },
    thread_id: `missed_call:${r.phone}`,
    payload: { call_meta: { duration_s: r.duration_s, answered: false } },
    raw_ref: `raw:${id}`,
  };
});
