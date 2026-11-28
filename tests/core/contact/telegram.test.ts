import "@/core/contact/normalizers/telegram";
import { normalize } from "@/core/contact/normalizer";
import { expect, test } from "vitest";

const update = {
  update_id: 900001,
  message: {
    message_id: 12,
    from: { id: 111222333, first_name: "Salih", last_name: "Kayhan", username: "skyhan" },
    chat: { id: 111222333, type: "private" },
    date: 1751800000,
    text: "Hoi, kan ik langskomen?",
  },
};

test("telegram update normalizes into a canonical ContactEvent", () => {
  const e = normalize("telegram", update, "t1");
  expect(e.channel).toBe("telegram");
  expect(e.direction).toBe("inbound");
  expect(e.contact.external_id).toBe("111222333"); // chat id = reply target
  expect(e.contact.handle).toBe("skyhan");
  expect(e.contact.name).toBe("Salih Kayhan");
  expect(e.thread_id).toBe("telegram:111222333");
  expect(e.payload.text).toBe("Hoi, kan ik langskomen?");
});
