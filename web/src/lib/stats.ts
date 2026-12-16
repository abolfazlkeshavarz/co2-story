import type { FieldKey, Panel } from "./data";

/** Regions in the order used by every chart (largest emitter first). */
export const REGION_ORDER = ["Asia", "Americas", "Europe", "Africa", "Oceania"] as const;

export const yearIndex = (panel: Panel, year: number) => year - panel.years[0];

export interface Agg { value: number; pop: number; n: number; }

/**
 * Per-person emissions of a group of countries: total emissions divided by
 * total population, counting only countries that have both numbers
 * (and, optionally, consumption data too, so two accounts are comparable).
 */
export function perCapita(
  panel: Panel, key: "r" | "sr", field: "co2" | "cons", year: number, requireBoth = false,
): Map<string, Agg> {
  const i = yearIndex(panel, year);
  const out = new Map<string, { mt: number; pop: number; n: number }>();
  for (const [iso, cols] of Object.entries(panel.data)) {
    const mt = cols[field][i], pop = cols.pop[i];
    if (mt == null || !pop) continue;
    if (requireBoth && (cols.co2[i] == null || cols.cons[i] == null)) continue;
    const g = panel.countries[iso][key];
    const cur = out.get(g) ?? { mt: 0, pop: 0, n: 0 };
    cur.mt += mt; cur.pop += pop; cur.n += 1;
    out.set(g, cur);
  }
  return new Map([...out].map(([g, v]) => [g, { value: (v.mt * 1e6) / v.pop, pop: v.pop, n: v.n }]));
}

/** Sum of a field per group (Mt CO2 or people) for one year. */
export function sumBy(panel: Panel, key: "r" | "sr", field: FieldKey, year: number): Map<string, number> {
  const i = yearIndex(panel, year);
  const out = new Map<string, number>();
  for (const [iso, cols] of Object.entries(panel.data)) {
    const v = cols[field][i];
    if (v == null) continue;
    const g = panel.countries[iso][key];
    out.set(g, (out.get(g) ?? 0) + v);
  }
  return out;
}

/** Largest-remainder rounding so the parts add up to exactly `total`. */
export function largestRemainder(shares: number[], total = 100): number[] {
  const sum = shares.reduce((a, b) => a + b, 0) || 1;
  const exact = shares.map((s) => (s / sum) * total);
  const floors = exact.map(Math.floor);
  let left = total - floors.reduce((a, b) => a + b, 0);
  exact.map((e, i) => ({ i, r: e - floors[i] })).sort((a, b) => b.r - a.r).forEach(({ i }) => { if (left-- > 0) floors[i] += 1; });
  return floors;
}

/** Stable pseudo-random number in [0, 1) from a string (for repeatable jitter). */
export function hash01(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); }
  return ((h >>> 0) % 10000) / 10000;
}
