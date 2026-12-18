import { Slot } from "@radix-ui/react-slot";
import * as React from "react";
import { cn } from "@/lib/utils";

const variants = {
  primary: "bg-ink text-paper hover:bg-ink-2 shadow-soft",
  bronze: "bg-bronze text-[#fbf7f1] hover:bg-bronze-2 shadow-soft",
  outline: "border border-rule-strong bg-raised text-ink hover:border-stone-2 hover:bg-sunk/60",
  ghost: "text-ink-2 hover:bg-sunk hover:text-ink",
  danger: "border border-rust/40 text-rust hover:bg-rust/10",
};
const sizes = { sm: "h-8 px-3 text-[13px] rounded-lg", md: "h-10 px-4 text-sm rounded-xl", icon: "h-9 w-9 rounded-xl" };

export type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: keyof typeof variants; size?: keyof typeof sizes; asChild?: boolean };

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(({ className, variant = "outline", size = "md", asChild, ...props }, ref) => {
  const C = asChild ? Slot : "button";
  return (
    <C
      ref={ref}
      className={cn(
        "inline-flex select-none items-center justify-center gap-2 whitespace-nowrap font-medium transition-[background-color,border-color,color,transform] duration-150 active:translate-y-px disabled:pointer-events-none disabled:opacity-45 [&_svg]:size-4 [&_svg]:shrink-0",
        variants[variant],
        sizes[size],
        className,
      )}
      {...props}
    />
  );
});
Button.displayName = "Button";
