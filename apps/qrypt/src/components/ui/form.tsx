"use client";
import { useId, type ReactNode, type TextareaHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

export function Segmented<T extends string>(props: {
  legend: ReactNode;
  value: T;
  options: readonly { value: T; label: string; note?: string }[];
  onChange: (value: T) => void;
  disabled?: boolean;
}) {
  const name = useId();
  return (
    <fieldset disabled={props.disabled} className="min-w-0">
      <legend className="mb-2 text-sm font-medium">{props.legend}</legend>
      <div className="flex flex-wrap gap-2">
        {props.options.map((o) => (
          <label
            key={o.value}
            className={cn(
              "relative flex min-h-11 flex-col justify-center rounded-lg border px-3.5 py-1.5 text-sm transition-colors has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ice",
              o.value === props.value ? "border-violet-text bg-violet/15 text-fg" : "border-border-strong/70 text-muted hover:text-fg",
              props.disabled && "opacity-50",
            )}
          >
            <input type="radio" name={name} className="absolute inset-0 opacity-0" checked={o.value === props.value} onChange={() => props.onChange(o.value)} />
            <span className="font-medium">{o.label}</span>
            {o.note && <span className="text-xs text-muted">{o.note}</span>}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

interface TextAreaProps extends Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, "onChange"> {
  label: ReactNode;
  value: string;
  onChange: (value: string) => void;
  hint?: ReactNode;
  error?: string | null;
  mono?: boolean;
  action?: ReactNode;
}

export function TextArea({ label, value, onChange, hint, error, mono, action, className, ...props }: TextAreaProps) {
  const id = useId();
  return (
    <div>
      <div className="mb-2 flex min-h-9 flex-wrap items-center justify-between gap-2">
        <label htmlFor={id} className="text-sm font-medium">{label}</label>
        {action}
      </div>
      <textarea
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={!!error || undefined}
        aria-describedby={`${id}-hint`}
        spellCheck={!mono}
        autoComplete="off"
        autoCapitalize="off"
        className={cn(
          "block w-full resize-y rounded-lg border bg-bg px-3.5 py-3 text-base leading-6 placeholder:text-muted/80 sm:text-sm",
          mono && "font-mono break-all sm:text-[13px]",
          error ? "border-danger" : "border-border-strong/70",
          className,
        )}
        {...props}
      />
      <p id={`${id}-hint`} className={cn("mt-1.5 min-h-5 text-[13px]", error ? "text-danger" : "text-muted")}>{error ?? hint}</p>
    </div>
  );
}
