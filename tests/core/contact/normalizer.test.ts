import { normalize } from "@/core/contact/normalizer";
import "@/core/contact/normalizers/whatsapp";
import "@/core/contact/normalizers/missed_call";
import "@/core/contact/normalizers/web_form";
import { expect, test } from "vitest";

test("whatsapp raw payload normalizes to ContactEvent", () => {
  const raw = {
    from: "31640001122",
    profile: { name: "Jan" },
    text: { body: "Hallo, is er plek morgen?" },
    timestamp: "1751800000",
  };
  const ev = normalize("whatsapp", raw, "t1");
  expect(ev.channel).toBe("whatsapp");
  expect(ev.direction).toBe("inbound");
  expect(ev.contact.phone).toBe("31640001122");
  expect(ev.contact.name).toBe("Jan");
  expect(ev.payload.text).toBe("Hallo, is er plek morgen?");
  expect(ev.thread_id).toBe("whatsapp:31640001122");
  expect(ev.tenant_id).toBe("t1");
});

test("missed_call raw payload normalizes to ContactEvent", () => {
  const raw = { phone: "31640009988", duration_s: 0, name: "Ayşe" };
  const ev = normalize("missed_call", raw, "t1");
  expect(ev.channel).toBe("missed_call");
  expect(ev.direction).toBe("inbound");
  expect(ev.contact.phone).toBe("31640009988");
  expect(ev.payload.call_meta?.answered).toBe(false);
  expect(ev.thread_id).toBe("missed_call:31640009988");
});

test("web_form raw payload normalizes to ContactEvent", () => {
  const raw = { session_id: "sess-123", text: "Wat is Regie?" };
  const ev = normalize("web_form", raw, "t1");
  expect(ev.channel).toBe("web_form");
  expect(ev.direction).toBe("inbound");
  expect(ev.contact.external_id).toBe("sess-123");
  expect(ev.payload.text).toBe("Wat is Regie?");
  expect(ev.thread_id).toBe("web_form:sess-123");
  expect(ev.tenant_id).toBe("t1");
});

test("unknown channel throws", () => {
  expect(() => normalize("carrier_pigeon", {}, "t1")).toThrow();
});
