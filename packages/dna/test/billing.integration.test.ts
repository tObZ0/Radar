import { randomBytes } from "node:crypto";
import { beforeAll, describe, expect, it, vi } from "vitest";

process.env.DATABASE_URL ??= "postgresql://radar:radar@localhost:5432/radar";

const { prisma } = await import("@radar/db");
const S = await import("../src/server/index");

const SECRET = "whsec_test_secret";
const PRICE = "price_pro_test";
const settings = { secretKey: "sk_test_123", webhookSecret: SECRET, pricePro: PRICE, appUrl: "https://dna.example.com" };
const run = randomBytes(4).toString("hex");
const now = () => Math.floor(Date.now() / 1000);

type Call = { url: string; init?: RequestInit };
function mockFetch(responder: (url: string, init?: RequestInit) => { status?: number; body: unknown }) {
  const calls: Call[] = [];
  const fn = vi.fn(async (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    const r = responder(url, init);
    return new Response(JSON.stringify(r.body), { status: r.status ?? 200, headers: { "content-type": "application/json" } });
  });
  return { fn, calls };
}

const noNetwork = () => {
  throw new Error("unexpected Stripe call");
};

function subscription(id: string, status: string, opts: { customer?: string; workspaceId?: string; periodEnd?: number; price?: string; perItem?: boolean } = {}) {
  const end = opts.periodEnd ?? now() + 30 * 86400;
  return {
    id,
    object: "subscription",
    customer: opts.customer ?? `cus_${run}`,
    status,
    cancel_at_period_end: false,
    ...(opts.perItem ? {} : { current_period_end: end }),
    metadata: opts.workspaceId ? { workspaceId: opts.workspaceId } : {},
    items: { data: [{ price: { id: opts.price ?? PRICE }, ...(opts.perItem ? { current_period_end: end } : {}) }] },
  };
}

let seq = 0;
function event(type: string, object: unknown, created: number, id = `evt_${run}_${++seq}`) {
  return JSON.stringify({ id, object: "event", type, created, data: { object } });
}

async function deliver(provider: ReturnType<typeof S.createStripeProvider>, body: string) {
  return provider.handleWebhook(body, S.signStripePayload(body, SECRET));
}

beforeAll(async () => {
  await prisma.dnaWorkspace.deleteMany({ where: { tokenHash: { startsWith: "test-billing-" } } });
});

describe("Stripe webhook signature", () => {
  const body = JSON.stringify({ id: "evt_sig", type: "ping" });
  const t = now();

  it("accepts a valid signature", () => {
    expect(() => S.verifyStripeSignature(body, S.signStripePayload(body, SECRET, t), SECRET, t)).not.toThrow();
  });

  it("accepts when any of several v1 signatures matches (secret rotation)", () => {
    const good = S.signStripePayload(body, SECRET, t).split(",")[1]!;
    const header = `t=${t},v1=${"0".repeat(64)},${good},v0=deadbeef`;
    expect(() => S.verifyStripeSignature(body, header, SECRET, t)).not.toThrow();
  });

  it("rejects a signature made with the wrong secret", () => {
    expect(() => S.verifyStripeSignature(body, S.signStripePayload(body, "whsec_other", t), SECRET, t)).toThrow(/does not match/);
  });

  it("rejects a stale or future timestamp outside five minutes", () => {
    const old = t - 301;
    expect(() => S.verifyStripeSignature(body, S.signStripePayload(body, SECRET, old), SECRET, t)).toThrow(/tolerance/);
    expect(() => S.verifyStripeSignature(body, S.signStripePayload(body, SECRET, t + 301), SECRET, t)).toThrow(/tolerance/);
    expect(() => S.verifyStripeSignature(body, S.signStripePayload(body, SECRET, t - 299), SECRET, t)).not.toThrow();
  });

  it("rejects a tampered body", () => {
    const header = S.signStripePayload(body, SECRET, t);
    expect(() => S.verifyStripeSignature(body.replace("ping", "pong"), header, SECRET, t)).toThrow(/does not match/);
  });

  it("rejects missing or malformed headers", () => {
    expect(() => S.verifyStripeSignature(body, null, SECRET, t)).toThrow(/Missing/);
    expect(() => S.verifyStripeSignature(body, "garbage", SECRET, t)).toThrow(/Malformed/);
    expect(() => S.verifyStripeSignature(body, `t=${t},v1=abc`, SECRET, t)).toThrow(/Malformed/);
  });

  it("rejects an unsigned delivery before touching the database", async () => {
    const p = S.createStripeProvider(settings, noNetwork);
    await expect(p.handleWebhook(body, S.signStripePayload(body, "whsec_other"))).rejects.toMatchObject({ code: "BAD_SIGNATURE" });
  });
});

describe("billing configuration", () => {
  const base = { DNA_APP_URL: "https://dna.example.com", STRIPE_SECRET_KEY: "sk_test_abc", STRIPE_WEBHOOK_SECRET: "whsec_abc", STRIPE_PRICE_PRO: "price_abc" };

  it("enables Stripe only when every setting is present", () => {
    expect(S.billingProvider(S.dnaConfig(base))?.name).toBe("stripe");
    for (const k of Object.keys(base)) {
      const cfg = S.dnaConfig({ ...base, [k]: "" });
      expect(S.billingProvider(cfg)).toBeNull();
    }
  });

  it("validates key formats", () => {
    expect(() => S.dnaConfig({ ...base, STRIPE_SECRET_KEY: "pk_test_abc" })).toThrow(/STRIPE_SECRET_KEY/);
    expect(() => S.dnaConfig({ ...base, STRIPE_PRICE_PRO: "prod_abc" })).toThrow(/STRIPE_PRICE_PRO/);
  });
});

describe("Checkout and Billing Portal (mocked Stripe)", () => {
  it("creates a subscription Checkout Session tied to the workspace", async () => {
    const ws = await prisma.dnaWorkspace.create({ data: { tokenHash: `test-billing-co-${run}` } });
    const m = mockFetch(() => ({ body: { id: "cs_1", object: "checkout.session", url: "https://checkout.stripe.com/c/pay/cs_1" } }));
    const p = S.createStripeProvider(settings, m.fn);
    expect(await p.createCheckout(ws.id, "PRO")).toEqual({ url: "https://checkout.stripe.com/c/pay/cs_1" });
    const call = m.calls[0]!;
    expect(call.url).toBe("https://api.stripe.com/v1/checkout/sessions");
    expect(call.init?.method).toBe("POST");
    expect((call.init?.headers as Record<string, string>).authorization).toBe("Bearer sk_test_123");
    const form = new URLSearchParams(String(call.init?.body));
    expect(form.get("mode")).toBe("subscription");
    expect(form.get("client_reference_id")).toBe(ws.id);
    expect(form.get("line_items[0][price]")).toBe(PRICE);
    expect(form.get("line_items[0][quantity]")).toBe("1");
    expect(form.get("subscription_data[metadata][workspaceId]")).toBe(ws.id);
    expect(form.get("success_url")).toBe("https://dna.example.com/settings?billing=success");
    expect(form.get("cancel_url")).toBe("https://dna.example.com/settings?billing=cancel");
    expect(form.has("customer")).toBe(false);
  });

  it("reuses a known customer, and refuses a second live subscription", async () => {
    const ws = await prisma.dnaWorkspace.create({ data: { tokenHash: `test-billing-reuse-${run}`, subscription: { create: { status: "canceled", stripeCustomerId: `cus_reuse_${run}`, stripeSubscriptionId: `sub_old_${run}` } } } });
    const m = mockFetch(() => ({ body: { id: "cs_2", url: "https://checkout.stripe.com/c/pay/cs_2" } }));
    const p = S.createStripeProvider(settings, m.fn);
    await p.createCheckout(ws.id, "PRO");
    expect(new URLSearchParams(String(m.calls[0]!.init?.body)).get("customer")).toBe(`cus_reuse_${run}`);
    await prisma.dnaSubscription.update({ where: { workspaceId: ws.id }, data: { status: "active" } });
    await expect(p.createCheckout(ws.id, "PRO")).rejects.toMatchObject({ code: "ALREADY_SUBSCRIBED", status: 409 });
    expect(m.calls).toHaveLength(1);
  });

  it("creates a Billing Portal session only for a known customer", async () => {
    const none = await prisma.dnaWorkspace.create({ data: { tokenHash: `test-billing-np-${run}` } });
    const m = mockFetch(() => ({ body: { id: "bps_1", url: "https://billing.stripe.com/p/session/bps_1" } }));
    const p = S.createStripeProvider(settings, m.fn);
    await expect(p.createPortal(none.id)).rejects.toMatchObject({ code: "NO_CUSTOMER" });
    const ws = await prisma.dnaWorkspace.create({ data: { tokenHash: `test-billing-portal-${run}`, subscription: { create: { status: "active", stripeCustomerId: `cus_portal_${run}` } } } });
    expect(await p.createPortal(ws.id)).toEqual({ url: "https://billing.stripe.com/p/session/bps_1" });
    expect(m.calls[0]!.url).toBe("https://api.stripe.com/v1/billing_portal/sessions");
    const form = new URLSearchParams(String(m.calls[0]!.init?.body));
    expect(form.get("customer")).toBe(`cus_portal_${run}`);
    expect(form.get("return_url")).toBe("https://dna.example.com/settings");
  });

  it("maps Stripe API errors to a provider error", async () => {
    const ws = await prisma.dnaWorkspace.create({ data: { tokenHash: `test-billing-err-${run}` } });
    const m = mockFetch(() => ({ status: 400, body: { error: { message: "No such price: 'price_pro_test'" } } }));
    await expect(S.createStripeProvider(settings, m.fn).createCheckout(ws.id, "PRO")).rejects.toMatchObject({ code: "PROVIDER_ERROR", status: 502 });
  });
});

describe("webhook event handling (real database)", () => {
  it("moves through trialing -> active -> past_due -> active -> canceled and grants Pro only while entitled", async () => {
    const ws = await prisma.dnaWorkspace.create({ data: { tokenHash: `test-billing-life-${run}` } });
    const subId = `sub_life_${run}`;
    const customer = `cus_life_${run}`;
    const t0 = now() - 100;
    const m = mockFetch((url) => {
      expect(url).toBe(`https://api.stripe.com/v1/subscriptions/${subId}`);
      return { body: subscription(subId, "trialing", { customer, perItem: true }) };
    });
    const p = S.createStripeProvider(settings, m.fn);
    expect(await S.effectivePlan(ws.id)).toBe("FREE");

    const checkout = { id: "cs_life", object: "checkout.session", mode: "subscription", client_reference_id: ws.id, customer, subscription: subId };
    expect((await deliver(p, event("checkout.session.completed", checkout, t0))).status).toBe("processed");
    let row = await prisma.dnaSubscription.findUniqueOrThrow({ where: { workspaceId: ws.id } });
    expect(row).toMatchObject({ status: "trialing", plan: "PRO", provider: "stripe", stripeCustomerId: customer, stripeSubscriptionId: subId });
    expect(row.currentPeriodEnd!.getTime()).toBeGreaterThan(Date.now());
    expect(await S.effectivePlan(ws.id)).toBe("PRO");

    await deliver(p, event("customer.subscription.updated", subscription(subId, "active", { customer }), t0 + 10));
    expect(await S.effectivePlan(ws.id)).toBe("PRO");

    const invoice = { id: "in_1", object: "invoice", customer, parent: { subscription_details: { subscription: subId } } };
    expect((await deliver(p, event("invoice.payment_failed", invoice, t0 + 20))).status).toBe("processed");
    expect((await prisma.dnaSubscription.findUniqueOrThrow({ where: { workspaceId: ws.id } })).status).toBe("past_due");
    expect(await S.effectivePlan(ws.id)).toBe("FREE");

    await deliver(p, event("customer.subscription.updated", subscription(subId, "active", { customer }), t0 + 30));
    expect(await S.effectivePlan(ws.id)).toBe("PRO");

    await deliver(p, event("customer.subscription.deleted", subscription(subId, "canceled", { customer }), t0 + 40));
    row = await prisma.dnaSubscription.findUniqueOrThrow({ where: { workspaceId: ws.id } });
    expect(row.status).toBe("canceled");
    expect(await S.effectivePlan(ws.id)).toBe("FREE");
    expect(m.fn).toHaveBeenCalledTimes(1);
  });

  it("ignores replays of an already processed event, including concurrent duplicates", async () => {
    const ws = await prisma.dnaWorkspace.create({ data: { tokenHash: `test-billing-replay-${run}` } });
    const subId = `sub_replay_${run}`;
    const p = S.createStripeProvider(settings, noNetwork);
    const t0 = now() - 100;
    const activeEvt = event("customer.subscription.created", subscription(subId, "active", { workspaceId: ws.id, customer: `cus_replay_${run}` }), t0);
    expect((await deliver(p, activeEvt)).status).toBe("processed");
    // Operator or later event changes the row; replaying the old event must not touch it.
    await prisma.dnaSubscription.update({ where: { workspaceId: ws.id }, data: { status: "past_due", providerEventAt: new Date((t0 - 1000) * 1000) } });
    expect((await deliver(p, activeEvt)).status).toBe("duplicate");
    expect((await prisma.dnaSubscription.findUniqueOrThrow({ where: { workspaceId: ws.id } })).status).toBe("past_due");

    const fresh = event("customer.subscription.updated", subscription(subId, "active", { customer: `cus_replay_${run}` }), t0 + 5);
    const results = await Promise.all([deliver(p, fresh), deliver(p, fresh), deliver(p, fresh)]);
    expect(results.filter((r) => r.status === "processed")).toHaveLength(1);
    expect(results.filter((r) => r.status === "duplicate")).toHaveLength(2);
    const id = JSON.parse(fresh).id as string;
    expect(await prisma.dnaBillingEvent.count({ where: { id } })).toBe(1);
  });

  it("ignores out-of-order events that are older than the stored state", async () => {
    const ws = await prisma.dnaWorkspace.create({ data: { tokenHash: `test-billing-order-${run}` } });
    const subId = `sub_order_${run}`;
    const customer = `cus_order_${run}`;
    const p = S.createStripeProvider(settings, noNetwork);
    const t0 = now() - 100;
    await deliver(p, event("customer.subscription.updated", subscription(subId, "active", { workspaceId: ws.id, customer }), t0 + 10));
    // created (incomplete) arrives after updated (active)
    expect((await deliver(p, event("customer.subscription.created", subscription(subId, "incomplete", { workspaceId: ws.id, customer }), t0))).status).toBe("stale");
    // same second, earlier lifecycle stage
    expect((await deliver(p, event("customer.subscription.updated", subscription(subId, "trialing", { customer }), t0 + 10))).status).toBe("stale");
    // a payment failure older than the stored state
    const invoice = { id: "in_old", object: "invoice", customer, subscription: subId };
    expect((await deliver(p, event("invoice.payment_failed", invoice, t0 + 5))).status).toBe("stale");
    expect((await prisma.dnaSubscription.findUniqueOrThrow({ where: { workspaceId: ws.id } })).status).toBe("active");
    expect(await S.effectivePlan(ws.id)).toBe("PRO");

    // canceled is final for a subscription id, even if a later-stamped update says otherwise
    await deliver(p, event("customer.subscription.deleted", subscription(subId, "canceled", { customer }), t0 + 20));
    expect((await deliver(p, event("customer.subscription.updated", subscription(subId, "active", { customer }), t0 + 21))).status).toBe("stale");
    expect(await S.effectivePlan(ws.id)).toBe("FREE");
  });

  it("does not let a replaced subscription's late cancellation revoke the new one", async () => {
    const ws = await prisma.dnaWorkspace.create({ data: { tokenHash: `test-billing-resub-${run}` } });
    const customer = `cus_resub_${run}`;
    const p = S.createStripeProvider(settings, noNetwork);
    const t0 = now() - 100;
    await deliver(p, event("customer.subscription.created", subscription(`sub_a_${run}`, "active", { workspaceId: ws.id, customer }), t0));
    await deliver(p, event("customer.subscription.created", subscription(`sub_b_${run}`, "active", { workspaceId: ws.id, customer }), t0 + 10));
    const late = await deliver(p, event("customer.subscription.deleted", subscription(`sub_a_${run}`, "canceled", { workspaceId: ws.id, customer }), t0 + 20));
    expect(late.status).toBe("stale");
    const row = await prisma.dnaSubscription.findUniqueOrThrow({ where: { workspaceId: ws.id } });
    expect(row.stripeSubscriptionId).toBe(`sub_b_${run}`);
    expect(await S.effectivePlan(ws.id)).toBe("PRO");
  });

  it("does not grant Pro for a different price, and ignores unrelated or unlinked events", async () => {
    const ws = await prisma.dnaWorkspace.create({ data: { tokenHash: `test-billing-price-${run}` } });
    const p = S.createStripeProvider(settings, noNetwork);
    await deliver(p, event("customer.subscription.created", subscription(`sub_price_${run}`, "active", { workspaceId: ws.id, customer: `cus_price_${run}`, price: "price_other" }), now()));
    expect((await prisma.dnaSubscription.findUniqueOrThrow({ where: { workspaceId: ws.id } })).plan).toBe("FREE");
    expect(await S.effectivePlan(ws.id)).toBe("FREE");
    expect((await deliver(p, event("customer.created", { id: "cus_x" }, now()))).status).toBe("ignored");
    expect((await deliver(p, event("customer.subscription.updated", subscription(`sub_unknown_${run}`, "active", { customer: `cus_unknown_${run}` }), now()))).status).toBe("ignored");
  });
});
