import "d3-transition"; // adds selection.transition(); d3 alone is tree-shaken out of production builds
import { Delaunay, type Selection, axisBottom, axisLeft, line, max, scaleLinear, scaleLog, scaleSqrt, select } from "d3";
import { responsive, isNarrow, prefersReducedMotion } from "../lib/chart";
import { h } from "../lib/dom";
import { fmtMoneyShort, fmtNum, fmtPop } from "../lib/format";
import { hideTip, showTip } from "../lib/tooltip";
import { REGION_COLORS } from "../lib/palette";
import type { Meta, Panel } from "../lib/data";

interface Pt { iso: string; name: string; region: string; x: number; y: number; yy: number; pop: number; }

/** Top of the vertical axis (t CO2 per person). A few extreme values (e.g. Kuwait's burning oil wells in 1991) are drawn at the edge and named below the chart. */
const Y_CAP = 50;

export function mountScatter(root: HTMLElement, panel: Panel, meta: Meta): void {
  const firstYear = panel.years[0];
  const lastYear = meta.gdp_last_year;               // GDP ends here; later years would be empty
  let year = lastYear;
  let selected: string | null = null;
  const activeRegions = new Set(Object.keys(REGION_COLORS));
  let timer: number | null = null;
  const isos = Object.keys(panel.data);

  const readout = h("output", { class: "year-readout", "aria-live": "off" }, String(year));
  const slider = h("input", { type: "range", min: firstYear, max: lastYear, step: 1, value: year, "aria-label": "Year" }) as HTMLInputElement;
  const play = h("button", { type: "button", class: "btn" }, "▶ Play");
  const search = h("select", { "aria-label": "Highlight a country and show its path" },
    h("option", { value: "" }, "Highlight a country…"),
    ...isos.sort((a, b) => panel.countries[a].n.localeCompare(panel.countries[b].n))
      .map((iso) => h("option", { value: iso }, panel.countries[iso].n))) as HTMLSelectElement;

  const chips = Object.entries(REGION_COLORS).map(([region, color]) => {
    const chip = h("button", { type: "button", class: "chip", "aria-pressed": "true", style: `--c:${color}` }, h("span", { class: "swatch" }), region);
    chip.addEventListener("click", () => {
      if (activeRegions.has(region)) activeRegions.delete(region); else activeRegions.add(region);
      chip.setAttribute("aria-pressed", String(activeRegions.has(region)));
      draw(lastWidth, false);
    });
    return chip;
  });

  const chart = h("div", { class: "chart" });
  const status = h("p", { class: "status-line", "aria-live": "polite" });
  const card = h("div", { class: "callout-card", "aria-live": "polite" }, "Tap or hover a bubble to read it. Pick a country above to follow its path through time.");

  root.append(
    h("div", { class: "controls" },
      h("div", { class: "control-group" }, play, readout, slider),
    ),
    h("div", { class: "controls" }, h("div", { class: "control-group", role: "group", "aria-label": "Filter by region" }, ...chips), search),
    chart, status, card,
  );

  slider.addEventListener("input", () => { year = Number(slider.value); readout.textContent = String(year); draw(lastWidth, true); });
  search.addEventListener("change", () => { selected = search.value || null; draw(lastWidth, false); updateCard(); });
  play.addEventListener("click", () => {
    if (timer !== null) { stop(); return; }
    if (year >= lastYear) { year = firstYear; }
    play.textContent = "❚❚ Pause";
    timer = window.setInterval(() => {
      year += 1;
      slider.value = String(year); readout.textContent = String(year);
      draw(lastWidth, true);
      if (year >= lastYear) stop();
    }, prefersReducedMotion() ? 600 : 380);
  });
  function stop() { if (timer !== null) { clearInterval(timer); timer = null; } play.textContent = "▶ Play"; }

  const idx = (y: number) => y - panel.years[0];
  function points(y: number): { pts: Pt[]; missing: number; total: number } {
    const pts: Pt[] = [];
    let missing = 0;
    for (const iso of isos) {
      const d = panel.data[iso];
      const gdp = d.gdppc[idx(y)], co2 = d.co2pc[idx(y)], pop = d.pop[idx(y)];
      if (gdp == null || co2 == null || pop == null || gdp <= 0) { missing++; continue; }
      pts.push({ iso, name: panel.countries[iso].n, region: panel.countries[iso].r, x: gdp, y: co2, yy: Math.min(co2, Y_CAP), pop });
    }
    return { pts, missing, total: isos.length };
  }

  // Fixed axes across all years so motion is comparable from frame to frame.
  const allGdp = isos.flatMap((i) => panel.data[i].gdppc.filter((v): v is number => v != null && v > 0));
  const xDomain: [number, number] = [Math.min(...allGdp) * 0.9, Math.max(...allGdp) * 1.1];
  const maxPop = max(isos.flatMap((i) => panel.data[i].pop.filter((v): v is number => v != null))) ?? 1.5e9;

  let lastWidth = 0;
  let ready = false;
  let currentPts: Pt[] = [];

  function draw(width: number, animate: boolean) {
    lastWidth = width;
    const narrow = isNarrow(width);
    const m = { top: 20, right: 14, bottom: 52, left: narrow ? 40 : 54 };
    const height = narrow ? 360 : 500;
    const iw = width - m.left - m.right, ih = height - m.top - m.bottom;
    const x = scaleLog().domain(xDomain).range([0, iw]);
    const y = scaleLinear().domain([0, Y_CAP]).range([ih, 0]);
    const r = scaleSqrt().domain([0, maxPop]).range([2.2, narrow ? 20 : 34]);

    const { pts, missing, total } = points(year);
    currentPts = pts.filter((p) => activeRegions.has(p.region));
    const hidden = pts.length - currentPts.length;
    const off = currentPts.filter((p) => p.y > Y_CAP);
    status.innerHTML = `<strong>${year}:</strong> ${pts.length} of ${total} countries shown; <strong>${missing}</strong> have no GDP or emissions data this year and are not plotted${hidden ? `; ${hidden} more hidden by the region filter` : ""}.${off.length ? ` Off the top of the scale, drawn on the edge: ${off.map((p) => `${p.name} (${fmtNum(p.y, 0)} t)`).join(", ")}.` : ""}`;

    let svg = select(chart).select<SVGSVGElement>("svg");
    const first = svg.empty() || !ready;
    if (first || select(chart).select("svg").attr("width") !== String(width)) {
      chart.innerHTML = "";
      svg = select(chart).append("svg").attr("viewBox", `0 0 ${width} ${height}`).attr("width", width).attr("height", height)
        .attr("role", "img").attr("aria-label", "Bubble chart: CO2 per person against GDP per person for each country, with bubble size showing population. Use the year slider and the country picker; a table of values for the selected country appears below the chart.");
      const g = svg.append("g").attr("class", "plot").attr("transform", `translate(${m.left},${m.top})`);
      g.append("g").attr("class", "grid gx");
      g.append("g").attr("class", "grid gy");
      g.append("g").attr("class", "axis ax").attr("transform", `translate(0,${ih})`);
      g.append("g").attr("class", "axis ay");
      g.append("text").attr("class", "axis-title").attr("x", iw).attr("y", ih + 40).attr("text-anchor", "end")
        .text(narrow ? "GDP per person (int.-$, log scale) →" : "GDP per person, international-$ (2011 prices), log scale →");
      g.append("text").attr("class", "axis-title").attr("x", -m.left + 4).attr("y", -6).text("t CO₂ per person per year ↑");
      g.append("path").attr("class", "trail").attr("fill", "none").attr("stroke", "#1b1a17").attr("stroke-width", 1.6).attr("stroke-dasharray", "4 3");
      g.append("g").attr("class", "dots");
      g.append("g").attr("class", "sel-label");
      g.append("rect").attr("class", "hit").attr("width", iw).attr("height", ih);
      ready = true;
      bindPointer(svg.node() as SVGSVGElement, g.select<SVGRectElement>("rect.hit"));
    }
    const g = svg.select<SVGGElement>("g.plot");
    const xt = narrow ? [500, 2000, 10000, 50000] : [500, 1000, 2000, 5000, 10000, 20000, 50000, 100000];
    g.select<SVGGElement>(".gx").attr("transform", `translate(0,${ih})`).call(axisBottom(x).tickValues(xt).tickSize(-ih).tickFormat(() => ""));
    g.select<SVGGElement>(".gy").call(axisLeft(y).ticks(6).tickSize(-iw).tickFormat(() => ""));
    g.select<SVGGElement>(".ax").call(axisBottom(x).tickValues(xt).tickFormat((d) => fmtMoneyShort(Number(d))).tickSizeOuter(0));
    g.select<SVGGElement>(".ay").call(axisLeft(y).ticks(6).tickSizeOuter(0));

    // path of the selected country over the years up to the current one
    const trail = g.select<SVGPathElement>("path.trail");
    if (selected) {
      const d = panel.data[selected];
      const tp: [number, number][] = [];
      for (let yy = firstYear; yy <= year; yy++) {
        const gx = d.gdppc[idx(yy)], cy = d.co2pc[idx(yy)];
        if (gx != null && cy != null && gx > 0) tp.push([x(gx), y(Math.min(cy, Y_CAP))]);
      }
      trail.attr("d", line()(tp) ?? "").classed("is-hidden", false);
    } else trail.classed("is-hidden", true);

    const dur = animate && !prefersReducedMotion() ? 300 : 0;
    g.select(".dots").selectAll<SVGCircleElement, Pt>("circle.dot")
      .data(currentPts, (d) => d.iso)
      .join(
        (enter) => enter.append("circle").attr("class", "dot").attr("r", 0)
          .attr("cx", (d) => x(d.x)).attr("cy", (d) => y(d.yy)),
        (update) => update, (exit) => exit.remove())
      .attr("fill", (d) => REGION_COLORS[d.region] ?? "#999")
      .classed("selected", (d) => d.iso === selected)
      .sort((a, b) => b.pop - a.pop)
      .transition().duration(dur)
      .attr("cx", (d) => x(d.x)).attr("cy", (d) => y(d.yy)).attr("r", (d) => r(d.pop));

    // label for the selected country
    const lab = g.select(".sel-label").selectAll("text").data(selected ? currentPts.filter((p) => p.iso === selected) : []);
    lab.join("text").attr("class", "label-strong").attr("x", (d) => Math.min(x(d.x) + r(d.pop) + 4, iw - 4)).attr("y", (d) => y(d.yy) - r(d.pop) - 4)
      .attr("text-anchor", (d) => (x(d.x) > iw - 90 ? "end" : "start")).text((d) => d.name);

    (svg.node() as SVGSVGElement).__scales = { x, y, r, m } as never;
    if (selected) updateCard();
  }

  function bindPointer(svgEl: SVGSVGElement, hit: Selection<SVGRectElement, unknown, null, undefined>) {
    const find = (e: PointerEvent): Pt | null => {
      const sc = (svgEl as never as { __scales: { x: (n: number) => number; y: (n: number) => number; r: (n: number) => number; m: { left: number; top: number } } }).__scales;
      if (!sc || !currentPts.length) return null;
      const rect = svgEl.getBoundingClientRect();
      const px = e.clientX - rect.left - sc.m.left, py = e.clientY - rect.top - sc.m.top;
      const del = Delaunay.from(currentPts, (p) => sc.x(p.x), (p) => sc.y(p.yy));
      const i = del.find(px, py);
      const p = currentPts[i];
      if (!p) return null;
      const dist = Math.hypot(sc.x(p.x) - px, sc.y(p.yy) - py);
      return dist <= Math.max(sc.r(p.pop), 22) ? p : null;
    };
    const handler = (e: PointerEvent) => {
      const p = find(e);
      if (!p) { if (e.pointerType === "mouse") hideTip(); return; }
      showTip(tipHtml(p), e.clientX, e.clientY);
      if (e.type === "pointerdown") { selected = p.iso; search.value = p.iso; draw(lastWidth, false); updateCard(); }
    };
    hit.on("pointermove", handler).on("pointerdown", handler).on("pointerleave", (e: PointerEvent) => { if (e.pointerType === "mouse") hideTip(); });
  }

  function tipHtml(p: Pt): string {
    return `<div class="tt-title">${p.name}, ${year}</div><table>
      <tr><td>CO₂ per person</td><td>${fmtNum(p.y, 1)} t</td></tr>
      <tr><td>GDP per person</td><td>$${fmtNum(p.x)}</td></tr>
      <tr><td>Population</td><td>${fmtPop(p.pop)}</td></tr>
      <tr><td>Region</td><td>${p.region}</td></tr></table>`;
  }

  function updateCard() {
    if (!selected) { card.textContent = "Tap or hover a bubble to read it. Pick a country above to follow its path through time."; return; }
    const d = panel.data[selected], name = panel.countries[selected].n;
    const first = d.co2pc[0], now = d.co2pc[idx(year)];
    card.innerHTML = `<strong>${name}</strong>: ${first != null ? `${fmtNum(first, 1)} t CO₂ per person in ${firstYear}` : `no ${firstYear} value`}${now != null ? `, ${fmtNum(now, 1)} t in ${year}` : ""}. The dashed line is its path from ${firstYear} to ${year}.`;
  }
  responsive(chart, (w) => { ready = false; draw(w, false); });
}

declare global { interface SVGSVGElement { __scales?: unknown } }
