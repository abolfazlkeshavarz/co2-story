import { axisBottom, max, quantile, scaleBand, scaleLinear, scaleLog, ascending } from "d3";
import { responsive, isNarrow } from "../lib/chart";
import { h, segmented } from "../lib/dom";
import { makeSvg, yearSelect, labelled } from "../lib/kit";
import { fmtNum, fmtPop } from "../lib/format";
import { hideTip, showTip } from "../lib/tooltip";
import { REGION_ORDER, hash01, yearIndex } from "../lib/stats";
import type { Meta, Panel } from "../lib/data";

type Scale = "linear" | "log";
type Size = "big" | "all";

interface Pt { iso: string; name: string; v: number; pop: number; region: string; }

/** Box plot with every country drawn as a jittered dot, by region. */
export function mountBoxplot(root: HTMLElement, panel: Panel, meta: Meta): void {
  let year = meta.last_year;
  let scale: Scale = "linear";
  let size: Size = "big";
  let lastWidth = 0;
  const yearCtl = yearSelect(panel.years, year, (y) => { year = y; draw(lastWidth); });
  const scaleCtl = segmented<Scale>("Axis", [{ value: "linear", text: "Linear" }, { value: "log", text: "Logarithmic" }], scale, (v) => { scale = v; draw(lastWidth); });
  const sizeCtl = segmented<Size>("Countries", [{ value: "big", text: "1 million people or more" }, { value: "all", text: "All with data" }], size, (v) => { size = v; draw(lastWidth); });
  const chart = h("div", { class: "chart" });
  const status = h("p", { class: "status-line", "aria-live": "polite" });
  root.append(h("div", { class: "controls" }, yearCtl.el, labelled("Axis", scaleCtl), labelled("Countries", sizeCtl)), chart, status);

  function points(): Pt[] {
    const i = yearIndex(panel, year);
    const out: Pt[] = [];
    for (const [iso, cols] of Object.entries(panel.data)) {
      const v = cols.co2pc[i], pop = cols.pop[i];
      if (v == null || v <= 0 || !pop) continue;
      if (size === "big" && pop < 1_000_000) continue;
      out.push({ iso, name: panel.countries[iso].n, v, pop, region: panel.countries[iso].r });
    }
    return out;
  }

  function draw(width: number) {
    lastWidth = width;
    if (!width) return;
    const narrow = isNarrow(width);
    const pts = points();
    const groups = REGION_ORDER.map((r) => {
      const vals = pts.filter((p) => p.region === r).map((p) => p.v).sort(ascending);
      const q1 = quantile(vals, 0.25) ?? 0, med = quantile(vals, 0.5) ?? 0, q3 = quantile(vals, 0.75) ?? 0;
      const iqr = q3 - q1;
      const lo = vals.find((v) => v >= q1 - 1.5 * iqr) ?? q1;
      const hi = [...vals].reverse().find((v) => v <= q3 + 1.5 * iqr) ?? q3;
      return { region: r, pts: pts.filter((p) => p.region === r), n: vals.length, q1, med, q3, lo, hi };
    }).filter((g) => g.n > 0);

    const m = { top: 30, right: 20, bottom: 44, left: narrow ? 86 : 104 };
    const bandH = narrow ? 66 : 76;
    const iw = width - m.left - m.right, ih = groups.length * bandH;
    const height = m.top + ih + m.bottom;
    const top = max(pts, (p) => p.v) ?? 1;
    const minV = Math.min(...pts.map((p) => p.v));
    const x = scale === "log"
      ? scaleLog().domain([Math.max(0.01, minV * 0.8), top * 1.2]).range([0, iw])
      : scaleLinear().domain([0, top * 1.05]).nice().range([0, iw]);
    const y = scaleBand<string>().domain(groups.map((g) => g.region)).range([0, ih]).padding(0.18);

    const svg = makeSvg(chart, width, height, `Box plot with one dot per country showing CO2 per person in ${year}, grouped by region. Boxes span the middle half of countries and the line inside each box is the median.`);
    const g = svg.append("g").attr("transform", `translate(${m.left},${m.top})`);
    const ticks = scale === "log" ? [0.1, 0.3, 1, 3, 10, 30].filter((t) => t >= x.domain()[0] && t <= x.domain()[1]) : x.ticks(narrow ? 5 : 8);
    g.append("g").attr("class", "grid").attr("transform", `translate(0,${ih})`).call(axisBottom(x).tickValues(ticks).tickSize(-ih).tickFormat(() => ""));
    g.append("g").attr("class", "axis").attr("transform", `translate(0,${ih})`).call(axisBottom(x).tickValues(ticks).tickFormat((d) => fmtNum(Number(d), Number(d) < 1 ? 1 : 0)).tickSizeOuter(0));
    g.append("text").attr("class", "axis-title").attr("x", iw).attr("y", ih + 38).attr("text-anchor", "end").text(`t CO₂ per person in ${year}${scale === "log" ? " (log scale)" : ""} →`);

    groups.forEach((grp) => {
      const row = g.append("g").attr("class", "box-row").attr("transform", `translate(0,${y(grp.region)})`);
      const mid = y.bandwidth() / 2, boxH = y.bandwidth() * 0.46;
      row.append("text").attr("class", "row-label").attr("x", -10).attr("y", mid - 6).attr("text-anchor", "end").attr("dominant-baseline", "central").text(grp.region);
      row.append("text").attr("class", "row-sub").attr("x", -10).attr("y", mid + 10).attr("text-anchor", "end").attr("dominant-baseline", "central").text(`${grp.n} countries`);
      row.append("line").attr("class", "whisker").attr("x1", x(grp.lo)).attr("x2", x(grp.hi)).attr("y1", mid).attr("y2", mid);
      row.append("rect").attr("class", "box").attr("x", x(grp.q1)).attr("width", Math.max(1, x(grp.q3) - x(grp.q1))).attr("y", mid - boxH / 2).attr("height", boxH).attr("rx", 3)
        .on("pointerenter pointerdown pointermove", (e: PointerEvent) => showTip(`<div class="tt-title">${grp.region}, ${year}</div><table><tr><td>Median</td><td>${fmtNum(grp.med, 1)} t</td></tr><tr><td>Middle half</td><td>${fmtNum(grp.q1, 1)}–${fmtNum(grp.q3, 1)} t</td></tr><tr><td>Countries</td><td>${grp.n}</td></tr></table>`, e.clientX, e.clientY))
        .on("pointerleave", (e: PointerEvent) => { if (e.pointerType === "mouse") hideTip(); });
      row.append("line").attr("class", "median").attr("x1", x(grp.med)).attr("x2", x(grp.med)).attr("y1", mid - boxH / 2).attr("y2", mid + boxH / 2);
      row.selectAll("circle.pt").data(grp.pts).join("circle").attr("class", `pt r-${grp.region}`)
        .attr("cx", (d) => x(d.v)).attr("cy", (d) => mid + (hash01(d.iso) - 0.5) * (y.bandwidth() * 0.9)).attr("r", narrow ? 3 : 3.6)
        .on("pointerenter pointerdown pointermove", (e: PointerEvent, d) => showTip(`<div class="tt-title">${d.name}, ${year}</div><table><tr><td>CO₂ per person</td><td>${fmtNum(d.v, 1)} t</td></tr><tr><td>Population</td><td>${fmtPop(d.pop)}</td></tr></table>`, e.clientX, e.clientY))
        .on("pointerleave", (e: PointerEvent) => { if (e.pointerType === "mouse") hideTip(); });
      const peak = [...grp.pts].sort((a, b) => b.v - a.v)[0];
      if (peak) row.append("text").attr("class", "peak-label").attr("x", Math.min(iw, x(peak.v) + 7)).attr("y", mid + (hash01(peak.iso) - 0.5) * (y.bandwidth() * 0.9) - 9).attr("text-anchor", x(peak.v) > iw - 80 ? "end" : "start").text(`${peak.name} ${fmtNum(peak.v, 1)}`);
    });
    status.innerHTML = `<strong>${year}:</strong> ${pts.length} countries. The box spans the middle half of countries (25th to 75th percentile) and the vertical line is the median; whiskers reach the furthest country within 1.5 box-lengths. Dots are placed at a repeatable random height, which carries no meaning. Each country counts once, regardless of population.`;
  }
  responsive(chart, draw);
}
