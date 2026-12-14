/** JSON.stringify that writes bigint as decimal strings and Prisma Decimals via toFixed(). */
export function stringify(v: unknown): string {
  return JSON.stringify(v, (_k, x) => {
    if (typeof x === "bigint") return x.toString();
    if (x && typeof x === "object" && (x as object).constructor?.name === "Decimal") return (x as { toFixed: () => string }).toFixed();
    return x;
  });
}
