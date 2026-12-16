import { area, axisBottom, axisLeft, max, scaleLinear, select, stack, stackOrderNone, stackOffsetNone, curveMonotoneX } from "d3";
import { responsive, isNarrow } from "../lib/chart";
import { h, segmented } from "../lib/dom";
import { fmtGt, fmtPct } from "../lib/format";
import { attachScrub } from "../lib/scrub";
import { hideTip, showTip } from "../lib/tooltip";
import { GROUP_COLORS } from "../lib/palette";
import type { Groups, Insights } from "../lib/data";

type Mode = "annual" | "cumulative";

export function mountStacked(root: HTMLElement, groups: Groups, insights: Insights): void {
  let mode: Mode = "annual";
  let focus: string | null = null;

  // stack bottom -> top: the biggest cumulative emitters first, "Rest" last
  const order = [...groups.series].sort((a, b) => {
    if (a.key === "Rest") return 1;
    if (b.key === "Rest") return -1;
    return (b.cumulative.at(-1) ?? 0) - (a.cumulative.at(-1) ?? 0);
  });
  const keys = order.map((s) => s.key);
  const years = groups.years;
  const records = years.map((yr, i) => {
    const rec: Record<string, number> = { year: yr };
    for (const s of order) rec[s.key] = (mode === "annual" ? s.annual[i] : s.cumulative[i]) ?? 0;
    return rec;
  });
  const fill = () => years.forEach((_, i) => order.forEach((s) => { records[i][s.key] = (mode === "annual" ? s.annual[i] : s.cumulative[i]) ?? 0; }));

  const modeCtl = segmented<Mode>("Show", [
    { value: "annual", text: "Each year" },
    { value: "cumulative", text: "Running total" },
  ], mode, (v) => { mode = v; fill(); draw(lastWidth); });

  const chips = order.map((s) => {
    const chip = h("button", { type: "button", class: "chip", "aria-pressed": "true", style: `--c:${GROUP_COLORS[s.key]}` },
      h("span", { class: "swatch" }), s.key === "Rest" ? "Rest of world" : s.name);
    chip.addEventListener("click", () => { focus = focus === s.key ? null : s.key; syncChips(); draw(lastWidth); });
    return { chip, key: s.key };
  });
  function syncChips() {
    chips.forEach(({ chip, key }) => chip.setAttribute("aria-pressed", String(focus === null || focus === key)));
  }

  const chart = h("div", { class: "chart" });
  const status = h("p", { class: "status-line", "aria-live": "polite" });
  root.append(
    h("div", { class: "controls" },
      h("div", { class: "control-group" }, h("span", { class: "control-label" }, "Show"), modeCtl),
    ),
    h("div", { class: "control-group", role: "group", "aria-label": "Highlight an emitter (select again to clear)" }, ...chips.map((c) => c.chip)),
    chart, status,
  );

  let lastWidth = 0;
  function draw(width: number) {
    lastWidth = width;
    const narrow = isNarrow(width);
    const m = { top: 28, right: narrow ? 10 : 120, bottom: 32, left: narrow ? 40 : 52 };
    const height = narrow ? 340 : 440;
    const iw = width - m.left - m.right;
    const ih = height - m.top - m.bottom;

    const x = scaleLinear().domain([years[0], years.at(-1) as number]).range([0, iw]);
    const series = stack<Record<string, number>>().keys(keys).order(stackOrderNone).offset(stackOffsetNone)(records);
    const y = scaleLinear().domain([0, (max(series, (s) => max(s, (d) => d[1])) ?? 1) / 1000]).nice().range([ih, 0]);

    chart.innerHTML = "";
    const svg = select(chart).append("svg").attr("viewBox", `0 0 ${width} ${height}`).attr("width", width).attr("height", height)
      .attr("tabindex", 0).attr("role", "img")
      .attr("aria-label", `Stacked area chart of CO2 emissions by country, ${mode === "annual" ? "per year" : "cumulative"}, ${years[0]} to ${years.at(-1)}. Use the arrow keys to read each year.`);
    const g = svg.append("g").attr("transform", `translate(${m.left},${m.top})`);
    g.append("g").attr("class", "grid").call(axisLeft(y).ticks(5).tickSize(-iw).tickFormat(() => ""));
    g.append("g").attr("class", "axis").call(axisLeft(y).ticks(5).tickSizeOuter(0));
    g.append("g").attr("class", "axis").attr("transform", `translate(0,${ih})`).call(axisBottom(x).ticks(narrow ? 4 : 8).tickFormat((d) => String(d)).tickSizeOuter(0));
    g.append("text").attr("class", "axis-title").attr("x", -m.left + 4).attr("y", -12)
      .text(mode === "annual" ? "Gt CO₂ per year (billion tonnes)" : "Gt CO₂ emitted since the start of the record (cumulative)");

    const gen = area<[number, number] & { data: Record<string, number> }>()
      .x((d) => x(d.data.year)).y0((d) => y(d[0] / 1000)).y1((d) => y(d[1] / 1000)).curve(curveMonotoneX);
    g.selectAll("path.layer").data(series).join("path").attr("class", "layer")
      .attr("fill", (s) => GROUP_COLORS[s.key]).attr("stroke", "#fffdf8").attr("stroke-width", 0.6)
      .attr("opacity", (s) => (focus && focus !== s.key ? 0.18 : 0.95))
      .attr("d", gen as never);

    // direct labels at the right edge (wide screens only; chips act as legend on narrow)
    if (!narrow) {
      const lastRec = series.map((s) => ({ key: s.key, mid: (s.at(-1)![0] + s.at(-1)![1]) / 2 / 1000, h: (s.at(-1)![1] - s.at(-1)![0]) / 1000 }));
      g.selectAll("text.dl").data(lastRec.filter((d) => y(0) - y(d.h) > 11)).join("text").attr("class", "dl label-strong")
        .attr("x", iw + 8).attr("y", (d) => y(d.mid)).attr("dominant-baseline", "central")
        .attr("opacity", (d) => (focus && focus !== d.key ? 0.3 : 1))
        .text((d) => (d.key === "Rest" ? "Rest of world" : d.key));
    }

    // annotation: China overtakes the US in annual emissions
    const ov = insights.china_overtakes_us as number | null;
    if (mode === "annual" && ov && ov >= years[0]) {
      const i = years.indexOf(ov);
      const topY = y((series.at(-1)![i][1]) / 1000);
      const ann = g.append("g").attr("class", "annot");
      ann.append("line").attr("x1", x(ov)).attr("x2", x(ov)).attr("y1", topY - 4).attr("y2", topY - 24);
      ann.append("text").attr("x", x(ov)).attr("y", topY - 28).attr("text-anchor", narrow ? "end" : "middle")
        .text(`${ov}: China passes the US`);
    }

    const cursor = g.append("g").attr("pointer-events", "none").classed("is-hidden", true);
    cursor.append("line").attr("y1", 0).attr("y2", ih).attr("stroke", "#1b1a17");
    attachScrub({
      svg: svg.node() as SVGSVGElement, x, years, marginLeft: m.left,
      onIndex: (i, pos) => {
        cursor.classed("is-hidden", false);
        cursor.select("line").attr("x1", x(years[i])).attr("x2", x(years[i]));
        const total = keys.reduce((sum, k) => sum + records[i][k], 0);
        const rowsHtml = [...order].reverse().map((s) => {
          const v = records[i][s.key];
          return `<tr><td><span class="sw" style="--c:${GROUP_COLORS[s.key]}"></span>${s.key === "Rest" ? "Rest of world" : s.key}</td><td>${fmtGt(v)} Gt · ${fmtPct(total ? (v / total) * 100 : 0, 0)}</td></tr>`;
        }).join("");
        showTip(`<div class="tt-title num">${years[i]} · ${mode === "annual" ? "annual" : "running total"}</div><table>${rowsHtml}<tr><td><b>World</b></td><td><b>${fmtGt(total)} Gt</b></td></tr></table>`, pos?.clientX ?? 0, pos?.clientY ?? 0);
        status.textContent = `${years[i]}: world ${fmtGt(total)} Gt CO₂ (${mode === "annual" ? "that year" : "since the record began"}).`;
      },
      onLeave: () => { cursor.classed("is-hidden", true); hideTip(); },
    });
  }

  responsive(chart, draw);
}
