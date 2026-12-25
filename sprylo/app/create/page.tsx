import type { Metadata } from "next";
import { z } from "zod";
import { CreateStudio } from "@/components/create-studio";
import { getDraft, getMessages, publicDraft } from "@/lib/server/repo";
import { readSession } from "@/lib/server/session";

export const metadata: Metadata = { title: "Create your launch", description: "Chat with Sprylo. It designs the token, the pixel avatar and the agent." };

export default async function Create({ searchParams }: { searchParams: Promise<{ draft?: string | string[] }> }) {
  const id = z.uuid().safeParse((await searchParams).draft);
  const session = await readSession();
  const draft = id.success && session ? await getDraft(id.data, session) : null;
  const messages = draft ? await getMessages({ draftId: draft.id }) : [];
  return <CreateStudio key={draft?.id ?? "new"} start={{ draft: draft && publicDraft(draft), messages }} missing={id.success && !draft} />;
}
