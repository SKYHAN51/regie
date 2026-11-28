// Contact-Event (spec §4.2) — the canonical normalized shape every channel
// collapses into. Downstream code (state machine, brain) ONLY ever sees this;
// it never sees a channel-specific payload. This is make-or-break piece #1 of
// the "few touches" promise.
export type Channel = "whatsapp" | "telegram" | "missed_call" | "web_form" | "email" | "instagram";
export type Direction = "inbound" | "outbound";

export interface ContactEvent {
  id: string;
  tenant_id: string;
  occurred_at: string;   // when it happened at the source
  received_at: string;   // when Regie ingested it
  channel: Channel;
  direction: Direction;
  contact: {
    external_id: string; // provider-stable id (phone, handle)
    phone?: string;
    name?: string;
    handle?: string;
  };
  thread_id: string;     // conversation grouping key
  payload: {
    text?: string;
    transcript?: string;
    form_fields?: Record<string, string>;
    call_meta?: { duration_s?: number; answered: boolean };
  };
  raw_ref: string;       // pointer to stored raw provider payload (provenance)
}
