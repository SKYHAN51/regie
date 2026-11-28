import { randomUUID } from "node:crypto";
import { normalize } from "@/core/contact/normalizer";
import "@/core/contact/normalizers/whatsapp";
import "@/core/contact/normalizers/telegram";
import "@/core/contact/normalizers/missed_call";
import "@/core/contact/normalizers/web_form";
import { digest } from "@/core/ledger/hash";
import { ledger, type LedgerDB } from "@/core/ledger/ledger";
import type { ContactEvent } from "@/core/contact/types";
import type { Lead } from "@/core/lead/types";
import type { LeadStore } from "@/core/lead/store";

export interface IngestDeps {
  db: LedgerDB;
  store: LeadStore;
}

// Ingest a raw provider payload: normalize → write an `observe` ledger entry →
// upsert the Lead (new contacts start in NEW). Returns the event + lead so the
// caller can enqueue the lead for the brain.
export async function ingest(
  channel: string,
  raw: unknown,
  tenant_id: string,
  deps: IngestDeps,
): Promise<{ event: ContactEvent; lead: Lead }> {
  const event = normalize(channel, raw, tenant_id);

  await ledger.append(deps.db, {
    tenant_id,
    actor: "system",
    action_type: "observe",
    subject_ref: { contact_event_id: event.id },
    input_digest: digest(raw),
    output: event,
  });

  const nowIso = new Date().toISOString();
  let lead = await deps.store.getByContact(tenant_id, event.contact.external_id);
  if (!lead) {
    lead = {
      id: randomUUID(),
      tenant_id,
      contact_external_id: event.contact.external_id,
      state: "NEW",
      channel_first_seen: event.channel,
      created_at: nowIso,
      updated_at: nowIso,
    };
    await deps.store.insert(lead);
  } else {
    // The lead replied → reset its silence clock so the follow-up engine leaves
    // it alone (it's engaged again).
    lead = { ...lead, updated_at: nowIso };
    await deps.store.update(lead);
  }

  return { event, lead };
}
