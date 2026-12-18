/**
 * Create or reset an operator account. Operators are created from the server shell only, never
 * from the web, so a fresh deployment cannot be claimed by whoever reaches it first.
 *
 *   pnpm --filter @scribe/web admin:create <username>
 *   (prompts for the password; or set SCRIBE_ADMIN_PASSWORD for non-interactive use)
 */
import { createInterface } from "node:readline/promises";
import { prisma, audit } from "@scribe/db";
import { hashPassword } from "../src/lib/server/auth";

async function main() {
  const username = process.argv[2];
  if (!username || !/^[a-z0-9_.-]{3,32}$/i.test(username)) throw new Error("usage: admin:create <username>  (3–32 chars: letters, digits, _ . -)");
  let password = process.env.SCRIBE_ADMIN_PASSWORD;
  if (!password) {
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    password = await rl.question("Password (min 12 characters): ");
    rl.close();
  }
  const passwordHash = await hashPassword(password);
  const existing = await prisma.admin.findUnique({ where: { username } });
  await prisma.admin.upsert({ where: { username }, create: { username, passwordHash }, update: { passwordHash } });
  if (existing) await prisma.adminSession.deleteMany({ where: { adminId: existing.id } });
  await audit(prisma, "cli", existing ? "admin.password_reset" : "admin.create", username);
  console.log(existing ? `Password reset for ${username}; existing sessions revoked.` : `Operator ${username} created.`);
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
