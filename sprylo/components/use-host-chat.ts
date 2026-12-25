"use client";
import { useCallback, useState } from "react";
import type { ChatMessage, Draft, HostReply } from "@/lib/types";
import { api } from "./api";

export type HostChatStart = { draft: Draft | null; messages: ChatMessage[] };

export function useHostChat(start: HostChatStart = { draft: null, messages: [] }) {
  const [messages, setMessages] = useState(start.messages);
  const [draft, setDraft] = useState(start.draft);
  const [quickReplies, setQuickReplies] = useState<string[]>([]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [demo, setDemo] = useState(false);

  const load = useCallback((next: HostChatStart) => {
    setMessages(next.messages);
    setDraft(next.draft);
    setQuickReplies([]);
    setError(null);
    setNotice(null);
  }, []);

  const send = async (text: string): Promise<boolean> => {
    if (pending) return false;
    const temp: ChatMessage = { id: `local-${Date.now()}`, role: "user", content: text };
    const replies = quickReplies;
    setMessages((m) => [...m, temp]);
    setQuickReplies([]);
    setError(null);
    setNotice(null);
    setPending(true);
    try {
      const res = await api<HostReply>("/api/host/chat", { body: { draftId: draft?.id, message: text } });
      setMessages((m) => [...m, res.message]);
      setDraft(res.draft);
      setQuickReplies(res.quickReplies);
      setNotice(res.notice);
      setDemo(res.demo);
      return true;
    } catch (e) {
      setMessages((m) => m.filter((x) => x.id !== temp.id));
      setQuickReplies(replies);
      setError((e as Error).message);
      return false;
    } finally {
      setPending(false);
    }
  };

  return { messages, draft, setDraft, quickReplies, pending, error, notice, demo, send, load };
}

export const DEMO_NOTE = "Demo replies: no AI key is set on this server, so Sprylo is using built-in answers.";
