import { axisBottom, axisLeft, max, scaleBand, scaleLinear, select } from "d3";
import { responsive, isNarrow } from "../lib/chart";
import { h, segmented } from "../lib/dom";
import { fmtNum, shortName } from "../lib/format";
import { hideTip, showTip } from "../lib/tooltip";
import { ACCENT, INK, TEAL } from "../lib/palette";
import type { Meta, Panel } from "../lib/data";

type Rank = "importers" | "exporters" | "largest";
type Unit = "pc" | "total";

interface Row { iso: string; name: string; prod: number; cons: number; pop: number; ratio: number; }

export function mountDumbbell(root: HTMLElement, panel: Panel, meta: Meta): void {
  const first = panel.years[0];
  let year = meta.gdp_last_year;
  let rank: Rank = "importers";
  let unit: Unit = "pc";
  const isos = Object.keys(panel.data);
  const idx = (y: number) => y - first;

  const yearSel = h("select", { "aria-label": "Year" }, ...panel.years.map((y) => h("option", { value: y, ...(y === year ? { selected: true } : {}) }, String(y)))) as HTMLSelectElement;
  yearSel.addEventListener("change", () => { year = Number(yearSel.value); draw(lastWidth); });

  const rankCtl = segmented<Rank>("Which countries", [
    { value: "importers", text: "Net importers" },
    { value: "exporters", text: "Net exporters" },
    { value: "largest", text: "Largest emitters" },
  ], rank, (v) => { rank = v; draw(lastWidth); });
  const unitCtl = segmented<Unit>("Unit", [
    { value: "pc", text: "Per person" },
    { value: "total", text: "Total" },
  ], unit, (v) => { unit = v; draw(lastWidth); });

  const legend = h("ul", { class: "legend" },
    h("li", {}, h("span", { class: "key dot", style: `--c:#fffdf8;border:2px solid ${INK}` }), "Emitted inside the country (production)"),
    h("li", {}, h("span", { class: "key dot", style: `--c:${INK}` }), "Emitted to satisfy its demand (consumption)"),
    h("li", {}, h("span", { class: "key", style: `--c:${ACCENT}` }), "Consumption higher: imports emissions"),
    h("li", {}, h("span", { class: "key", style: `--c:${TEAL}` }), "Consumption lower: exports emissions"),
  );
  const chart = h("div", { class: "chart" });
  const status = h("p", { class: "status-line", "aria-live": "polite" });
  root.append(
    h("div", { class: "controls" },
      h("div", { class: "control-group" }, h("span", { class: "control-label" }, "Year"), yearSel),
      h("div", { class: "control-group" }, rankCtl), h("div", { class: "control-group" }, unitCtl)),
    legend, chart, status);

  let lastWidth = 0;
  function rows(): { list: Row[]; eligible: number; withData: number; noData: number } {
    const all: Row[] = [];
    let withData = 0;
    for (const iso of isos) {
      const d = panel.data[iso];
      const i = idx(year);
      const prodPc = d.co2pc[i], consPc = d.conspc[i], pop = d.pop[i], prodT = d.co2[i], consT = d.cons[i];
      if (consPc == null || prodPc == null || pop == null) continue;
      withData++;
      // keep the comparison meaningful: >= 1 m people and >= 5 Mt CO2 produced
      if (pop < 1_000_000 || (prodT ?? 0) < 5) continue;
      const prod = unit === "pc" ? prodPc : prodT ?? 0;
      const cons = unit === "pc" ? consPc : consT ?? 0;
      all.push({ iso, name: panel.countries[iso].n, prod, cons, pop, ratio: prod ? cons / prod : 1 });
    }
    const n = isNarrow(lastWidth) ? 10 : 15;
    let sorted: Row[];
    if (rank === "importers") sorted = [...all].sort((a, b) => b.cons - b.prod - (a.cons - a.prod));
    else if (rank === "exporters") sorted = [...all].sort((a, b) => a.cons - a.prod - (b.cons - b.prod));
    else sorted = [...all].sort((a, b) => b.prod - a.prod);
    return { list: sorted.slice(0, n), eligible: all.length, withData, noData: isos.length - withData };
  }

  function draw(width: number) {
    lastWidth = width;
    const narrow = isNarrow(width);
    const { list, eligible, withData, noData } = rows();
    const m = { top: 30, right: narrow ? 12 : 24, bottom: 40, left: narrow ? 104 : 150 };
    const rowH = narrow ? 30 : 32;
    const height = m.top + m.bottom + list.length * rowH;
    const iw = width - m.left - m.right, ih = list.length * rowH;

    const x = scaleLinear().domain([0, (max(list, (d) => Math.max(d.prod, d.cons)) ?? 1) * 1.05]).nice().range([0, iw]);
    const y = scaleBand().domain(list.map((d) => d.iso)).range([0, ih]).padding(0.35);

    chart.innerHTML = "";
    const svg = select(chart).append("svg").attr("viewBox", `0 0 ${width} ${height}`).attr("width", width).attr("height", height)
      .attr("role", "img").attr("aria-label", `Dumbbell chart comparing production-based and consumption-based CO2 emissions for ${list.length} countries in ${year}. Values are listed in the tooltips and in the status line below.`);
    const g = svg.append("g").attr("transform", `translate(${m.left},${m.top})`);
    g.append("g").attr("class", "grid").attr("transform", `translate(0,${ih})`).call(axisBottom(x).ticks(5).tickSize(-ih).tickFormat(() => ""));
    g.append("g").attr("class", "axis").attr("transform", `translate(0,${ih})`).call(axisBottom(x).ticks(narrow ? 4 : 6).tickSizeOuter(0));
    g.append("text").attr("class", "axis-title").attr("x", 0).attr("y", -12)
      .text(unit === "pc" ? "t CO₂ per person per year →" : "Mt CO₂ per year (million tonnes) →");
    g.append("g").attr("class", "axis").call(axisLeft(y).tickFormat((iso) => (narrow ? shortName(panel.countries[String(iso)].n) : panel.countries[String(iso)].n)).tickSize(0)).select(".domain").remove();
    g.selectAll(".axis text").style("fill", "#1b1a17");

    const row = g.selectAll("g.row").data(list).join("g").attr("class", "row").attr("transform", (d) => `translate(0,${(y(d.iso) ?? 0) + y.bandwidth() / 2})`);
    row.append("line").attr("x1", (d) => x(d.prod)).attr("x2", (d) => x(d.cons)).attr("stroke", (d) => (d.cons >= d.prod ? ACCENT : TEAL)).attr("stroke-width", 4).attr("stroke-linecap", "round").attr("opacity", 0.85);
    row.append("circle").attr("cx", (d) => x(d.prod)).attr("r", 6).attr("fill", "#fffdf8").attr("stroke", INK).attr("stroke-width", 2);
    row.append("circle").attr("cx", (d) => x(d.cons)).attr("r", 6).attr("fill", INK);
    row.append("text").attr("x", (d) => Math.max(x(d.prod), x(d.cons)) + 12).attr("dominant-baseline", "central").attr("class", "num")
      .text((d) => `${d.cons >= d.prod ? "+" : "−"}${fmtNum(Math.abs(d.cons - d.prod), unit === "pc" ? 1 : 0)}${narrow ? "" : unit === "pc" ? " t" : " Mt"}`);
    // wide invisible target per row for touch and mouse
    row.append("rect").attr("x", -m.left).attr("width", width).attr("y", -rowH / 2).attr("height", rowH).attr("fill", "transparent")
      .on("pointerenter pointerdown pointermove", (e: PointerEvent, d) => showTip(tip(d), e.clientX, e.clientY))
      .on("pointerleave", (e: PointerEvent) => { if (e.pointerType === "mouse") hideTip(); });

    status.innerHTML = `<strong>${year}:</strong> ${list.length} countries shown, from ${eligible} with at least 1 million people and 5 Mt of production emissions. Consumption-based data exists for ${withData} of ${isos.length} countries; the other <strong>${noData}</strong> cannot be compared and are omitted.`
      + (year > meta.gdp_last_year ? " <em>The most recent years can rely on provisional trade data.</em>" : "");
  }

  function tip(d: Row): string {
    const u = unit === "pc" ? " t/person" : " Mt";
    const diff = d.cons - d.prod;
    const dp = unit === "pc" ? 1 : 0;
    return `<div class="tt-title">${d.name}, ${year}</div><table>
      <tr><td>Production</td><td>${fmtNum(d.prod, dp)}${u}</td></tr>
      <tr><td>Consumption</td><td>${fmtNum(d.cons, dp)}${u}</td></tr>
      <tr><td>Difference</td><td>${diff >= 0 ? "+" : "−"}${fmtNum(Math.abs(diff), dp)}${u}</td></tr></table>
      <div class="tt-note">${diff >= 0 ? "Imports more emissions than it releases." : "Exports emissions embedded in goods consumed elsewhere."}</div>`;
  }

  responsive(chart, draw);
}
