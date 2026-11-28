import { route } from "@/core/brain/router";
import { expect, test } from "vitest";

test("decide and draft go to the frontier tier", () => {
  expect(route("decide")).toBe("frontier");
  expect(route("draft")).toBe("frontier");
});

test("routing sub-tasks go to the cheap tier", () => {
  expect(route("classify")).toBe("cheap");
  expect(route("detect_language")).toBe("cheap");
  expect(route("spam_check")).toBe("cheap");
});
