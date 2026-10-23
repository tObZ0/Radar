"use client";
import * as S from "@radix-ui/react-switch";
export function Switch(p: S.SwitchProps) {
  return (
    <S.Root className="relative h-5 w-9 shrink-0 rounded-full border border-border bg-surface-2 transition-colors data-[state=checked]:bg-primary" {...p}>
      <S.Thumb className="block size-4 translate-x-0.5 rounded-full bg-fg transition-transform data-[state=checked]:translate-x-4 data-[state=checked]:bg-primary-fg" />
    </S.Root>
  );
}
