import { area, axisBottom, axisLeft, line, max, scaleLinear, select } from "d3";
import { responsive, isNarrow } from "../lib/chart";
import { h } from "../lib/dom";
import { fmtGt, fmtNum, fmtPct } from "../lib/format";
import { attachScrub } from "../lib/scrub";
import { hideTip, showTip } from "../lib/tooltip";
import { ACCENT, INK } from "../lib/palette";
import type { Insights, WorldRow } from "../lib/data";

/** Relative 1-sigma uncertainty the Global Carbon Project quotes for global fossil CO2 (recent decades). */
const FOSSIL_UNCERTAINTY = 0.05;

interface EventMark { year: number; title: string; text: string; }

export function mountGlobalLine(root: HTMLElement, rows: WorldRow[], insights: Insights): void {
  const covid = insights.world?.drop_2020_pct as number | undefined;
  const events: EventMark[] = [
    { year: 1929, title: "Great Depression", text: "Industrial output collapses; emissions fall for the first time in decades." },
    { year: 1945, title: "Post-war boom", text: "Coal, then oil and gas, power the “Great Acceleration” in growth." },
    { year: 1973, title: "Oil crisis", text: "Price shock pauses growth; efficiency and nuclear gain ground." },
    { year: 1997, title: "Kyoto Protocol", text: "First treaty with binding targets; global emissions keep rising." },
    { year: 2008, title: "Financial crisis", text: "A dip of one year, followed by a rebound." },
    { year: 2015, title: "Paris Agreement", text: "195 countries agree to limit warming; emissions plateau but do not fall." },
    { year: 2020, title: "COVID-19 lockdowns", text: covid != null ? `A one-year drop of ${fmtNum(Math.abs(covid), 1)}%, then a full rebound.` : "A one-year drop, then a full rebound." },
  ].filter((e) => e.year >= rows[0].year);

  let showLuc = false;

  const toggle = h("button", { type: "button", class: "chip", "aria-pressed": "false" },
    h("span", { class: "swatch", style: `--c:${ACCENT}` }), "Add land-use change");
  toggle.addEventListener("click", () => {
    showLuc = !showLuc;
    toggle.setAttribute("aria-pressed", String(showLuc));
    draw(lastWidth);
  });
  const legend = h("ul", { class: "legend", "aria-label": "Chart legend" });
  const chart = h("div", { class: "chart" });
  const evList = h("ol", { class: "events", "aria-label": "Key events marked on the chart" },
    ...events.map((e) => h("li", {}, h("span", {}, h("b", {}, `${e.year} ${e.title}. `), e.text))));
  root.append(h("div", { class: "controls" }, h("div", { class: "control-group" }, toggle)), legend, chart, evList);

  let lastWidth = 0;
  function draw(width: number) {
    lastWidth = width;
    const narrow = isNarrow(width);
    const m = { top: 24, right: narrow ? 12 : 20, bottom: narrow ? 84 : 72, left: narrow ? 40 : 52 };
    const height = narrow ? 320 : 430;
    const iw = width - m.left - m.right;
    const ih = height - m.top - m.bottom;

    const years = rows.map((r) => r.year);
    const x = scaleLinear().domain([years[0], years[years.length - 1]]).range([0, iw]);
    const fossil = rows.map((r) => (r.fossil ?? 0) / 1000);
    const luc = rows.map((r) => (r.luc ?? 0) / 1000);
    const ymax = max(showLuc ? fossil.concat(luc) : fossil.map((v) => v * (1 + FOSSIL_UNCERTAINTY))) ?? 1;
    const y = scaleLinear().domain([0, ymax]).nice().range([ih, 0]);

    legend.innerHTML = "";
    legend.append(
      h("li", {}, h("span", { class: "key", style: `--c:${INK}` }), "Fossil fuels + cement"),
      h("li", {}, h("span", { class: "key band", style: `--c:${INK}` }), `Approx. ±${FOSSIL_UNCERTAINTY * 100}% uncertainty`),
    );
    if (showLuc) legend.append(h("li", {}, h("span", { class: "key dash", style: `--c:${ACCENT}` }), "Land-use change (very uncertain)"));

    chart.innerHTML = "";
    const svg = select(chart).append("svg")
      .attr("viewBox", `0 0 ${width} ${height}`).attr("width", width).attr("height", height)
      .attr("tabindex", 0).attr("role", "img")
      .attr("aria-label", `Line chart of global CO2 emissions from ${years[0]} to ${years[years.length - 1]}, rising from ${fmtGt(rows[0].fossil ?? 0, 1)} to ${fmtGt(rows[rows.length - 1].fossil ?? 0, 1)} gigatonnes per year. Use the left and right arrow keys to read each year.`);
    const g = svg.append("g").attr("transform", `translate(${m.left},${m.top})`);

    g.append("g").attr("class", "grid").call(axisLeft(y).ticks(5).tickSize(-iw).tickFormat(() => ""));
    g.append("g").attr("class", "axis").call(axisLeft(y).ticks(5).tickSizeOuter(0));
    g.append("g").attr("class", "axis").attr("transform", `translate(0,${ih})`)
      .call(axisBottom(x).ticks(narrow ? 4 : 8).tickFormat((d) => String(d)).tickSizeOuter(0));
    g.append("text").attr("class", "axis-title").attr("x", -m.left + 4).attr("y", -10).text("Gt CO₂ per year (billion tonnes)");

    // uncertainty band (fossil)
    g.append("path").datum(rows)
      .attr("fill", INK).attr("fill-opacity", 0.14)
      .attr("d", area<WorldRow>().x((d) => x(d.year))
        .y0((d) => y(((d.fossil ?? 0) / 1000) * (1 - FOSSIL_UNCERTAINTY)))
        .y1((d) => y(((d.fossil ?? 0) / 1000) * (1 + FOSSIL_UNCERTAINTY))));
    g.append("path").datum(rows).attr("fill", "none").attr("stroke", INK).attr("stroke-width", 2.4)
      .attr("stroke-linejoin", "round")
      .attr("d", line<WorldRow>().defined((d) => d.fossil != null).x((d) => x(d.year)).y((d) => y((d.fossil ?? 0) / 1000)));
    if (showLuc) {
      g.append("path").datum(rows).attr("fill", "none").attr("stroke", ACCENT).attr("stroke-width", 2)
        .attr("stroke-dasharray", "5 4")
        .attr("d", line<WorldRow>().defined((d) => d.luc != null).x((d) => x(d.year)).y((d) => y((d.luc ?? 0) / 1000)));
    }

    // direct label for the last point
    const last = rows[rows.length - 1];
    g.append("text").attr("class", "label-strong").attr("x", x(last.year)).attr("y", y((last.fossil ?? 0) / 1000) - 12)
      .attr("text-anchor", "end").text(`${fmtGt(last.fossil ?? 0)} Gt in ${last.year}`);

    // event markers sit on a strip under the x axis
    const stripY = ih + 38;
    g.append("line").attr("x1", 0).attr("x2", iw).attr("y1", stripY).attr("y2", stripY).attr("stroke", "#d8d0bd");
    // markers closer than one marker-width are moved onto a lower row so they never overlap
    const rowEnd: number[] = [];
    const rowOf = events.map((ev) => {
      let r = 0;
      while (rowEnd[r] !== undefined && x(ev.year) - rowEnd[r] < 24) r++;
      rowEnd[r] = x(ev.year);
      return r;
    });
    events.forEach((ev, i) => {
      const my = stripY + rowOf[i] * 24;
      const mk = g.append("g").attr("transform", `translate(${x(ev.year)},${my})`).classed("clickable", true);
      g.append("line").attr("x1", x(ev.year)).attr("x2", x(ev.year)).attr("y1", y((rows[ev.year - years[0]].fossil ?? 0) / 1000)).attr("y2", my - 9)
        .attr("stroke", "#5c564a").attr("stroke-width", 1).attr("stroke-dasharray", "2 3").attr("opacity", 0.7);
      mk.append("circle").attr("r", 10).attr("fill", INK);
      mk.append("text").attr("class", "marker-num").text(i + 1);
      mk.append("circle").attr("r", 22).attr("fill", "transparent"); // touch target
      const content = `<div class="tt-title">${ev.year} · ${ev.title}</div>${ev.text}`;
      mk.on("pointerenter pointerdown", (e: PointerEvent) => { e.stopPropagation(); showTip(content, e.clientX, e.clientY); })
        .on("pointerleave", (e: PointerEvent) => { if (e.pointerType === "mouse") hideTip(); });
    });

    // scrubber
    const cursor = g.append("g").attr("pointer-events", "none").classed("is-hidden", true);
    cursor.append("line").attr("y1", 0).attr("y2", ih).attr("stroke", INK).attr("stroke-width", 1);
    const dotF = cursor.append("circle").attr("r", 5).attr("fill", INK).attr("stroke", "#fff").attr("stroke-width", 2);
    const dotL = cursor.append("circle").attr("r", 5).attr("fill", ACCENT).attr("stroke", "#fff").attr("stroke-width", 2);

    attachScrub({
      svg: svg.node() as SVGSVGElement, x, years, marginLeft: m.left,
      onIndex: (i, pos) => {
        const r = rows[i];
        cursor.classed("is-hidden", false);
        cursor.select("line").attr("x1", x(r.year)).attr("x2", x(r.year));
        dotF.attr("cx", x(r.year)).attr("cy", y((r.fossil ?? 0) / 1000));
        dotL.attr("cx", x(r.year)).attr("cy", y((r.luc ?? 0) / 1000)).attr("display", showLuc && r.luc != null ? null : "none");
        const f = (r.fossil ?? 0) / 1000;
        let body = `<div class="tt-title num">${r.year}</div><table><tr><td>Fossil + cement</td><td>${fmtGt(r.fossil ?? 0)} Gt</td></tr>`
          + `<tr><td>Range (±${FOSSIL_UNCERTAINTY * 100}%)</td><td>${fmtNum(f * (1 - FOSSIL_UNCERTAINTY), 1)}–${fmtNum(f * (1 + FOSSIL_UNCERTAINTY), 1)}</td></tr>`;
        if (showLuc && r.luc != null) body += `<tr><td>Land-use change</td><td>${fmtGt(r.luc)} Gt</td></tr>`;
        const prev = i > 0 ? rows[i - 1].fossil : null;
        if (prev && r.fossil) body += `<tr><td>vs. previous year</td><td>${(r.fossil / prev - 1 >= 0 ? "+" : "")}${fmtPct((r.fossil / prev - 1) * 100)}</td></tr>`;
        showTip(body + "</table>", pos?.clientX ?? 0, pos?.clientY ?? 0);
      },
      onLeave: () => { cursor.classed("is-hidden", true); hideTip(); },
    });
  }

  responsive(chart, draw);
}
