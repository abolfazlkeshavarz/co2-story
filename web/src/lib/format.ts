const nf = (digits: number) => new Intl.NumberFormat("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
const cache = new Map<number, Intl.NumberFormat>();
function fmt(digits: number) {
  let f = cache.get(digits);
  if (!f) { f = nf(digits); cache.set(digits, f); }
  return f;
}

export const fmtNum = (x: number, digits = 0) => fmt(digits).format(x);
/** Million tonnes -> gigatonnes with one decimal. */
export const fmtGt = (mt: number, digits = 1) => fmt(digits).format(mt / 1000);
export const fmtPct = (x: number, digits = 1) => `${fmt(digits).format(x)}%`;
export const fmtInt = (x: number) => fmt(0).format(Math.round(x));
/** Two significant figures: 355 -> 360, 12.4 -> 12. */
export function fmtSig2(x: number): string {
  if (x === 0) return "0";
  const mag = Math.pow(10, Math.floor(Math.log10(Math.abs(x))) - 1);
  return fmt(0).format(Math.round(x / mag) * mag);
}
/** Compact money for axes: 12000 -> "$12k". */
export function fmtMoneyShort(x: number): string {
  return x >= 1000 ? `$${fmt(0).format(x / 1000)}k` : `$${fmt(0).format(x)}`;
}
/** Compact population: 1,419,000,000 -> "1.4 bn". */
export function fmtPop(x: number): string {
  if (x >= 1e9) return `${fmt(2).format(x / 1e9)} bn`;
  if (x >= 1e6) return `${fmt(1).format(x / 1e6)} m`;
  if (x >= 1e3) return `${fmt(0).format(x / 1e3)} k`;
  return fmt(0).format(x);
}

const SHORT: Record<string, string> = {
  "United Arab Emirates": "UAE", "United States": "USA", "United Kingdom": "UK",
  "Democratic Republic of Congo": "DR Congo", "Trinidad and Tobago": "Trinidad & Tobago",
  "Central African Republic": "C. African Rep.", "Bosnia and Herzegovina": "Bosnia & Herz.",
};
/** Shortens long country names for narrow axes. */
export function shortName(name: string, max = 15): string {
  const s = SHORT[name] ?? name;
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}
