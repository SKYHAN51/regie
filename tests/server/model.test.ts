// @vitest-environment node
import { expect, test } from "vitest";
import { openaiModel } from "@/server/model";

// 2026-12-01 cost guards: the Anthropic call capped its output at 1024 tokens, the OpenAI call did not.
test("the OpenAI call caps its output at 1024 tokens, like the Anthropic one", async () => {
  let params: Record<string, unknown> = {};
  const client = {
    chat: {
      completions: {
        create: async (p: Record<string, unknown>) => {
          params = p;
          return { choices: [{ message: { content: " {} " } }] };
        },
      },
    },
  };
  const out = await openaiModel("gpt-4o", client as never).complete({ system: "s", user: "u" });
  expect(params.max_completion_tokens).toBe(1024);
  expect(out).toBe("{}");
});
