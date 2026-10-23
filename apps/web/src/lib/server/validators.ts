import { z } from "zod";
import { getChain, parseAddress, isTxHash } from "@radar/chains";

export const chainParam = z
  .string()
  .transform((s, ctx) => {
    const c = getChain(s);
    if (!c) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: `Unsupported chain "${s}"` });
      return z.NEVER;
    }
    return c;
  });

export const addressParam = z.string().transform((s, ctx) => {
  const a = parseAddress(s);
  if (!a) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Invalid EVM address (expect 0x + 40 hex chars, valid checksum)" });
    return z.NEVER;
  }
  return a;
});

export const txHashParam = z.string().refine(isTxHash, "Invalid transaction hash").transform((s) => s.trim() as `0x${string}`);

export const pagination = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(25),
  cursor: z.string().max(500).optional(),
});
