import { getPath, type Insights } from "./data";
import { fmtGt, fmtInt, fmtNum, fmtPct, fmtSig2 } from "./format";

const FORMATS: Record<string, (v: number) => string> = {
  int: fmtInt,
  gt: (v) => fmtGt(v, 1),
  gt2: (v) => fmtGt(v, 2),
  pct: (v) => fmtPct(v, 1),          // value already a percentage
  frac: (v) => `${fmtNum(Math.abs(v) * 100, 0)}%`, // fraction -> percentage, sign dropped
  ratio: (v) => `${fmtNum(v, 1)}×`,
  num1: (v) => fmtNum(v, 1),
  num2: (v) => fmtNum(v, 2),
  sig2: fmtSig2,
  year: (v) => String(Math.round(v)),
  abs1: (v) => fmtNum(Math.abs(v), 1),
};

/** Fill every [data-bind] element from the insights file (so no figure in the prose is typed by hand). */
export function bindInsights(root: ParentNode, insights: Insights, extra: Record<string, unknown> = {}): void {
  const source = { ...insights, ...extra };
  root.querySelectorAll<HTMLElement>("[data-bind]").forEach((el) => {
    const value = getPath(source, el.dataset.bind as string);
    if (value == null) return; // keep the static fallback text
    const fmt = el.dataset.fmt;
    el.textContent = typeof value === "number" && fmt && FORMATS[fmt] ? FORMATS[fmt](value) : String(value);
  });
}
