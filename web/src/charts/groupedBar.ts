import { axisBottom, axisLeft, max, scaleBand, scaleLinear } from "d3";
import { responsive, isNarrow } from "../lib/chart";
import { h, segmented } from "../lib/dom";
import { makeSvg, yearSelect, labelled } from "../lib/kit";
import { fmtNum } from "../lib/format";
import { hideTip, showTip } from "../lib/tooltip";
import { perCapita, REGION_ORDER } from "../lib/stats";
import type { Meta, Panel } from "../lib/data";

type Mode = "accounts" | "time";

interface Series { key: string; label: string; color: string; values: Map<string, number>; }

const TIME_RAMP = ["#c6dbef", "#6baed6", "#2171b5", "#08306b"];

/** Grouped bar chart: per-person CO2 for each region, in groups of two accounts or of four moments in time. */
export function mountGroupedBar(root: HTMLElement, panel: Panel, meta: Meta): void {
  let mode: Mode = "accounts";
  let year = meta.gdp_last_year;
  let lastWidth = 0;

  const yearCtl = yearSelect(panel.years.filter((y) => y <= meta.gdp_last_year), year, (y) => { year = y; draw(lastWidth); });
  const modeCtl = segmented<Mode>("Compare", [
    { value: "accounts", text: "Production vs consumption" },
    { value: "time", text: "Four moments in time" },
  ], mode, (v) => { mode = v; yearCtl.el.hidden = v === "time"; draw(lastWidth); });
  const legend = h("ul", { class: "legend" });
  const chart = h("div", { class: "chart" });
  const status = h("p", { class: "status-line", "aria-live": "polite" });
  root.append(h("div", { class: "controls" }, labelled("Bars in each group", modeCtl), yearCtl.el), legend, chart, status);

  function series(): Series[] {
    if (mode === "accounts") {
      return [
        { key: "prod", label: "Production (emitted inside the region)", color: "#0072b2", values: new Map([...perCapita(panel, "r", "co2", year, true)].map(([k, v]) => [k, v.value])) },
        { key: "cons", label: "Consumption (caused by what its people use)", color: "#e69f00", values: new Map([...perCapita(panel, "r", "cons", year, true)].map(([k, v]) => [k, v.value])) },
      ];
    }
    const moments = [panel.years[0], 2000, 2010, meta.last_year];
    return moments.map((y, i) => ({ key: `t${y}`, label: String(y), color: TIME_RAMP[i], values: new Map([...perCapita(panel, "r", "co2", y)].map(([k, v]) => [k, v.value])) }));
  }

  function draw(width: number) {
    lastWidth = width;
    if (!width) return;
    const narrow = isNarrow(width);
    const ser = series();
    legend.innerHTML = ser.map((s) => `<li><span class="key swatch-bar" data-c="${s.color}"></span>${s.label}</li>`).join("");
    legend.querySelectorAll<HTMLElement>(".swatch-bar").forEach((el) => el.style.setProperty("--c", el.dataset.c ?? ""));

    const m = { top: 24, right: 8, bottom: 56, left: narrow ? 40 : 56 };
    const height = narrow ? 340 : 400;
    const iw = width - m.left - m.right, ih = height - m.top - m.bottom;
    const regions = [...REGION_ORDER];
    const x0 = scaleBand().domain(regions).range([0, iw]).paddingInner(0.22).paddingOuter(0.1);
    const x1 = scaleBand().domain(ser.map((s) => s.key)).range([0, x0.bandwidth()]).padding(0.08);
    const top = max(ser, (s) => max([...s.values.values()]) ?? 0) ?? 1;
    const y = scaleLinear().domain([0, top * 1.12]).nice().range([ih, 0]);

    const svg = makeSvg(chart, width, height, `Grouped bar chart of CO2 per person for five world regions. ${mode === "accounts" ? `Each group compares production and consumption in ${year}.` : "Each group compares 1990, 2000, 2010 and the latest year."}`);
    const g = svg.append("g").attr("transform", `translate(${m.left},${m.top})`);
    g.append("g").attr("class", "grid").call(axisLeft(y).ticks(5).tickSize(-iw).tickFormat(() => ""));
    g.append("g").attr("class", "axis").call(axisLeft(y).ticks(5).tickSizeOuter(0));
    g.append("g").attr("class", "axis").attr("transform", `translate(0,${ih})`).call(axisBottom(x0).tickSize(0)).select(".domain").remove();
    g.append("text").attr("class", "axis-title").attr("x", -m.left + 4).attr("y", -10).text("t CO₂ per person per year");

    for (const r of regions) {
      for (const s of ser) {
        const v = s.values.get(r);
        if (v == null) continue;
        const bx = (x0(r) ?? 0) + (x1(s.key) ?? 0);
        const bar = g.append("rect").attr("class", "bar").attr("x", bx).attr("y", y(v)).attr("width", x1.bandwidth()).attr("height", ih - y(v)).attr("fill", s.color);
        bar.on("pointerenter pointerdown pointermove", (e: PointerEvent) =>
          showTip(`<div class="tt-title">${r}</div><table><tr><td>${s.label.split(" (")[0]}</td><td>${fmtNum(v, 1)} t/person</td></tr></table>`, e.clientX, e.clientY))
          .on("pointerleave", (e: PointerEvent) => { if (e.pointerType === "mouse") hideTip(); });
        if (x1.bandwidth() > 22) g.append("text").attr("class", "bar-value num").attr("x", bx + x1.bandwidth() / 2).attr("y", y(v) - 5).attr("text-anchor", "middle").text(fmtNum(v, 1));
      }
    }
    const note = mode === "accounts"
      ? `<strong>${year}:</strong> only countries that report both accounts are counted, so the two bars describe the same people.`
      : `Totals divided by population, for all countries with data in each year.`;
    status.innerHTML = note;
  }
  responsive(chart, draw);
}
