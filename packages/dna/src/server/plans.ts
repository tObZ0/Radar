import { prisma, type DnaPlan } from "@radar/db";
import type { NetworkContext } from "../types";
import { dnaConfig, type DnaConfig } from "./config";
import { createStripeProvider, stripeSettings, type ApplyResult } from "./stripe";

export type Feature = "relationshipGraph" | "earlyScanner" | "comparison" | "customAlerts" | "advancedBehavior" | "aiReports" | "alertDelivery";

export interface PlanLimits {
  plan: DnaPlan;
  dailyInvestigations: number | null; // null = unlimited
  maxPages: number;
  watchlist: number;
  dailyAiReports: number;
  /** Notification channels per workspace (see delivery.ts for what each plan may deliver). */
  channels: number;
  /** Webhook channels that deliver live-network alerts without the alertDelivery feature. */
  freeWebhooks: number;
  features: Record<Feature, boolean>;
}

export function limitsFor(plan: DnaPlan): PlanLimits {
  const cfg = dnaConfig();
  if (plan === "PRO")
    return { plan, dailyInvestigations: null, maxPages: cfg.DNA_MAX_PAGES_PRO, watchlist: 100, dailyAiReports: 50, channels: 10, freeWebhooks: 10, features: { relationshipGraph: true, earlyScanner: true, comparison: true, customAlerts: true, advancedBehavior: true, aiReports: true, alertDelivery: true } };
  return { plan, dailyInvestigations: cfg.DNA_FREE_DAILY_INVESTIGATIONS, maxPages: cfg.DNA_MAX_PAGES_FREE, watchlist: 5, dailyAiReports: 0, channels: 3, freeWebhooks: 1, features: { relationshipGraph: false, earlyScanner: false, comparison: false, customAlerts: false, advancedBehavior: false, aiReports: false, alertDelivery: false } };
}

/** Every feature is unlocked on the synthetic demo network so the product can be evaluated. */
export function can(plan: DnaPlan, feature: Feature, network?: Pick<NetworkContext, "demo"> | null): boolean {
  if (network?.demo) return true;
  return limitsFor(plan).features[feature];
}

export const today = () => new Date().toISOString().slice(0, 10);

export async function usageToday(workspaceId: string) {
  return (await prisma.dnaUsage.findUnique({ where: { workspaceId_day: { workspaceId, day: today() } } })) ?? { investigations: 0, aiReports: 0 };
}

/** Atomically count an investigation; returns false when the daily limit is reached. */
export async function consumeInvestigation(workspaceId: string, plan: DnaPlan): Promise<{ allowed: boolean; used: number; limit: number | null }> {
  const l = limitsFor(plan);
  const day = today();
  const row = await prisma.dnaUsage.upsert({ where: { workspaceId_day: { workspaceId, day } }, create: { workspaceId, day, investigations: 1 }, update: { investigations: { increment: 1 } } });
  if (l.dailyInvestigations !== null && row.investigations > l.dailyInvestigations) {
    await prisma.dnaUsage.update({ where: { workspaceId_day: { workspaceId, day } }, data: { investigations: { decrement: 1 } } });
    return { allowed: false, used: l.dailyInvestigations, limit: l.dailyInvestigations };
  }
  return { allowed: true, used: row.investigations, limit: l.dailyInvestigations };
}

export async function consumeAiReport(workspaceId: string, plan: DnaPlan): Promise<boolean> {
  const l = limitsFor(plan);
  const day = today();
  const row = await prisma.dnaUsage.upsert({ where: { workspaceId_day: { workspaceId, day } }, create: { workspaceId, day, aiReports: 1 }, update: { aiReports: { increment: 1 } } });
  if (row.aiReports > l.dailyAiReports) {
    await prisma.dnaUsage.update({ where: { workspaceId_day: { workspaceId, day } }, data: { aiReports: { decrement: 1 } } });
    return false;
  }
  return true;
}

/**
 * Billing provider abstraction. Subscription rows change only through a real
 * provider's webhook (Stripe, see stripe.ts) or an operator. Nothing in the app
 * simulates a payment: without a configured provider no payment flow is shown.
 */
export interface BillingProvider {
  readonly name: string;
  createCheckout(workspaceId: string, plan: "PRO"): Promise<{ url: string }>;
  createPortal(workspaceId: string): Promise<{ url: string }>;
  /** Verify and apply a raw webhook delivery. */
  handleWebhook(rawBody: string, signature: string | null): Promise<ApplyResult>;
}

/** The Stripe provider when STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET, STRIPE_PRICE_PRO and DNA_APP_URL are all set; otherwise null. */
export function billingProvider(cfg: DnaConfig = dnaConfig()): BillingProvider | null {
  const s = stripeSettings(cfg);
  return s ? createStripeProvider(s) : null;
}

export async function effectivePlan(workspaceId: string): Promise<DnaPlan> {
  const ws = await prisma.dnaWorkspace.findUnique({ where: { id: workspaceId }, include: { subscription: true } });
  if (!ws) return "FREE";
  const sub = ws.subscription;
  if (sub && sub.plan === "PRO" && (sub.status === "active" || sub.status === "trialing") && (!sub.currentPeriodEnd || sub.currentPeriodEnd > new Date())) return "PRO";
  return ws.plan;
}
