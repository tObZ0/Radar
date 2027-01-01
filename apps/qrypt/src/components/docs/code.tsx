import { CopyButton } from "@/components/ui/copy-button";
import { examples } from "@/lib/examples";

export function Code({ title, children }: { title: string; children: string }) {
  return (
    <figure className="my-6 overflow-hidden rounded-xl border border-border bg-surface">
      <figcaption className="flex items-center justify-between gap-3 border-b border-border py-1.5 pr-1.5 pl-4">
        <span className="font-mono text-[13px] text-muted">{title}</span>
        <CopyButton variant="ghost" value={children} label="Copy" />
      </figcaption>
      <pre tabIndex={0} aria-label={title} className="max-h-[34rem] overflow-auto p-4 font-mono text-[13px] leading-6 text-fg"><code>{children}</code></pre>
    </figure>
  );
}

/** Shows a file that the test suite runs or compiles. */
export function Example({ file }: { file: keyof typeof examples }) {
  return <Code title={file}>{examples[file]}</Code>;
}

export function Scroll({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="my-6 overflow-x-auto" tabIndex={0} role="region" aria-label={label}>{children}</div>;
}
