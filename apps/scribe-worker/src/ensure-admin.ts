/**
 * Server-side operator bootstrap for hosted deployments: creates the operator named by
 * SCRIBE_ADMIN_USERNAME with SCRIBE_ADMIN_PASSWORD only if that account does not exist yet.
 * It never resets an existing password (use `pnpm scribe:admin <name>` for that), so restarts
 * leave operator sessions and later password changes alone. Accounts are still never created
 * from the web.
 */
import { hashPassword } from "@scribe/core";
import { prisma, audit } from "@scribe/db";

async function main() {
  const username = process.env.SCRIBE_ADMIN_USERNAME?.trim();
  const password = process.env.SCRIBE_ADMIN_PASSWORD;
  if (!username || !password) {
    console.log(JSON.stringify({ level: "info", component: "ensure-admin", message: "SCRIBE_ADMIN_USERNAME/PASSWORD not set; skipping" }));
    return;
  }
  if (!/^[a-z0-9_.-]{3,32}$/i.test(username)) throw new Error("SCRIBE_ADMIN_USERNAME must be 3–32 chars: letters, digits, _ . -");
  const existing = await prisma.admin.findUnique({ where: { username } });
  if (existing) {
    console.log(JSON.stringify({ level: "info", component: "ensure-admin", message: `operator ${username} exists; unchanged` }));
    return;
  }
  await prisma.admin.create({ data: { username, passwordHash: await hashPassword(password) } });
  await audit(prisma, "bootstrap", "admin.create", username);
  console.log(JSON.stringify({ level: "info", component: "ensure-admin", message: `operator ${username} created` }));
}

main()
  .catch((e) => {
    console.error(JSON.stringify({ level: "error", component: "ensure-admin", message: e instanceof Error ? e.message : String(e) }));
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
