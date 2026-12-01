"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { encodeRequest, signRequest, type RequestBody } from "@shade/stealth";
import type { UnlockedSession } from "@/lib/vault/session";
import type { StoredRequest } from "@/lib/merchant";
import { appOrigin } from "@/lib/links";

export function useMerchantRecords(session: UnlockedSession, collection: "requests" | "invoices") {
  const qc = useQueryClient();
  const key = [collection, session.fingerprint];
  const list = useQuery({ queryKey: key, queryFn: () => session.store.get<StoredRequest[]>(collection, []) });

  const create = useMutation({
    mutationFn: async (body: RequestBody) => {
      if (session.mode !== "full" || !session.spendingPrivateKey) throw new Error("Signing requests needs full access (unlock with your wallet).");
      const signed = await signRequest(body, session.spendingPrivateKey);
      const record: StoredRequest = { signed, link: `${appOrigin()}/pay#req=${encodeRequest(signed)}` };
      await session.store.update<StoredRequest[]>(collection, [], (all) => [record, ...all]);
      return record;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: key }),
  });

  const cancel = useMutation({
    mutationFn: (id: string) => session.store.update<StoredRequest[]>(collection, [], (all) => all.map((r) => (r.signed.id === id ? { ...r, cancelled: true } : r))),
    onSuccess: () => qc.invalidateQueries({ queryKey: key }),
  });

  return { list, create, cancel };
}
