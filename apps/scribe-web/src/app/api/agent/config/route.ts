import { z } from "zod";
import { audit, agentState } from "@scribe/db";
import { DEFAULT_DETECTOR_CONFIG } from "@scribe/core";
import { route, body, ApiError } from "@/lib/server/http";
import { prisma } from "@/lib/server/db";
import { lastXVerification } from "@/lib/server/x";
import { xConfigured } from "@/lib/server/providers";

export const dynamic = "force-dynamic";
const ms = (min: number, max: number) => z.number().int().min(min).max(max);

const detectorKeys = Object.keys(DEFAULT_DETECTOR_CONFIG) as (keyof typeof DEFAULT_DETECTOR_CONFIG)[];
const Schema = z
  .object({
    blockPollMs: ms(10_000, 600_000),
    networkPollMs: ms(30_000, 3_600_000),
    analysisPollMs: ms(5_000, 600_000),
    publishPollMs: ms(30_000, 3_600_000),
    treasuryPollMs: ms(60_000, 3_600_000),
    observationMinScore: z.number().int().min(0).max(100),
    postMinScore: z.number().int().min(0).max(100),
    autoPublish: z.boolean(),
    minPostIntervalMin: z.number().int().min(5).max(1440),
    maxPostsPerDay: z.number().int().min(0).max(48),
    useLlmWriter: z.boolean(),
    detectorConfig: z.record(z.enum(detectorKeys as [string, ...string[]]), z.number().positive()),
  })
  .partial()
  .strict();

export const PATCH = route(async ({ req, admin, ip }) => {
  const input = await body(req, Schema);
  if (input.autoPublish) {
    if (!xConfigured()) throw new ApiError(409, "Automatic publishing needs X credentials in the server environment first.");
    const v = await lastXVerification();
    if (!v?.ok) throw new ApiError(409, "Verify the X credentials in Settings before enabling automatic publishing.");
  }
  const cur = await agentState(prisma);
  const data = { ...input, ...(input.detectorConfig ? { detectorConfig: { ...(cur.detectorConfig as object), ...input.detectorConfig } } : {}) };
  const st = await prisma.agentState.update({ where: { id: 1 }, data });
  await audit(prisma, admin!.username, "agent.config", null, input as Record<string, unknown>, ip);
  return { state: st };
}, { admin: true });
