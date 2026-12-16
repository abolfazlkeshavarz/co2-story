import { axisBottom, interpolateOranges, max, scaleBand, scaleSequentialSqrt } from "d3";
import { responsive, isNarrow } from "../lib/chart";
import { h, segmented } from "../lib/dom";
import { makeSvg, labelled } from "../lib/kit";
import { fmtNum, shortName } from "../lib/format";
import { hideTip, showTip } from "../lib/tooltip";
import { sumBy, yearIndex } from "../lib/stats";
import type { Panel } from "../lib/data";

type Metric = "pc" | "total";

/** Heatmap: UN sub-regions (rows) by year (columns); colour is CO2 per person or total CO2. */
export function mountHeatmap(root: HTMLElement, panel: Panel): void {
  let metric: Metric = "pc";
  let lastWidth = 0;
  const years = panel.years;

  const grid = (m: Metric): { sr: string; region: string; values: (number | null)[] }[] => {
    const subs = new Map<string, string>();
    Object.values(panel.countries).forEach((c) => subs.set(c.sr, c.r));
    const byYear = years.map((y) => ({ co2: sumBy(panel, "sr", "co2", y), pop: popWithCo2(y) }));
    return [...subs].map(([sr, region]) => ({
      sr, region,
      values: byYear.map(({ co2, pop }) => {
        const c = co2.get(sr);
        if (c == null) return null;
        return m === "pc" ? (pop.get(sr) ? (c * 1e6) / (pop.get(sr) as number) : null) : c;
      }),
    }));
  };
  // population of only those countries that have an emissions value, so the ratio is like for like
  function popWithCo2(year: number): Map<string, number> {
    const i = yearIndex(panel, year);
    const out = new Map<string, number>();
    for (const [iso, cols] of Object.entries(panel.data)) {
      if (cols.co2[i] == null || !cols.pop[i]) continue;
      const sr = panel.countries[iso].sr;
      out.set(sr, (out.get(sr) ?? 0) + (cols.pop[i] as number));
    }
    return out;
  }

  const ctl = segmented<Metric>("Colour shows", [
    { value: "pc", text: "Per person" },
    { value: "total", text: "Total" },
  ], metric, (v) => { metric = v; draw(lastWidth); });
  const chart = h("div", { class: "chart" });
  const status = h("p", { class: "status-line", "aria-live": "polite" });
  root.append(h("div", { class: "controls" }, labelled("Colour shows", ctl)), chart, status);

  function draw(width: number) {
    lastWidth = width;
    if (!width) return;
    const narrow = isNarrow(width);
    const rows = grid(metric).sort((a, b) => (b.values.at(-1) ?? 0) - (a.values.at(-1) ?? 0));
    const m = { top: 30, right: 12, bottom: 64, left: narrow ? 118 : 214 };
    const rowH = narrow ? 22 : 24;
    const iw = width - m.left - m.right, ih = rows.length * rowH;
    const height = m.top + ih + m.bottom;
    const x = scaleBand<number>().domain(years).range([0, iw]).paddingInner(0.04);
    const y = scaleBand<string>().domain(rows.map((r) => r.sr)).range([0, ih]).paddingInner(0.08);
    const top = max(rows, (r) => max(r.values.filter((v): v is number => v != null)) ?? 0) ?? 1;
    const color = scaleSequentialSqrt(interpolateOranges).domain([0, top]);
    const unit = metric === "pc" ? "t CO₂ per person" : "Mt CO₂";

    const svg = makeSvg(chart, width, height, `Heatmap of ${unit} for ${rows.length} world sub-regions from ${years[0]} to ${years.at(-1)}. Darker cells are higher values.`);
    const defs = svg.append("defs");
    const grad = defs.append("linearGradient").attr("id", `hm-grad-${metric}`);
    for (let i = 0; i <= 10; i++) grad.append("stop").attr("offset", `${i * 10}%`).attr("stop-color", color((top * i) / 10));
    const g = svg.append("g").attr("transform", `translate(${m.left},${m.top})`);
    g.append("text").attr("class", "axis-title").attr("x", -m.left + 4).attr("y", -12).text(`${unit}, by sub-region and year`);

    const row = g.selectAll("g.hm-row").data(rows).join("g").attr("class", "hm-row").attr("transform", (d) => `translate(0,${y(d.sr)})`);
    row.append("text").attr("class", "row-label").attr("x", -8).attr("y", y.bandwidth() / 2).attr("text-anchor", "end").attr("dominant-baseline", "central")
      .text((d) => (narrow ? shortName(d.sr, 18) : d.sr));
    row.selectAll("rect.cell").data((d) => d.values.map((v, i) => ({ v, year: years[i], sr: d.sr }))).join("rect")
      .attr("class", (d) => (d.v == null ? "cell nodata" : "cell"))
      .attr("x", (d) => x(d.year) ?? 0).attr("width", x.bandwidth()).attr("height", y.bandwidth())
      .attr("fill", (d) => (d.v == null ? null : color(d.v)))
      .on("pointerenter pointerdown pointermove", (e: PointerEvent, d) =>
        showTip(`<div class="tt-title">${d.sr}, ${d.year}</div><table><tr><td>${unit}</td><td>${d.v == null ? "no data" : fmtNum(d.v, metric === "pc" ? 1 : 0)}</td></tr></table>`, e.clientX, e.clientY))
      .on("pointerleave", (e: PointerEvent) => { if (e.pointerType === "mouse") hideTip(); });

    const ticks = years.filter((yr) => yr % 10 === 0 || (!narrow && yr === years.at(-1)));
    g.append("g").attr("class", "axis").attr("transform", `translate(0,${ih + 4})`).call(axisBottom(x).tickValues(ticks).tickSize(0)).select(".domain").remove();

    // colour legend
    const lw = Math.min(260, iw), ly = ih + 36;
    g.append("rect").attr("class", "legend-ramp").attr("x", 0).attr("y", ly).attr("width", lw).attr("height", 10).attr("fill", `url(#hm-grad-${metric})`);
    g.append("text").attr("class", "legend-label").attr("x", 0).attr("y", ly + 24).text("0");
    g.append("text").attr("class", "legend-label").attr("x", lw).attr("y", ly + 24).attr("text-anchor", "end").text(`${fmtNum(top, metric === "pc" ? 0 : 0)} ${metric === "pc" ? "t" : "Mt"} (square-root scale)`);

    status.innerHTML = `Rows are sorted by the latest year. The colour scale is a <strong>square root</strong> scale so that small values are still distinguishable from zero. Grey cells have no data.`;
  }
  responsive(chart, draw);
}
