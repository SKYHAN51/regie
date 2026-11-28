import { randomUUID } from "node:crypto";
import { registerNormalizer } from "../normalizer";
import type { ContactEvent } from "../types";

interface WhatsAppRaw {
  from: string;
  profile?: { name?: string };
  text?: { body?: string };
  timestamp?: string; // unix seconds as string (WhatsApp Cloud API)
}

registerNormalizer("whatsapp", (raw, tenant_id): ContactEvent => {
  const r = raw as WhatsAppRaw;
  const id = randomUUID();
  const occurred_at = r.timestamp
    ? new Date(Number(r.timestamp) * 1000).toISOString()
    : new Date().toISOString();
  return {
    id,
    tenant_id,
    occurred_at,
    received_at: new Date().toISOString(),
    channel: "whatsapp",
    direction: "inbound",
    contact: { external_id: r.from, phone: r.from, name: r.profile?.name },
    thread_id: `whatsapp:${r.from}`,
    payload: { text: r.text?.body },
    raw_ref: `raw:${id}`,
  };
});
