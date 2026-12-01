// Minimal EIP-712 encodeType for parity tests (primary type, then referenced types sorted by name).
type Field = { readonly name: string; readonly type: string };
export function encodeType(primary: string, types: Record<string, readonly Field[]>): string {
  const deps = new Set<string>();
  const walk = (t: string) => {
    for (const f of types[t] ?? []) {
      const base = f.type.replace(/\[\]$/, "");
      if (types[base] && base !== primary && !deps.has(base)) { deps.add(base); walk(base); }
    }
  };
  walk(primary);
  const fmt = (t: string) => `${t}(${(types[t] ?? []).map((f) => `${f.type} ${f.name}`).join(",")})`;
  return [primary, ...[...deps].sort()].map(fmt).join("");
}
