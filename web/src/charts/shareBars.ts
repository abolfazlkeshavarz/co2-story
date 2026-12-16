import { axisBottom, scaleBand, scaleLinear } from "d3";
import { responsive, isNarrow } from "../lib/chart";
import { h, segmented } from "../lib/dom";
import { makeSvg, regionLegend, labelled } from "../lib/kit";
import { fmtNum } from "../lib/format";
import { hideTip, showTip } from "../lib/tooltip";
import { REGION_ORDER, sumBy } from "../lib/stats";
import type { Meta, Panel } from "../lib/data";

type Mode = "time" | "people";

interface Row { label: string; shares: Map<string, number>; }

/** 100% stacked bars: each bar is the whole world (100%), split by region. */
export function mountShareBars(root: HTMLElement, panel: Panel, meta: Meta): void {
  let mode: Mode = "time";
  let lastWidth = 0;
  const first = panel.years[0], last = meta.last_year;

  const ctl = segmented<Mode>("Rows show", [
    { value: "time", text: "CO₂ across the years" },
    { value: "people", text: "People vs CO₂" },
  ], mode, (v) => { mode = v; draw(lastWidth); });
  const chart = h("div", { class: "chart" });
  const status = h("p", { class: "status-line", "aria-live": "polite" });
  const legend = h("div");
  legend.innerHTML = regionLegend(REGION_ORDER);
  root.append(h("div", { class: "controls" }, labelled("Rows show", ctl)), legend, chart, status);

  const shares = (field: "co2" | "pop", year: number): Map<string, number> => {
    const s = sumBy(panel, "r", field, year);
    const total = [...s.values()].reduce((a, b) => a + b, 0);
    return new Map([...s].map(([k, v]) => [k, (v / total) * 100]));
  };
  const rows = (): Row[] => mode === "time"
    ? [first, 2000, 2010, 2020, last].map((y) => ({ label: `CO₂ ${y}`, shares: shares("co2", y) }))
    : [
      { label: `People ${first}`, shares: shares("pop", first) }, { label: `CO₂ ${first}`, shares: shares("co2", first) },
      { label: `People ${last}`, shares: shares("pop", last) }, { label: `CO₂ ${last}`, shares: shares("co2", last) },
    ];

  function draw(width: number) {
    lastWidth = width;
    if (!width) return;
    const narrow = isNarrow(width);
    const data = rows();
    const m = { top: 28, right: 12, bottom: 36, left: narrow ? 78 : 96 };
    const rowH = narrow ? 40 : 46;
    const iw = width - m.left - m.right, ih = data.length * rowH;
    const height = m.top + ih + m.bottom;
    const x = scaleLinear().domain([0, 100]).range([0, iw]);
    const y = scaleBand<string>().domain(data.map((d) => d.label)).range([0, ih]).padding(0.22);

    const svg = makeSvg(chart, width, height, `100% stacked bars showing the share of the world held by each region. ${mode === "time" ? "Rows are years of CO2 emissions." : "Rows compare population with CO2 emissions in 1990 and the latest year."}`);
    const g = svg.append("g").attr("transform", `translate(${m.left},${m.top})`);
    g.append("text").attr("class", "axis-title").attr("x", -m.left + 4).attr("y", -12).text("Share of the world total (%)");
    g.append("g").attr("class", "grid").attr("transform", `translate(0,${ih})`).call(axisBottom(x).tickValues([0, 25, 50, 75, 100]).tickSize(-ih).tickFormat(() => ""));
    g.append("g").attr("class", "axis").attr("transform", `translate(0,${ih})`).call(axisBottom(x).tickValues([0, 25, 50, 75, 100]).tickFormat((d) => `${d}%`).tickSizeOuter(0));

    data.forEach((d) => {
      const row = g.append("g").attr("class", "share-row").attr("transform", `translate(0,${y(d.label)})`);
      row.append("text").attr("class", "row-label").attr("x", -8).attr("y", y.bandwidth() / 2).attr("text-anchor", "end").attr("dominant-baseline", "central").text(d.label);
      let acc = 0;
      for (const r of REGION_ORDER) {
        const v = d.shares.get(r) ?? 0;
        row.append("rect").attr("class", `seg r-${r}`).attr("x", x(acc)).attr("width", Math.max(0, x(v))).attr("height", y.bandwidth())
          .on("pointerenter pointerdown pointermove", (e: PointerEvent) => showTip(`<div class="tt-title">${d.label}</div><table><tr><td>${r}</td><td>${fmtNum(v, 1)}%</td></tr></table>`, e.clientX, e.clientY))
          .on("pointerleave", (e: PointerEvent) => { if (e.pointerType === "mouse") hideTip(); });
        if (v >= 6) row.append("text").attr("class", "seg-label num").attr("x", x(acc) + x(v) / 2).attr("y", y.bandwidth() / 2).attr("text-anchor", "middle").attr("dominant-baseline", "central").text(`${fmtNum(v, 0)}%`);
        acc += v;
      }
    });
    status.innerHTML = `Each bar adds up to 100%. Shares are of the countries in the dataset (international aviation and shipping are not assigned to a region). Labels are shown for segments of 6% or more; hover or tap any segment for its exact value.`;
  }
  responsive(chart, draw);
}
