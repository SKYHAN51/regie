import { env } from "@/config/env";

// Ping the founder on Telegram when something needs their attention (a draft
// awaiting approval). Best-effort: if unconfigured or the call fails, we swallow
// the error — a notification must NEVER break ingestion.
export async function notifyOwner(text: string): Promise<void> {
  const token = env("TELEGRAM_BOT_TOKEN");
  const chat = env("REGIE_OWNER_TELEGRAM_CHAT");
  if (!token || !chat) return;
  try {
    await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ chat_id: chat, text, disable_web_page_preview: true }),
    });
  } catch {
    // best-effort notification; ignore failures
  }
}
