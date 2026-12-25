import { randomUUID } from "node:crypto";
import { NEW_WINDOW_MS } from "../config";
import type { ChatMessage, Draft, Filter, Launch, Sort, Token } from "../types";
import { db, type Param } from "./db";

/* ---------- tokens ---------- */

type TokenRow = {
  id: string; slug: string; name: string; ticker: string; tagline: string; story: string; category: string;
  traits: string; personality: string; avatar_description: string; greeting: string; suggestions: string;
  sprite: string; avatar_source: string; address: string; is_example: number; featured: number; created_at: number;
};

const toToken = (r: TokenRow): Token => ({
  id: r.id, slug: r.slug, name: r.name, ticker: r.ticker, tagline: r.tagline, story: r.story,
  category: r.category as Token["category"], traits: JSON.parse(r.traits), personality: r.personality,
  avatarDescription: r.avatar_description, greeting: r.greeting, suggestions: JSON.parse(r.suggestions),
  sprite: JSON.parse(r.sprite), avatarSource: r.avatar_source as Token["avatarSource"], address: r.address,
  isExample: Number(r.is_example) === 1, featured: Number(r.featured) === 1, createdAt: Number(r.created_at),
});

export type TokenQuery = { q?: string; filter?: Filter; sort?: Sort; limit?: number };

export async function listTokens({ q = "", filter = "all", sort = "newest", limit = 24 }: TokenQuery) {
  const where = ["t.hidden = 0"];
  const params: Param[] = [];
  const term = q.trim().replace(/^\$/, "").toLowerCase().replace(/[\\%_]/g, (c) => `\\${c}`);
  if (term) {
    where.push("(LOWER(t.name) LIKE ? ESCAPE '\\' OR LOWER(t.ticker) LIKE ? ESCAPE '\\')");
    params.push(`%${term}%`, `%${term}%`);
  }
  if (filter === "new") {
    where.push("t.created_at > ?");
    params.push(Date.now() - NEW_WINDOW_MS);
  } else if (filter === "chatted") {
    where.push("c.n > 0");
  } else if (filter !== "all") {
    where.push("t.category = ?");
    params.push(filter);
  }
  const bySort = { newest: "t.created_at DESC", oldest: "t.created_at ASC", name: "LOWER(t.name) ASC" }[sort];
  const order = filter === "chatted" ? `c.n DESC, ${bySort}` : bySort;
  const rows = await (await db()).query<TokenRow>(
    `SELECT t.* FROM tokens t
     LEFT JOIN (SELECT token_id, COUNT(*) AS n FROM chat_messages WHERE role = 'user' AND token_id IS NOT NULL GROUP BY token_id) c
       ON c.token_id = t.id
     WHERE ${where.join(" AND ")} ORDER BY ${order}, t.id LIMIT ?`,
    [...params, limit + 1],
  );
  return { tokens: rows.slice(0, limit).map(toToken), hasMore: rows.length > limit };
}

export async function getToken(slug: string): Promise<Token | null> {
  const [row] = await (await db()).query<TokenRow>("SELECT * FROM tokens WHERE slug = ? AND hidden = 0", [slug]);
  return row ? toToken(row) : null;
}

export async function getFeatured(): Promise<Token | null> {
  const [row] = await (await db()).query<TokenRow>(
    "SELECT * FROM tokens WHERE featured = 1 AND hidden = 0 ORDER BY created_at DESC LIMIT 1");
  return row ? toToken(row) : null;
}

export async function addressTaken(address: string) {
  return (await (await db()).query("SELECT id FROM tokens WHERE LOWER(address) = ?", [address.toLowerCase()])).length > 0;
}

export const slugify = (name: string) =>
  name.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "token";

export async function publishDraft(draftId: string, sessionId: string, launch: Launch, address: string): Promise<string | null> {
  const d = await db();
  const base = slugify(launch.name);
  const taken = (await d.query("SELECT id FROM tokens WHERE slug = ?", [base])).length > 0;
  const slug = taken ? `${base}-${address.slice(2, 8).toLowerCase()}` : base;
  const rows = await d.query(
    `INSERT INTO tokens (id, slug, draft_id, name, ticker, tagline, story, category, traits, personality, avatar_description,
      greeting, suggestions, sprite, avatar_source, address, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING RETURNING id`,
    [randomUUID(), slug, draftId, launch.name, launch.ticker, launch.tagline, launch.story, launch.category,
      JSON.stringify(launch.traits), launch.personality, launch.avatarDescription, launch.greeting,
      JSON.stringify(launch.suggestions), JSON.stringify(launch.sprite), launch.avatarSource, address, Date.now()],
  );
  if (!rows.length) return null;
  await d.query("UPDATE drafts SET status = 'published', token_slug = ?, updated_at = ? WHERE id = ? AND session_id = ?",
    [slug, Date.now(), draftId, sessionId]);
  return slug;
}

/* ---------- drafts ---------- */

type DraftRow = { id: string; status: string; launch: string | null; variant: number; token_slug: string | null; updated_at: number };
export type StoredDraft = Draft & { variant: number };

const toDraft = (r: DraftRow): StoredDraft => ({
  id: r.id, status: r.status as Draft["status"], launch: r.launch ? JSON.parse(r.launch) : null,
  variant: Number(r.variant), tokenSlug: r.token_slug, updatedAt: Number(r.updated_at),
});

export const publicDraft = ({ id, status, launch, tokenSlug, updatedAt }: Draft): Draft => ({ id, status, launch, tokenSlug, updatedAt });

export async function createDraft(sessionId: string): Promise<StoredDraft> {
  const id = randomUUID();
  const now = Date.now();
  await (await db()).query("INSERT INTO drafts (id, session_id, status, created_at, updated_at) VALUES (?, ?, 'chatting', ?, ?)",
    [id, sessionId, now, now]);
  return { id, status: "chatting", launch: null, variant: 0, tokenSlug: null, updatedAt: now };
}

export async function getDraft(id: string, sessionId: string): Promise<StoredDraft | null> {
  const [row] = await (await db()).query<DraftRow>("SELECT * FROM drafts WHERE id = ? AND session_id = ?", [id, sessionId]);
  return row ? toDraft(row) : null;
}

/** Drafts with a generated launch, newest first. */
export async function listDrafts(sessionId: string): Promise<Draft[]> {
  const rows = await (await db()).query<DraftRow>(
    "SELECT * FROM drafts WHERE session_id = ? AND launch IS NOT NULL ORDER BY updated_at DESC LIMIT 20", [sessionId]);
  return rows.map(toDraft).map(publicDraft);
}

/** Never touches a published draft. */
export async function saveDraft(id: string, sessionId: string, launch: Launch, variant: number): Promise<StoredDraft | null> {
  const rows = await (await db()).query<DraftRow>(
    `UPDATE drafts SET launch = ?, variant = ?, status = 'ready', updated_at = ?
     WHERE id = ? AND session_id = ? AND status <> 'published' RETURNING *`,
    [JSON.stringify(launch), variant, Date.now(), id, sessionId]);
  return rows[0] ? toDraft(rows[0]) : null;
}

export async function deleteDraft(id: string, sessionId: string) {
  const d = await db();
  const rows = await d.query("DELETE FROM drafts WHERE id = ? AND session_id = ? AND status <> 'published' RETURNING id", [id, sessionId]);
  if (rows.length) await d.query("DELETE FROM chat_messages WHERE draft_id = ?", [id]);
  return rows.length > 0;
}

/* ---------- chat ---------- */

export type Thread = { draftId: string } | { tokenId: string; sessionId: string };

const threadWhere = (t: Thread): [string, Param[]] =>
  "draftId" in t ? ["draft_id = ?", [t.draftId]] : ["token_id = ? AND session_id = ?", [t.tokenId, t.sessionId]];

/** The latest messages, oldest first. */
export async function getMessages(thread: Thread, limit = 40): Promise<ChatMessage[]> {
  const [where, params] = threadWhere(thread);
  const rows = await (await db()).query<ChatMessage>(
    `SELECT id, role, content FROM chat_messages WHERE ${where} ORDER BY created_at DESC, seq DESC LIMIT ?`, [...params, limit]);
  return rows.reverse();
}

/** Stores one question and its answer together, so a failed reply leaves nothing behind. */
export async function addExchange(thread: Thread, sessionId: string, user: string, assistant: string): Promise<ChatMessage> {
  const now = Date.now();
  const reply = randomUUID();
  const draftId = "draftId" in thread ? thread.draftId : null;
  const tokenId = "tokenId" in thread ? thread.tokenId : null;
  await (await db()).query(
    `INSERT INTO chat_messages (id, draft_id, token_id, session_id, role, content, created_at, seq)
     VALUES (?, ?, ?, ?, 'user', ?, ?, 0), (?, ?, ?, ?, 'assistant', ?, ?, 1)`,
    [randomUUID(), draftId, tokenId, sessionId, user, now, reply, draftId, tokenId, sessionId, assistant, now]);
  return { id: reply, role: "assistant", content: assistant };
}
