import { axisBottom, axisLeft, line, max, scaleLinear, select } from "d3";
import { responsive, isNarrow } from "../lib/chart";
import { h } from "../lib/dom";
import { fmtNum } from "../lib/format";
import { attachScrub } from "../lib/scrub";
import { hideTip, showTip } from "../lib/tooltip";
import { INK } from "../lib/palette";
import type { Panel, Trajectories } from "../lib/data";

const PALETTE = ["#0072b2", "#d55e00", "#009e73", "#7a5195", "#b08900", "#cc79a7", "#56b4e9", "#8c564b"];
const DEFAULTS = ["USA", "GBR", "DEU", "CHN", "IND"];

export function mountTrajectories(root: HTMLElement, traj: Trajectories, panel: Panel): void {
  const years = traj.years;
  const chosen: string[] = DEFAULTS.filter((i) => traj.series[i]);
  const nameOf = (iso: string) => (iso === "WORLD" ? "World average" : panel.countries[iso]?.n ?? iso);
  const colorOf = (iso: string) => PALETTE[chosen.indexOf(iso) % PALETTE.length];

  const chips = h("div", { class: "control-group", role: "group", "aria-label": "Countries shown (select to remove)" });
  const add = h("select", { "aria-label": "Add a country" },
    h("option", { value: "" }, "Add a country…"),
    ...Object.keys(traj.series).filter((i) => i !== "WORLD").sort((a, b) => nameOf(a).localeCompare(nameOf(b)))
      .map((iso) => h("option", { value: iso }, nameOf(iso)))) as HTMLSelectElement;
  add.addEventListener("change", () => {
    if (add.value && !chosen.includes(add.value)) {
      if (chosen.length >= PALETTE.length) chosen.shift();
      chosen.push(add.value);
      renderChips(); draw(lastWidth);
    }
    add.value = "";
  });
  function renderChips() {
    chips.innerHTML = "";
    chosen.forEach((iso) => {
      const b = h("button", { type: "button", class: "chip", "aria-pressed": "true", style: `--c:${colorOf(iso)}`, title: "Remove from chart" },
        h("span", { class: "swatch" }), nameOf(iso), " ×");
      b.addEventListener("click", () => { chosen.splice(chosen.indexOf(iso), 1); renderChips(); draw(lastWidth); });
      chips.append(b);
    });
  }
  const chart = h("div", { class: "chart" });
  const status = h("p", { class: "status-line", "aria-live": "polite" });
  root.append(h("div", { class: "controls" }, chips, add),
    h("ul", { class: "legend" }, h("li", {}, h("span", { class: "key dash", style: `--c:${INK}` }), "World average")),
    chart, status);
  renderChips();

  let lastWidth = 0;
  function draw(width: number) {
    lastWidth = width;
    const narrow = isNarrow(width);
    const m = { top: 28, right: narrow ? 14 : 130, bottom: 32, left: narrow ? 36 : 48 };
    const height = narrow ? 340 : 440;
    const iw = width - m.left - m.right, ih = height - m.top - m.bottom;
    const ids = [...chosen, "WORLD"];
    const x = scaleLinear().domain([years[0], years.at(-1) as number]).range([0, iw]);
    const y = scaleLinear().domain([0, max(ids.flatMap((i) => traj.series[i].filter((v): v is number => v != null))) ?? 1]).nice().range([ih, 0]);

    chart.innerHTML = "";
    const svg = select(chart).append("svg").attr("viewBox", `0 0 ${width} ${height}`).attr("width", width).attr("height", height)
      .attr("tabindex", 0).attr("role", "img")
      .attr("aria-label", `Line chart of CO2 emissions per person for ${chosen.map(nameOf).join(", ")} and the world average, ${years[0]} to ${years.at(-1)}. Use the arrow keys to read each year.`);
    const g = svg.append("g").attr("transform", `translate(${m.left},${m.top})`);
    g.append("g").attr("class", "grid").call(axisLeft(y).ticks(5).tickSize(-iw).tickFormat(() => ""));
    g.append("g").attr("class", "axis").call(axisLeft(y).ticks(5).tickSizeOuter(0));
    g.append("g").attr("class", "axis").attr("transform", `translate(0,${ih})`).call(axisBottom(x).ticks(narrow ? 4 : 8).tickFormat((d) => String(d)).tickSizeOuter(0));
    g.append("text").attr("class", "axis-title").attr("x", -m.left + 4).attr("y", -12).text("t CO₂ per person per year (production-based)");

    const gen = (id: string) => line<number | null>().defined((d) => d != null).x((_, i) => x(years[i])).y((d) => y(d as number))(traj.series[id]) ?? "";
    ids.forEach((id) => {
      const isWorld = id === "WORLD";
      g.append("path").attr("fill", "none").attr("stroke", isWorld ? INK : colorOf(id)).attr("stroke-width", isWorld ? 2 : 2.6)
        .attr("stroke-dasharray", isWorld ? "6 4" : null).attr("stroke-linejoin", "round").attr("d", gen(id));
    });
    // end labels, nudged apart so they never overlap
    if (!narrow) {
      const ends = ids.map((id) => {
        const s = traj.series[id]; let k = s.length - 1;
        while (k > 0 && s[k] == null) k--;
        return { id, y: y(s[k] ?? 0), v: s[k] };
      }).sort((a, b) => a.y - b.y);
      for (let i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 14) ends[i].y = ends[i - 1].y + 14;
      g.selectAll("text.end").data(ends).join("text").attr("class", "end label-strong").attr("x", iw + 8).attr("y", (d) => d.y).attr("dominant-baseline", "central")
        .attr("fill", (d) => (d.id === "WORLD" ? INK : colorOf(d.id))).style("fill", (d) => (d.id === "WORLD" ? INK : colorOf(d.id)))
        .text((d) => `${nameOf(d.id)} ${d.v != null ? fmtNum(d.v, 1) : ""}`);
    }

    const cursor = g.append("g").attr("pointer-events", "none").style("display", "none");
    cursor.append("line").attr("y1", 0).attr("y2", ih).attr("stroke", INK);
    attachScrub({
      svg: svg.node() as SVGSVGElement, x, years, marginLeft: m.left,
      onIndex: (i, pos) => {
        cursor.style("display", null);
        cursor.select("line").attr("x1", x(years[i])).attr("x2", x(years[i]));
        const rowsHtml = [...ids].map((id) => ({ id, v: traj.series[id][i] })).sort((a, b) => (b.v ?? -1) - (a.v ?? -1))
          .map(({ id, v }) => `<tr><td><span class="sw" style="--c:${id === "WORLD" ? INK : colorOf(id)}"></span>${nameOf(id)}</td><td>${v != null ? fmtNum(v, 1) + " t" : "no data"}</td></tr>`).join("");
        showTip(`<div class="tt-title num">${years[i]}</div><table>${rowsHtml}</table>`, pos?.clientX ?? 0, pos?.clientY ?? 0);
      },
      onLeave: () => { cursor.style("display", "none"); hideTip(); },
    });
    const missing = chosen.filter((id) => traj.series[id].some((v) => v == null));
    status.textContent = missing.length ? `Gaps in a line mean no data was published for that year (${missing.map(nameOf).join(", ")}).` : "";
  }

  responsive(chart, draw);
}
