import type { Tone } from '@/lib/format';

export function Status({ value: [label, tone] }: { value: [string, Tone] }) {
  return <span className="status" data-tone={tone}>{label}</span>;
}
