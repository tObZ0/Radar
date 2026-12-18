/** JSON-safe conversion: BigInt and Prisma.Decimal → exact strings, Date → ISO, Bytes dropped. */
export function plain<T>(v: T): unknown {
  return JSON.parse(
    JSON.stringify(v, function (this: Record<string, unknown>, k, x) {
      // Read the raw holder value: JSON.stringify has already applied Decimal#toJSON (which may use exponent notation).
      const raw = this[k] as { toFixed?: (d?: number) => string; d?: unknown } | undefined;
      if (raw && typeof raw === "object" && typeof raw.toFixed === "function" && typeof raw.d === "object") return raw.toFixed();
      if (typeof x === "bigint") return x.toString();
      if (x && typeof x === "object" && x.type === "Buffer" && Array.isArray(x.data)) return undefined;
      return x;
    }),
  );
}
