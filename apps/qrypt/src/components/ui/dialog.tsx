"use client";
import * as D from "@radix-ui/react-dialog";
import type { ReactNode } from "react";
import { Button } from "./button";

/** Confirmation for anything that reveals a secret or destroys data. */
export function ConfirmDialog(props: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  children: ReactNode;
  confirmLabel: string;
  onConfirm: () => void;
}) {
  return (
    <D.Root open={props.open} onOpenChange={props.onOpenChange}>
      <D.Portal>
        <D.Overlay className="fixed inset-0 z-50 bg-black/75" />
        <D.Content className="fixed top-1/2 left-1/2 z-50 w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-border-strong bg-surface p-6">
          <D.Title className="text-lg font-semibold">{props.title}</D.Title>
          <D.Description asChild>
            <div className="mt-3 space-y-3 text-sm leading-6 text-muted">{props.children}</div>
          </D.Description>
          <div className="mt-6 flex flex-wrap justify-end gap-3">
            <D.Close asChild>
              <Button variant="secondary">Cancel</Button>
            </D.Close>
            <Button
              variant="danger"
              onClick={() => {
                props.onOpenChange(false);
                props.onConfirm();
              }}
            >
              {props.confirmLabel}
            </Button>
          </div>
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}
