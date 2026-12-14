"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api, ApiError } from "@/lib/client";
import { useMe } from "../providers";
import { Button, Card, Empty, Field, Input, PageHeader } from "../ui";

export function SettingsView() {
  const me = useMe();
  const qc = useQueryClient();
  const u = me.data?.user;
  const [displayName, setDisplayName] = useState("");
  const [webhookUrl, setWebhookUrl] = useState("");
  const [telegram, setTelegram] = useState("");
  useEffect(() => {
    if (!u) return;
    setDisplayName(u.displayName ?? "");
    setWebhookUrl(u.preferences.webhookUrl ?? "");
    setTelegram(u.preferences.telegramChatId ?? "");
  }, [u]);
  const save = useMutation({
    mutationFn: (body: Record<string, unknown>) => api("/api/me", { method: "PATCH", body }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["me"] }),
  });
  if (me.data && !u) return <div><PageHeader title="Settings" /><Card><Empty title="Sign in to manage settings"><Link href="/login" className="text-accent">Sign in</Link></Empty></Card></div>;
  if (!u) return null;
  return (
    <div className="max-w-3xl space-y-4">
      <PageHeader title="Settings" />
      <Card title="Profile" sub={u.email}>
        <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); save.mutate({ displayName: displayName.trim() || null }); }}>
          <Field label="Display name"><Input value={displayName} onChange={(e) => setDisplayName(e.target.value)} maxLength={60} className="w-72" /></Field>
          <Button loading={save.isPending}>Save</Button>
        </form>
      </Card>
      <Card title="Alert delivery" sub="Used by alert rules that include these channels. In-app delivery is always on.">
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate({ webhookUrl: webhookUrl.trim() || null, telegramChatId: telegram.trim() || null }); }}>
          <Field label="Webhook URL" hint="HTTPS endpoint on a public host. Each POST carries a JSON event and an X-Rune-Signature header (t=timestamp,v1=HMAC-SHA256 of 't.body') when the server has a signing secret.">
            <Input value={webhookUrl} onChange={(e) => setWebhookUrl(e.target.value)} placeholder="https://example.com/hooks/runes" />
          </Field>
          <Field label="Telegram chat id" hint="Numeric chat id or @channel. The server needs a TELEGRAM_BOT_TOKEN, and the bot must be allowed to post in the chat.">
            <Input value={telegram} onChange={(e) => setTelegram(e.target.value)} placeholder="123456789" className="w-72" />
          </Field>
          <Button variant="primary" loading={save.isPending}>Save delivery settings</Button>
        </form>
      </Card>
      {save.isError && <p className="text-sm text-down">{(save.error as ApiError).message}</p>}
      {save.isSuccess && <p className="text-sm text-up">Saved.</p>}
      <Card title="Dashboard"><p className="text-sm text-muted">Choose and order Overview widgets with <Link href="/" className="text-accent">Customize</Link> on the Overview page. Your layout is saved to this account.</p></Card>
      <Card title="Security"><p className="text-sm text-muted">Sessions are HttpOnly cookies valid for 30 days; signing out revokes the session server-side. Passwords are stored as scrypt hashes. Rune Intelligence never asks for private keys or seed phrases. Only public addresses are needed.</p></Card>
    </div>
  );
}
