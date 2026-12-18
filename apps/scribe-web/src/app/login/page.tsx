import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/server/db";
import { pageAdmin } from "@/lib/server/auth";
import { Page, Panel, Notice, Mono } from "@/components/ui";
import { LoginForm } from "@/components/client/settings-forms";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Operator sign-in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next = "/" } = await searchParams;
  if (await pageAdmin()) redirect(next.startsWith("/") && !next.startsWith("//") ? next : "/");
  const admins = await prisma.admin.count();
  return (
    <Page className="max-w-md">
      <div className="eyebrow mb-3">Operators</div>
      <h1 className="serif mb-6 text-4xl">Sign in</h1>
      {admins === 0 ? (
        <Notice title="No operator account exists yet">
          Operators are created from the server shell, never from the web, so a new deployment cannot be claimed by a stranger. Run <Mono>pnpm scribe:admin &lt;username&gt;</Mono> on the server.
        </Notice>
      ) : (
        <Panel>
          <LoginForm next={next} />
        </Panel>
      )}
      <p className="mt-6 text-xs leading-relaxed text-stone">Signing in lets you pause the agent, review posts, change settings and decide treasury proposals. Reading Scribe needs no account.</p>
    </Page>
  );
}
