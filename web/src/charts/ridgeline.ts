import { area, axisBottom, curveBasis, interpolateBlues, line, max, scaleLinear, scaleLog } from "d3";
import { responsive, isNarrow } from "../lib/chart";
import { h, segmented } from "../lib/dom";
import { makeSvg, labelled } from "../lib/kit";
import { fmtNum } from "../lib/format";
import { yearIndex } from "../lib/stats";
import type { Meta, Panel } from "../lib/data";

type Weight = "countries" | "people";

const LOG_MIN = -1.1, LOG_MAX = 1.7, STEPS = 140, BANDWIDTH = 0.13;

/** Ridgeline: how per-person emissions are distributed across countries, one ridge per year (kernel density on a log axis). */
export function mountRidgeline(root: HTMLElement, panel: Panel, meta: Meta): void {
  let weight: Weight = "countries";
  let lastWidth = 0;
  const ctl = segmented<Weight>("Each ridge counts", [{ value: "countries", text: "Countries (equal weight)" }, { value: "people", text: "People (weighted by population)" }], weight, (v) => { weight = v; draw(lastWidth); });
  const chart = h("div", { class: "chart" });
  const status = h("p", { class: "status-line", "aria-live": "polite" });
  root.append(h("div", { class: "controls" }, labelled("Each ridge counts", ctl)), chart, status);

  const years: number[] = [];
  for (let y = panel.years[0]; y <= meta.last_year; y += 2) years.push(y);
  if (years.at(-1) !== meta.last_year) years.push(meta.last_year);

  function density(year: number): { dens: number[]; median: number } {
    const i = yearIndex(panel, year);
    const obs: { v: number; w: number }[] = [];
    for (const cols of Object.values(panel.data)) {
      const v = cols.co2pc[i], pop = cols.pop[i];
      if (v == null || v <= 0 || !pop || pop < 1_000_000) continue;
      obs.push({ v: Math.log10(v), w: weight === "people" ? pop : 1 });
    }
    const total = obs.reduce((a, o) => a + o.w, 0);
    const dens = Array.from({ length: STEPS }, (_, k) => {
      const gx = LOG_MIN + ((LOG_MAX - LOG_MIN) * k) / (STEPS - 1);
      let s = 0;
      for (const o of obs) { const z = (gx - o.v) / BANDWIDTH; s += (o.w / total) * Math.exp(-0.5 * z * z); }
      return s / (BANDWIDTH * Math.sqrt(2 * Math.PI));
    });
    const sorted = [...obs].sort((a, b) => a.v - b.v);
    let run = 0, median = sorted[0]?.v ?? 0;
    for (const o of sorted) { run += o.w; if (run >= total / 2) { median = o.v; break; } }
    return { dens, median };
  }

  function draw(width: number) {
    lastWidth = width;
    if (!width) return;
    const narrow = isNarrow(width);
    const all = years.map((y) => ({ year: y, ...density(y) }));
    const peak = max(all, (d) => max(d.dens) ?? 0) ?? 1;
    const m = { top: 24, right: 16, bottom: 46, left: narrow ? 44 : 58 };
    const step = narrow ? 18 : 24;
    const ridgeH = step * 2.5;
    const iw = width - m.left - m.right, ih = step * (all.length - 1) + ridgeH;
    const height = m.top + ih + m.bottom;
    const x = scaleLog().domain([10 ** LOG_MIN, 10 ** LOG_MAX]).range([0, iw]);
    const xs = (k: number) => ((k / (STEPS - 1)) * iw);
    const hScale = scaleLinear().domain([0, peak]).range([0, ridgeH]);

    const svg = makeSvg(chart, width, height, `Ridgeline plot: one density curve per year from ${years[0]} to ${years.at(-1)} showing how CO2 per person is spread across countries${weight === "people" ? ", weighted by population" : ""}. The horizontal axis is logarithmic.`);
    const g = svg.append("g").attr("transform", `translate(${m.left},${m.top})`);
    const ticks = [0.1, 0.3, 1, 3, 10, 30];
    g.append("g").attr("class", "grid").attr("transform", `translate(0,${ih})`).call(axisBottom(x).tickValues(ticks).tickSize(-ih).tickFormat(() => ""));
    g.append("g").attr("class", "axis").attr("transform", `translate(0,${ih})`).call(axisBottom(x).tickValues(ticks).tickFormat((d) => fmtNum(Number(d), Number(d) < 1 ? 1 : 0)).tickSizeOuter(0));
    g.append("text").attr("class", "axis-title").attr("x", iw).attr("y", ih + 38).attr("text-anchor", "end").text("t CO₂ per person per year (log scale) →");

    const ar = area<number>().x((_, k) => xs(k)).y0(0).y1((d) => -hScale(d)).curve(curveBasis);
    const ln = line<number>().x((_, k) => xs(k)).y((d) => -hScale(d)).curve(curveBasis);
    all.forEach((d, idx) => {
      const baseY = idx * step + ridgeH;
      const t = idx / (all.length - 1);
      const row = g.append("g").attr("class", "ridge").attr("transform", `translate(0,${baseY})`);
      row.append("path").attr("class", "ridge-fill").attr("d", ar(d.dens)).attr("fill", interpolateBlues(0.25 + 0.6 * t));
      row.append("path").attr("class", "ridge-line").attr("d", ln(d.dens));
      const mx = x(10 ** d.median);
      row.append("line").attr("class", "ridge-median").attr("x1", mx).attr("x2", mx).attr("y1", 0).attr("y2", -hScale(peak) * 0.35);
      if (idx % 2 === 0 || idx === all.length - 1) row.append("text").attr("class", "row-label num").attr("x", -8).attr("y", -2).attr("text-anchor", "end").text(d.year);
    });
    const first = all[0], last = all.at(-1) as (typeof all)[number];
    status.innerHTML = `The <strong>median</strong> (short tick on each ridge) moves from <strong>${fmtNum(10 ** first.median, 1)} t</strong> in ${first.year} to <strong>${fmtNum(10 ** last.median, 1)} t</strong> in ${last.year} ${weight === "people" ? "for the typical person" : "for the typical country"}. Only countries with at least 1 million people are used; a smoothing bandwidth of ${BANDWIDTH} (in log₁₀ units) is applied, so the curves are estimates, not counts. Lower ridges are later years.`;
  }
  responsive(chart, draw);
}
