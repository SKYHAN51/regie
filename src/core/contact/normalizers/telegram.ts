import { randomUUID } from "node:crypto";
import { registerNormalizer } from "../normalizer";
import type { ContactEvent } from "../types";

// Telegram Bot API "Update" payload (the shape a getUpdates / webhook delivers).
// We use the chat id as the reply target (external_id) — that's what n8n's
// sendMessage needs — and the username as a human-readable handle.
interface TelegramUpdate {
  update_id?: number;
  message?: {
    message_id?: number;
    from?: { id?: number; first_name?: string; last_name?: string; username?: string };
    chat?: { id?: number; type?: string };
    date?: number; // unix seconds
    text?: string;
  };
}

registerNormalizer("telegram", (raw, tenant_id): ContactEvent => {
  const u = raw as TelegramUpdate;
  const msg = u.message ?? {};
  const chatId = msg.chat?.id ?? msg.from?.id;
  const external_id = String(chatId ?? "");
  const name = [msg.from?.first_name, msg.from?.last_name].filter(Boolean).join(" ") || undefined;
  const id = randomUUID();
  return {
    id,
    tenant_id,
    occurred_at: msg.date ? new Date(msg.date * 1000).toISOString() : new Date().toISOString(),
    received_at: new Date().toISOString(),
    channel: "telegram",
    direction: "inbound",
    contact: { external_id, name, handle: msg.from?.username },
    thread_id: `telegram:${external_id}`,
    payload: { text: msg.text },
    raw_ref: `raw:${id}`,
  };
});
