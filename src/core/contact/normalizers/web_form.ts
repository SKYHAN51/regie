import { randomUUID } from "node:crypto";
import { registerNormalizer } from "../normalizer";
import type { ContactEvent } from "../types";

interface WebFormRaw {
  session_id: string;
  text: string;
}

// A visitor-typed message from the public glass-box demo page (spec §4.1).
// `session_id` is a browser-generated id, not a real phone/handle — it exists
// only to give each visitor their own isolated thread on the shared demo tenant.
registerNormalizer("web_form", (raw, tenant_id): ContactEvent => {
  const r = raw as WebFormRaw;
  const id = randomUUID();
  const nowIso = new Date().toISOString();
  return {
    id,
    tenant_id,
    occurred_at: nowIso,
    received_at: nowIso,
    channel: "web_form",
    direction: "inbound",
    contact: { external_id: r.session_id },
    thread_id: `web_form:${r.session_id}`,
    payload: { text: r.text },
    raw_ref: `raw:${id}`,
  };
});
