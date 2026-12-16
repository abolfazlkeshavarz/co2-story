import { hierarchy, pack } from "d3";
import { responsive, isNarrow } from "../lib/chart";
import { h, segmented } from "../lib/dom";
import { makeSvg, regionLegend, yearSelect, labelled } from "../lib/kit";
import { fmtNum, fmtPop, shortName } from "../lib/format";
import { hideTip, showTip } from "../lib/tooltip";
import { REGION_ORDER, yearIndex } from "../lib/stats";
import type { Meta, Panel } from "../lib/data";

type Metric = "co2" | "pop";
interface Node { name: string; region?: string; value?: number; co2?: number; pop?: number; children?: Node[]; }

/** Circle packing: every country is a circle, grouped by region; area is CO2 or population. */
export function mountPacking(root: HTMLElement, panel: Panel, meta: Meta): void {
  let metric: Metric = "co2";
  let year = meta.last_year;
  let lastWidth = 0;
  const yearCtl = yearSelect(panel.years, year, (y) => { year = y; draw(lastWidth); });
  const ctl = segmented<Metric>("Circle area shows", [{ value: "co2", text: "CO₂ emitted" }, { value: "pop", text: "Population" }], metric, (v) => { metric = v; draw(lastWidth); });
  const chart = h("div", { class: "chart" });
  const status = h("p", { class: "status-line", "aria-live": "polite" });
  const legend = h("div");
  legend.innerHTML = regionLegend(REGION_ORDER);
  root.append(h("div", { class: "controls" }, labelled("Circle area shows", ctl), yearCtl.el), legend, chart, status);

  function draw(width: number) {
    lastWidth = width;
    if (!width) return;
    const i = yearIndex(panel, year);
    const byRegion = new Map<string, Node[]>();
    for (const [iso, cols] of Object.entries(panel.data)) {
      const co2 = cols.co2[i], pop = cols.pop[i];
      const v = metric === "co2" ? co2 : pop;
      if (!v || v <= 0) continue;
      const c = panel.countries[iso];
      const list = byRegion.get(c.r) ?? [];
      list.push({ name: c.n, region: c.r, value: v, co2: co2 ?? undefined, pop: pop ?? undefined });
      byRegion.set(c.r, list);
    }
    const root_: Node = { name: "World", children: REGION_ORDER.map((r) => ({ name: r, children: byRegion.get(r) ?? [] })) };
    const size = Math.min(width, isNarrow(width) ? 420 : 600);
    const tree = pack<Node>().size([size, size]).padding((d) => (d.depth === 0 ? 6 : 1.5))(hierarchy(root_).sum((d) => d.value ?? 0));
    const svg = makeSvg(chart, width, size, `Circle packing of countries grouped by region. Circle area shows ${metric === "co2" ? "CO2 emissions" : "population"} in ${year}.`);
    const g = svg.append("g").attr("transform", `translate(${(width - size) / 2},0)`);
    g.selectAll("circle.region").data(tree.children ?? []).join("circle").attr("class", "region-ring").attr("cx", (d) => d.x).attr("cy", (d) => d.y).attr("r", (d) => d.r);
    const leaves = tree.leaves();
    g.selectAll("circle.country").data(leaves).join("circle").attr("class", (d) => `country r-${d.data.region}`)
      .attr("cx", (d) => d.x).attr("cy", (d) => d.y).attr("r", (d) => d.r)
      .on("pointerenter pointerdown pointermove", (e: PointerEvent, d) =>
        showTip(`<div class="tt-title">${d.data.name}, ${year}</div><table><tr><td>Region</td><td>${d.data.region}</td></tr><tr><td>CO₂</td><td>${d.data.co2 != null ? fmtNum(d.data.co2, 0) + " Mt" : "n/a"}</td></tr><tr><td>Population</td><td>${d.data.pop != null ? fmtPop(d.data.pop) : "n/a"}</td></tr></table>`, e.clientX, e.clientY))
      .on("pointerleave", (e: PointerEvent) => { if (e.pointerType === "mouse") hideTip(); });
    g.selectAll("text.pack-label").data(leaves.filter((d) => shortName(d.data.name, 18).length * 6.4 <= d.r * 1.75)).join("text").attr("class", "pack-label")
      .attr("x", (d) => d.x).attr("y", (d) => d.y).attr("text-anchor", "middle").attr("dominant-baseline", "central")
      .text((d) => shortName(d.data.name, 18));
    status.innerHTML = `${leaves.length} countries drawn for ${year}. Circle <strong>area</strong> is proportional to the value (a tiny country is a dot). Labels appear only on circles big enough to hold them; hover or tap any circle.`;
  }
  responsive(chart, draw);
}
