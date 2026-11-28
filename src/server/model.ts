import Anthropic from "@anthropic-ai/sdk";
import OpenAI from "openai";
import { env, requireEnv } from "@/config/env";
import { MODELS } from "@/config/models";
import type { ModelClient } from "@/core/brain/types";

// Real LLM-backed ModelClients behind the provider-agnostic ModelClient seam, so
// the core's decide() stays testable with mocks and the provider is swappable.
// Both return raw text that decide() parses as JSON.

export function anthropicModel(model: string = MODELS.frontier): ModelClient {
  const client = new Anthropic({ apiKey: requireEnv("ANTHROPIC_API_KEY") });
  return {
    async complete({ system, user }) {
      const res = await client.messages.create({
        model,
        max_tokens: 1024,
        temperature: 0.2,
        system,
        messages: [{ role: "user", content: user }],
      });
      return res.content
        .filter((b): b is Anthropic.TextBlock => b.type === "text")
        .map((b) => b.text)
        .join("")
        .trim();
    },
  };
}

export function openaiModel(
  model: string = env("REGIE_MODEL_FRONTIER") ?? "gpt-4o",
  client: Pick<OpenAI, "chat"> = new OpenAI({ apiKey: requireEnv("OPENAI_API_KEY") }),
): ModelClient {
  return {
    async complete({ system, user }) {
      const res = await client.chat.completions.create({
        model,
        // The same output cap as the Anthropic call, so one reply cannot run up the bill.
        max_completion_tokens: 1024,
        temperature: 0.2,
        // The system prompt instructs JSON-only output; json_object enforces it.
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
      });
      return res.choices[0]?.message?.content?.trim() ?? "";
    },
  };
}

// Picks the provider from REGIE_LLM_PROVIDER ("openai" | "anthropic"). Defaults to
// anthropic to match the spec's tiering, but a single env flip runs it on OpenAI.
export function defaultModel(): ModelClient {
  return (env("REGIE_LLM_PROVIDER") ?? "anthropic").toLowerCase() === "openai"
    ? openaiModel()
    : anthropicModel();
}
