"use client";
import * as T from "@radix-ui/react-tabs";
import { cn } from "@/lib/utils";

export const Tabs = T.Root;
export const TabsList = ({ className, ...p }: T.TabsListProps) => <T.List className={cn("inline-flex gap-1 rounded-md border border-border bg-surface p-1", className)} {...p} />;
export const TabsTrigger = ({ className, ...p }: T.TabsTriggerProps) => (
  <T.Trigger className={cn("rounded px-3 py-1 text-xs font-medium text-muted data-[state=active]:bg-surface-2 data-[state=active]:text-fg", className)} {...p} />
);
export const TabsContent = ({ className, ...p }: T.TabsContentProps) => <T.Content className={cn("mt-4 focus:outline-none", className)} {...p} />;
