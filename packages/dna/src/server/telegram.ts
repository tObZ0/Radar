import { dnaConfig } from "./config";
import { DeliveryError } from "./webhook";

export const TELEGRAM_API = "https://api.telegram.org";
/** Numeric chat id (users, groups: negative, channels: -100…) or a public @channel username. */
export const TELEGRAM_CHAT_RE = /^(-?\d{1,20}|@[A-Za-z][A-Za-z0-9_]{4,31})$/;
const MAX_TEXT = 4096;

export const telegramConfigured = () => Boolean(dnaConfig().DNA_TELEGRAM_BOT_TOKEN);

/**
 * Send a plain-text message (no parse_mode, so no markup escaping is needed
 * and user-controlled text cannot inject formatting or links). The bot token
 * is never included in error messages.
 */
export async function sendTelegram(chatId: string, text: string): Promise<void> {
  const token = dnaConfig().DNA_TELEGRAM_BOT_TOKEN;
  if (!token) throw new DeliveryError("Telegram delivery is not configured on this server (DNA_TELEGRAM_BOT_TOKEN)", true);
  if (!TELEGRAM_CHAT_RE.test(chatId)) throw new DeliveryError("Invalid Telegram chat id", true);
  let res: Response;
  try {
    res = await fetch(`${TELEGRAM_API}/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text: text.length > MAX_TEXT ? text.slice(0, MAX_TEXT - 1) + "…" : text, disable_web_page_preview: true }),
      signal: AbortSignal.timeout(10_000),
    });
  } catch (e) {
    throw new DeliveryError(`Telegram request failed: ${(e as Error).name === "TimeoutError" ? "timed out" : "network error"}`);
  }
  const body = (await res.json().catch(() => ({}))) as { ok?: boolean; description?: string };
  if (res.ok && body.ok) return;
  const desc = (body.description ?? "").replace(token, "***").slice(0, 200);
  // 429 and 5xx are transient; 400 (chat not found), 401 (bad token) and 403 (bot blocked) are not.
  const retryable = res.status === 429 || res.status >= 500;
  throw new DeliveryError(`Telegram responded ${res.status}${desc ? `: ${desc}` : ""}`, !retryable);
}
