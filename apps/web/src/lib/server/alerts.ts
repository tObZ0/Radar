import "server-only";
import { z } from "zod";
import { ALERT_PARAMS, ALERT_TARGET, resolveRune, validateAddress } from "@rune/intel";
import { HttpError } from "./api";

const TYPES = Object.keys(ALERT_PARAMS) as [keyof typeof ALERT_PARAMS, ...(keyof typeof ALERT_PARAMS)[]];

export const RuleInput = z.object({
  name: z.string().trim().min(1).max(80),
  type: z.enum(TYPES),
  target: z.string().trim().max(120).nullable().optional(),
  params: z.record(z.unknown()).default({}),
  channels: z.array(z.enum(["IN_APP", "WEBHOOK", "EMAIL", "TELEGRAM"])).min(1).max(4).default(["IN_APP"]),
  cooldownSec: z.number().int().min(0).max(7 * 86400).default(0),
});

/** Validates params for the rule type and resolves the target to a canonical rune id / address. */
export async function normalizeRule(r: z.infer<typeof RuleInput>) {
  const params = ALERT_PARAMS[r.type].parse(r.params) as Record<string, unknown>;
  if (typeof params.runeId === "string") params.runeId = (await resolveRune(params.runeId)).id;
  const need = ALERT_TARGET[r.type];
  let target: string | null = r.target || null;
  if (need === "none") target = null;
  else if (need === "address") {
    if (!target) throw new HttpError(400, "This alert type needs a wallet address", "INVALID_INPUT");
    target = validateAddress(target);
  } else if (target) target = (await resolveRune(target)).id;
  else if (need === "rune") throw new HttpError(400, "This alert type needs a rune", "INVALID_INPUT");
  return { name: r.name, type: r.type, target, params: params as object, channels: [...new Set(r.channels)], cooldownSec: r.cooldownSec };
}
