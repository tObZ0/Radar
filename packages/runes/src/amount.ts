/** Decimal string ("1,000.5") to integer atoms. Throws a user-readable error. */
export function parseAmount(input: string, divisibility: number): bigint {
  const m = /^(\d+)(?:\.(\d+))?$/.exec(input.replace(/[,\s]/g, ""));
  if (!m) throw new Error("Enter a positive number");
  const frac = m[2] ?? "";
  if (frac.length > divisibility) throw new Error(divisibility ? `At most ${divisibility} decimal place${divisibility === 1 ? "" : "s"}` : "Whole numbers only while decimals is 0");
  return BigInt(m[1]! + frac.padEnd(divisibility, "0"));
}

export function formatAmount(atoms: bigint, divisibility: number): string {
  const s = atoms.toString().padStart(divisibility + 1, "0");
  const cut = s.length - divisibility;
  const frac = s.slice(cut).replace(/0+$/, "");
  return s.slice(0, cut).replace(/\B(?=(\d{3})+$)/g, ",") + (frac ? "." + frac : "");
}
