/** How Admin › Models shows numbers, on the server page and in its client table. */

/** A price per million tokens: $0.15, $2.50, $0.30, $0.075, $0.03. */
export function price(n: number | null): string {
  if (n === null) return "—";
  if (n >= 0.1 || n === 0) return `$${n.toFixed(2)}`;
  const three = n.toFixed(3);
  return `$${three.endsWith("0") ? n.toFixed(2) : three}`;
}

export function context(n: number | null): string {
  if (n === null) return "—";
  return n >= 1_000_000 ? `${(n / 1_000_000).toFixed(n % 1_000_000 ? 1 : 0)}M` : `${Math.round(n / 1000)}K`;
}
