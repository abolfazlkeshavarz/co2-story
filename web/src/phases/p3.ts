import { area, arc, axisBottom, axisLeft, curveLinear, extent, line, max, min, pie, scaleBand, scaleLinear, scaleLog, interpolateOranges, scaleSequential, range as d3range } from "d3";
import { responsive, isNarrow } from "../lib/chart";
import { h, segmented, esc } from "../lib/dom";
import { makeSvg } from "../lib/kit";
import { fmtNum, shortName } from "../lib/format";
import { hideTip, showTip } from "../lib/tooltip";
import { bindInsights } from "../lib/bind";
import { GROUP_COLORS } from "../lib/palette";
import { hash01 } from "../lib/stats";
import { loadJson, type Groups, type Insights, type Meta, type Panel, type World } from "../lib/data";

interface Item { label: string; value: number; color: string; }

/** A figure card with a heading, a chart slot, and a caption. */
function card(title: string, sub: string): { root: HTMLElement; chart: HTMLElement } {
  const chart = h("div", { class: "chart" });
  const root = h("figure", { class: "figure compact" }, h("h3", { class: "figure-title" }, title), h("p", { class: "figure-sub" }, sub), chart);
  return { root, chart };
}

function discussion(rows: [string, string][]): HTMLElement {
  const t = h("div", { class: "table-wrap" });
  t.innerHTML = `<table class="doc-table"><tbody>${rows.map(([k, v]) => `<tr><th scope="row">${k}</th><td>${v}</td></tr>`).join("")}</tbody></table>`;
  return t;
}

/* ------------------------------------------------------------------ charts */

function pieChart(chart: HTMLElement, width: number, items: Item[]): void {
  const narrow = isNarrow(width);
  const size = Math.min(width, 380);
  const r = size / 2 - 4;
  const total = items.reduce((a, d) => a + d.value, 0);
  const svg = makeSvg(chart, width, size, `Pie chart of shares: ${items.map((d) => `${d.label} ${fmtNum((d.value / total) * 100, 0)}%`).join(", ")}.`);
  const g = svg.append("g").attr("transform", `translate(${width / 2},${size / 2})`);
  const slices = pie<Item>().sort(null).value((d) => d.value)(items);
  const a = arc<(typeof slices)[number]>().innerRadius(0).outerRadius(r);
  g.selectAll("path").data(slices).join("path").attr("class", "slice").attr("d", a).attr("fill", (d) => d.data.color)
    .on("pointerenter pointerdown pointermove", (e: PointerEvent, d) => showTip(`<div class="tt-title">${esc(d.data.label)}</div>${fmtNum((d.data.value / total) * 100, 1)}%`, e.clientX, e.clientY))
    .on("pointerleave", (e: PointerEvent) => { if (e.pointerType === "mouse") hideTip(); });
  const label = arc<(typeof slices)[number]>().innerRadius(r * 0.68).outerRadius(r * 0.68);
  g.selectAll("text").data(slices.filter((d) => d.data.value / total >= 0.06)).join("text").attr("class", "slice-label").attr("transform", (d) => `translate(${label.centroid(d)})`).attr("text-anchor", "middle").attr("dominant-baseline", "central")
    .text((d) => (narrow ? `${fmtNum((d.data.value / total) * 100, 0)}%` : `${shortName(d.data.label, 10)} ${fmtNum((d.data.value / total) * 100, 0)}%`));
}

function barChart(chart: HTMLElement, width: number, items: Item[], opt: { baseline: number; unit: string; digits?: number; dots?: boolean }): void {
  const narrow = isNarrow(width);
  const m = { top: 8, right: 44, bottom: 36, left: narrow ? 96 : 130 };
  const rowH = 26;
  const iw = width - m.left - m.right, ih = items.length * rowH;
  const top = max(items, (d) => d.value) ?? 1;
  const x = scaleLinear().domain([opt.baseline, top * 1.05]).nice().range([0, iw]);
  const y = scaleBand<string>().domain(items.map((d) => d.label)).range([0, ih]).padding(0.28);
  const svg = makeSvg(chart, width, m.top + ih + m.bottom, `${opt.dots ? "Lollipop" : "Bar"} chart of ${items.length} values, axis starting at ${opt.baseline}.`);
  const g = svg.append("g").attr("transform", `translate(${m.left},${m.top})`);
  g.append("g").attr("class", "grid").attr("transform", `translate(0,${ih})`).call(axisBottom(x).ticks(5).tickSize(-ih).tickFormat(() => ""));
  g.append("g").attr("class", "axis").attr("transform", `translate(0,${ih})`).call(axisBottom(x).ticks(narrow ? 4 : 6).tickSizeOuter(0));
  g.append("g").attr("class", "axis").call(axisLeft(y).tickFormat((l) => (narrow ? shortName(String(l), 13) : String(l))).tickSize(0)).select(".domain").remove();
  g.append("text").attr("class", "axis-title").attr("x", iw).attr("y", ih + 32).attr("text-anchor", "end").text(`${opt.unit} →`);
  const tip = (e: PointerEvent, d: Item) => showTip(`<div class="tt-title">${esc(d.label)}</div>${fmtNum(d.value, opt.digits ?? 1)} ${opt.unit}`, e.clientX, e.clientY);
  const row = g.selectAll("g.row").data(items).join("g").attr("class", "row").attr("transform", (d) => `translate(0,${(y(d.label) ?? 0) + y.bandwidth() / 2})`);
  if (opt.dots) {
    row.append("line").attr("class", "stem").attr("x1", x(opt.baseline)).attr("x2", (d) => x(d.value));
    row.append("circle").attr("class", "lolli").attr("cx", (d) => x(d.value)).attr("r", 6).attr("fill", (d) => d.color);
  } else {
    row.append("rect").attr("class", "p3-bar").attr("x", x(opt.baseline)).attr("y", -y.bandwidth() / 2).attr("width", (d) => Math.max(0, x(d.value) - x(opt.baseline))).attr("height", y.bandwidth()).attr("fill", (d) => d.color);
  }
  row.append("text").attr("class", "bar-value num").attr("x", (d) => x(d.value) + (opt.dots ? 11 : 5)).attr("dominant-baseline", "central").text((d) => fmtNum(d.value, opt.digits ?? 1));
  row.append("rect").attr("class", "hit").attr("x", -m.left).attr("width", width).attr("y", -rowH / 2).attr("height", rowH)
    .on("pointerenter pointerdown pointermove", (e: PointerEvent, d) => tip(e, d)).on("pointerleave", (e: PointerEvent) => { if (e.pointerType === "mouse") hideTip(); });
}

function timeChart(chart: HTMLElement, width: number, pts: [number, number][], opt: { kind: "line" | "area"; baseline: number; unit: string }): void {
  const narrow = isNarrow(width);
  const m = { top: 14, right: 14, bottom: 34, left: narrow ? 42 : 52 };
  const height = narrow ? 260 : 300;
  const iw = width - m.left - m.right, ih = height - m.top - m.bottom;
  const x = scaleLinear().domain(extent(pts, (d) => d[0]) as [number, number]).range([0, iw]);
  const y = scaleLinear().domain([opt.baseline, (max(pts, (d) => d[1]) ?? 1) * 1.05]).nice().range([ih, 0]);
  const svg = makeSvg(chart, width, height, `${opt.kind === "area" ? "Area" : "Line"} chart of ${opt.unit} from ${pts[0][0]} to ${pts.at(-1)?.[0]}; vertical axis starts at ${opt.baseline}.`);
  const g = svg.append("g").attr("transform", `translate(${m.left},${m.top})`);
  g.append("g").attr("class", "grid").call(axisLeft(y).ticks(5).tickSize(-iw).tickFormat(() => ""));
  g.append("g").attr("class", "axis").attr("transform", `translate(0,${ih})`).call(axisBottom(x).ticks(narrow ? 4 : 7).tickFormat((d) => String(d)).tickSizeOuter(0));
  g.append("g").attr("class", "axis").call(axisLeft(y).ticks(5).tickSizeOuter(0));
  g.append("text").attr("class", "axis-title").attr("x", -m.left + 4).attr("y", -3).text(opt.unit);
  if (opt.kind === "area") g.append("path").attr("class", "p3-area").attr("d", area<[number, number]>().x((d) => x(d[0])).y0(ih).y1((d) => y(d[1])).curve(curveLinear)(pts));
  g.append("path").attr("class", "p3-line").attr("d", line<[number, number]>().x((d) => x(d[0])).y((d) => y(d[1])).curve(curveLinear)(pts));
  if (opt.baseline > 0) g.append("text").attr("class", "warn-text").attr("x", iw).attr("y", ih - 8).attr("text-anchor", "end").text(`Axis starts at ${fmtNum(opt.baseline, 0)}, not zero`);
}

interface Pt { x: number; y: number; name?: string; }

function scatterChart(chart: HTMLElement, width: number, pts: Pt[]): void {
  const narrow = isNarrow(width);
  const m = { top: 12, right: 14, bottom: 44, left: narrow ? 42 : 52 };
  const height = narrow ? 300 : 360;
  const iw = width - m.left - m.right, ih = height - m.top - m.bottom;
  const x = scaleLog().domain(extent(pts, (d) => d.x) as [number, number]).range([0, iw]).nice();
  const y = scaleLog().domain(extent(pts, (d) => d.y) as [number, number]).range([ih, 0]).nice();
  const svg = makeSvg(chart, width, height, `Scatter plot of ${pts.length} points, both axes logarithmic.`);
  const g = svg.append("g").attr("transform", `translate(${m.left},${m.top})`);
  g.append("g").attr("class", "axis").attr("transform", `translate(0,${ih})`).call(axisBottom(x).ticks(5, "~s").tickSizeOuter(0));
  g.append("g").attr("class", "axis").call(axisLeft(y).ticks(5, "~s").tickSizeOuter(0));
  g.append("text").attr("class", "axis-title").attr("x", iw).attr("y", ih + 38).attr("text-anchor", "end").text("Income per person (international-$, log) →");
  g.append("text").attr("class", "axis-title").attr("x", -m.left + 4).attr("y", -1).text("t CO₂ per person (log)");
  g.selectAll("circle").data(pts).join("circle").attr("class", "dot p3-dot").attr("cx", (d) => x(d.x)).attr("cy", (d) => y(d.y)).attr("r", pts.length > 500 ? 2.2 : 4.2)
    .on("pointerenter pointerdown pointermove", (e: PointerEvent, d) => { if (d.name) showTip(`<div class="tt-title">${esc(d.name)}</div>${fmtNum(d.y, 1)} t CO₂ per person`, e.clientX, e.clientY); })
    .on("pointerleave", (e: PointerEvent) => { if (e.pointerType === "mouse") hideTip(); });
}

function binChart(chart: HTMLElement, width: number, pts: Pt[]): void {
  const narrow = isNarrow(width);
  const m = { top: 12, right: 14, bottom: 44, left: narrow ? 42 : 52 };
  const height = narrow ? 300 : 360;
  const iw = width - m.left - m.right, ih = height - m.top - m.bottom;
  const x = scaleLog().domain(extent(pts, (d) => d.x) as [number, number]).range([0, iw]).nice();
  const y = scaleLog().domain(extent(pts, (d) => d.y) as [number, number]).range([ih, 0]).nice();
  const NX = narrow ? 8 : 12, NY = narrow ? 7 : 10;
  const [lx0, lx1] = (x.domain() as number[]).map(Math.log10), [ly0, ly1] = (y.domain() as number[]).map(Math.log10);
  const counts = new Map<string, number>();
  for (const p of pts) {
    const i = Math.min(NX - 1, Math.floor(((Math.log10(p.x) - lx0) / (lx1 - lx0)) * NX));
    const j = Math.min(NY - 1, Math.floor(((Math.log10(p.y) - ly0) / (ly1 - ly0)) * NY));
    counts.set(`${i},${j}`, (counts.get(`${i},${j}`) ?? 0) + 1);
  }
  const top = max([...counts.values()]) ?? 1;
  const color = scaleSequential(interpolateOranges).domain([0, top]);
  const svg = makeSvg(chart, width, height, `Binned heatmap of ${pts.length} points: darker cells hold more points. Both axes logarithmic.`);
  const g = svg.append("g").attr("transform", `translate(${m.left},${m.top})`);
  const cw = iw / NX, chh = ih / NY;
  for (const [key, n] of counts) {
    const [i, j] = key.split(",").map(Number);
    g.append("rect").attr("class", "cell").attr("x", i * cw).attr("y", ih - (j + 1) * chh).attr("width", cw - 1).attr("height", chh - 1).attr("fill", color(n))
      .on("pointerenter pointerdown pointermove", (e: PointerEvent) => showTip(`<div class="tt-title">${n} point${n > 1 ? "s" : ""} in this cell</div>`, e.clientX, e.clientY))
      .on("pointerleave", (e: PointerEvent) => { if (e.pointerType === "mouse") hideTip(); });
  }
  g.append("g").attr("class", "axis").attr("transform", `translate(0,${ih})`).call(axisBottom(x).ticks(5, "~s").tickSizeOuter(0));
  g.append("g").attr("class", "axis").call(axisLeft(y).ticks(5, "~s").tickSizeOuter(0));
  g.append("text").attr("class", "axis-title").attr("x", iw).attr("y", ih + 38).attr("text-anchor", "end").text("Income per person (international-$, log) →");
  g.append("text").attr("class", "axis-title").attr("x", -m.left + 4).attr("y", -1).text(`t CO₂ per person (log); darkest cell = ${top} point${top > 1 ? "s" : ""}`);
}

/* ------------------------------------------------------------------ page */

export function renderPhase3(el: HTMLElement, insights: Insights, meta: Meta): void {
  el.innerHTML = `<div class="wrap doc">
    <section class="doc-section"><p class="lede">Every case below fixes the <strong>data subset</strong>, the <strong>aggregation</strong> and the <strong>message</strong>, and changes only the visual encoding. The numbers in the text are computed from the same files as the charts.</p></section>
    <div id="p3-a"></div><div id="p3-b"></div><div id="p3-c"></div><div id="p3-d"></div>
  </div>`;
  const q = (id: string) => el.querySelector<HTMLElement>(id) as HTMLElement;
  void Promise.all([loadJson<Groups>("groups"), loadJson<Panel>("panel"), loadJson<World>("world")]).then(([groups, panel, world]) => {
    caseA(q("#p3-a"), groups, insights, meta);
    caseB(q("#p3-b"), panel, insights, meta);
    caseC(q("#p3-c"), world, meta);
    caseD(q("#p3-d"), panel, meta);
    bindInsights(el, insights, { last_year: meta.last_year });
  });
}

function section(id: string, family: string, title: string, message: string): HTMLElement {
  const s = h("section", { class: "doc-section case", "aria-labelledby": `${id}-t` });
  const head = h("div");
  head.innerHTML = `<p class="eyebrow">${family}</p><h2 id="${id}-t">${title}</h2><p class="message"><strong>Message:</strong> ${message}</p>`;
  s.append(head);
  return s;
}

function caseA(root: HTMLElement, groups: Groups, insights: Insights, meta: Meta): void {
  const last = groups.years.length - 1;
  const items: Item[] = groups.series.map((s) => ({ label: s.key === "Rest" ? "Rest of world" : s.name, value: s.annual[last] ?? 0, color: GROUP_COLORS[s.key] ?? "#999" })).sort((a, b) => (a.label === "Rest of world" ? 1 : b.label === "Rest of world" ? -1 : b.value - a.value));
  const sh = insights.shares;
  const s = section("p3a", "Case 1 · Composition", "Who emits the world’s CO₂?", `In ${meta.last_year}, <strong>China emits ${fmtNum(sh.China.annual_share, 0)}% of global CO₂, more than the United States (${fmtNum(sh["United States"].annual_share, 0)}%) and India (${fmtNum(sh.India.annual_share, 0)}%) combined.</strong> Data: fossil CO₂ of nine countries plus the rest of the world, ${meta.last_year}.`);
  const pair = h("div", { class: "pair" });
  const a = card("Chart A: pie", "Angle and area encode each share."), b = card("Chart B: sorted bars", "Length from a common zero encodes each value.");
  pair.append(a.root, b.root);
  const key = h("ul", { class: "legend" }, ...items.map((d) => h("li", {}, h("span", { class: "key dot", style: `--c:${d.color}` }), d.label)));
  a.root.append(key);
  s.append(pair, discussion([
    ["How each encodes it", "The pie encodes a share as an <em>angle</em> (and area) and fills a whole circle, so parts-of-a-whole is built in. The bar chart encodes the value as <em>length</em> from a common baseline."],
    ["Perception, clarity, bias", "Angles are judged less accurately than lengths: telling 13% from 8% in the pie takes effort, in the bars it is immediate. Ten slices need a legend or crowded labels. Sorting makes the ranking the first thing you see in the bars; the pie keeps the data order. Neither chart is biased if drawn honestly, but the pie’s precision is low."],
    ["Recommendation", "Use the <strong>sorted bars</strong> for a general audience that must compare countries. Keep a pie only for two or three parts where the question is “more or less than half?”."],
    ["Limits: scarce data", "With two or three categories a pie is fine and even better. With one observation per category there is no uncertainty to show in either."],
    ["Limits: big data", "Beyond about six slices the pie fails (tiny wedges, unreadable labels); bars scale to a few dozen categories, after which a treemap or a top-N plus “other” is needed."],
  ]));
  root.append(s);
  responsive(a.chart, (w) => pieChart(a.chart, w, items));
  responsive(b.chart, (w) => barChart(b.chart, w, items, { baseline: 0, unit: "Mt CO₂", digits: 0 }));
}

function caseB(root: HTMLElement, panel: Panel, insights: Insights, meta: Meta): void {
  const i = meta.last_year - panel.years[0];
  const all = Object.entries(panel.data).filter(([, d]) => d.co2pc[i] != null && (d.pop[i] ?? 0) >= 1_000_000).map(([iso, d]) => ({ iso, name: panel.countries[iso].n, v: d.co2pc[i] as number })).sort((a, b) => b.v - a.v);
  const top = all.slice(0, 12);
  const us = insights.shares["United States"].per_capita as number;
  const items: Item[] = top.map((d) => ({ label: d.name, value: d.v, color: "#0072b2" }));
  let baseline = 0;
  const s = section("p3b", "Case 2 · Comparison", "Who emits the most per person?", `In ${meta.last_year}, <strong>${esc(top[0].name)} emits ${fmtNum(top[0].v, 0)} t of CO₂ per person, ${fmtNum(top[0].v / us, 1)} times the United States (${fmtNum(us, 0)} t).</strong> Data: the 12 countries with the highest CO₂ per person among those with at least one million people, ${meta.last_year}.`);
  const ctl = segmented<"0" | "10">("Axis starts at", [{ value: "0", text: "Axis from zero" }, { value: "10", text: "Axis from 10 t (truncated)" }], "0", (v) => { baseline = Number(v); redraw(); });
  const pair = h("div", { class: "pair" });
  const a = card("Chart A: bars", "Length of a bar from the baseline."), b = card("Chart B: lollipop (dot plot)", "Position of a dot on the axis; the stem is secondary.");
  pair.append(a.root, b.root);
  const controls = h("div", { class: "controls" }, h("div", { class: "control-group" }, h("span", { class: "control-label" }, "Try it"), ctl));
  s.append(controls, pair, discussion([
    ["How each encodes it", "Bars: length of a filled rectangle. Lollipop: position of a dot on a common scale; the thin stem only guides the eye."],
    ["Perception, clarity, bias", "Both rely on position along a common scale, the most accurate channel. The difference appears when the axis is cut: bars are read by <em>length</em>, so truncating the axis makes the US bar look a fraction of Qatar’s even though the real ratio is much smaller than the bars suggest. Dots are read by <em>position</em>, so a truncated axis is a lesser lie. Press “truncated” above and compare."],
    ["Recommendation", "For an audience reading ratios (“twice as much”), use <strong>bars from zero</strong>. Use the lollipop when the interest is the ranking and many categories, or when a non-zero axis is justified. A lollipop with 12 to 40 rows has much less ink than the same number of fat bars."],
    ["Limits: scarce data", "With few observations bars are the clearest. Neither chart shows uncertainty; add error bars or a note when estimates are rough."],
    ["Limits: big data", "Past about 40 rows both charts need scrolling, grouping or a top-N filter; for hundreds of countries a distribution (box plot, histogram) or a map is better. Lollipops stay readable longer because they use less ink."],
  ]));
  root.append(s);
  const redraw = () => {
    barChart(a.chart, wa(), items, { baseline, unit: "t CO₂ per person" });
    barChart(b.chart, wb(), items, { baseline, unit: "t CO₂ per person", dots: true });
  };
  let wa = () => a.chart.getBoundingClientRect().width || 400, wb = () => b.chart.getBoundingClientRect().width || 400;
  responsive(a.chart, (w) => { wa = () => w; barChart(a.chart, w, items, { baseline, unit: "t CO₂ per person" }); });
  responsive(b.chart, (w) => { wb = () => w; barChart(b.chart, w, items, { baseline, unit: "t CO₂ per person", dots: true }); });
}

function caseC(root: HTMLElement, world: World, meta: Meta): void {
  const from = 1950;
  const pts: [number, number][] = world.rows.filter((r) => r.year >= from && r.fossil != null).map((r) => [r.year, (r.fossil as number) / 1000]);
  const factor = pts[pts.length - 1][1] / pts[0][1];
  let truncated = false;
  const s = section("p3c", "Case 3 · Trend", "How has global CO₂ changed?", `<strong>Global fossil CO₂ is about ${fmtNum(factor, 1)} times higher in ${meta.last_year} than in ${from}, with only brief dips.</strong> Data: yearly fossil and cement CO₂ of the world, ${from} to ${meta.last_year}, in Gt.`);
  const ctl = segmented<"zero" | "tight">("Vertical axis", [{ value: "zero", text: "Axis from zero" }, { value: "tight", text: "Axis fitted to the data" }], "zero", (v) => { truncated = v === "tight"; redraw(); });
  const pair = h("div", { class: "pair" });
  const a = card("Chart A: line", "Position of a point per year, joined."), b = card("Chart B: area", "The same line with the region below it filled.");
  pair.append(a.root, b.root);
  s.append(h("div", { class: "controls" }, h("div", { class: "control-group" }, h("span", { class: "control-label" }, "Try it"), ctl)), pair, discussion([
    ["How each encodes it", "Line: position (height) at each year, with the slope as the visual cue for change. Area: the same position, plus the <em>area</em> under the curve, which the eye reads as an accumulated quantity."],
    ["Perception, clarity, bias", "Lines make slope and turning points (1973, 2009, 2020) easy to see. The filled area adds weight and makes a single series look more dramatic, but the area itself means nothing here (CO₂ per year is a rate, so its area <em>is</em> total emitted, which is a different message). Fit the axis to the data and the area chart becomes a lie, because the fill implies a zero baseline; the line stays honest."],
    ["Recommendation", "For one series and a message about change, use the <strong>line</strong>. Use an area chart only for a quantity whose accumulation matters, or for stacked parts of a whole (as in Chapter 2)."],
    ["Limits: scarce data", "With a handful of points a line implies a smooth path between them that you did not measure; use points or a dot-and-line, or a bar chart."],
    ["Limits: big data", "With thousands of points per series a line becomes a hairball: aggregate (daily to monthly), smooth, or use small multiples. Many overlapping areas hide each other, so stack or facet them."],
  ]));
  root.append(s);
  let wa = 400, wb = 400;
  const redraw = () => {
    const base = truncated ? Math.floor((min(pts, (d) => d[1]) ?? 0) * 0.9) : 0;
    timeChart(a.chart, wa, pts, { kind: "line", baseline: base, unit: "Gt CO₂ per year" });
    timeChart(b.chart, wb, pts, { kind: "area", baseline: base, unit: "Gt CO₂ per year" });
  };
  responsive(a.chart, (w) => { wa = w; redraw(); });
  responsive(b.chart, (w) => { wb = w; redraw(); });
}

function caseD(root: HTMLElement, panel: Panel, meta: Meta): void {
  const i = meta.gdp_last_year - panel.years[0];
  const real: Pt[] = Object.entries(panel.data).filter(([, d]) => d.gdppc[i] && d.co2pc[i] && d.co2pc[i]! > 0 && (d.pop[i] ?? 0) >= 1_000_000).map(([iso, d]) => ({ x: d.gdppc[i] as number, y: d.co2pc[i] as number, name: panel.countries[iso].n }));
  // a simulated "big data" version: the same cloud, resampled with log-space noise (clearly labelled as a simulation)
  const big: Pt[] = d3range(3000).map((k) => {
    const p = real[Math.floor(hash01(`s${k}`) * real.length)];
    const nx = (hash01(`x${k}`) + hash01(`y${k}`) + hash01(`z${k}`) - 1.5) * 0.35, ny = (hash01(`u${k}`) + hash01(`v${k}`) + hash01(`w${k}`) - 1.5) * 0.35;
    return { x: p.x * 10 ** nx, y: p.y * 10 ** ny };
  });
  const lx = real.map((p) => Math.log10(p.x)), ly = real.map((p) => Math.log10(p.y));
  const mx = lx.reduce((a, b) => a + b, 0) / lx.length, my = ly.reduce((a, b) => a + b, 0) / ly.length;
  const r = lx.reduce((a, v, k) => a + (v - mx) * (ly[k] - my), 0) / Math.sqrt(lx.reduce((a, v) => a + (v - mx) ** 2, 0) * ly.reduce((a, v) => a + (v - my) ** 2, 0));
  let useBig = false;
  const s = section("p3d", "Case 4 · Relationship", "Does income go with emissions per person?", `<strong>Richer countries tend to emit more CO₂ per person (correlation of the logarithms r = ${fmtNum(r, 2)}), but at any income the spread is wide.</strong> Data: ${real.length} countries with at least one million people and income data, ${meta.gdp_last_year}.`);
  const ctl = segmented<"real" | "big">("Amount of data", [{ value: "real", text: `Real data (${real.length} countries)` }, { value: "big", text: "Simulated big data (3,000 points)" }], "real", (v) => { useBig = v === "big"; redraw(); });
  const pair = h("div", { class: "pair" });
  const a = card("Chart A: scatter plot", "One dot per observation: position on two axes."), b = card("Chart B: binned heatmap", "Counts in a grid of cells; colour is the count.");
  pair.append(a.root, b.root);
  s.append(h("div", { class: "controls" }, h("div", { class: "control-group" }, h("span", { class: "control-label" }, "Try it"), ctl)), pair, discussion([
    ["How each encodes it", "Scatter: two positions per observation, so each country can be found and named. Heatmap: the observations are grouped into cells and only the <em>count</em> is encoded, as colour lightness."],
    ["Perception, clarity, bias", "The scatter shows the trend, the outliers and the spread at once, and every dot can be identified. The heatmap loses the individual and the exact values, and its look depends on the bin size and the bin edges (a choice that can create or hide patterns). Colour for counts is read less precisely than position."],
    ["Recommendation", "With a couple of hundred observations use the <strong>scatter</strong>. Switch to the heatmap when there are thousands of points and they overprint."],
    ["Limits: scarce data", "A grid of 10 × 12 cells over 150 points leaves most cells empty or holding one or two points, so the heatmap is mostly noise. Scatter handles it, but a trend line from few points can mislead."],
    ["Limits: big data", "Press “Simulated big data”: the scatter turns into a blob where density cannot be judged (overplotting), while the heatmap reveals the structure. Transparency, smaller dots or hexagonal bins are the usual fixes (see phase 2)."],
  ]));
  root.append(s);
  let wa = 400, wb = 400;
  const redraw = () => { const d = useBig ? big : real; scatterChart(a.chart, wa, d); binChart(b.chart, wb, d); };
  responsive(a.chart, (w) => { wa = w; redraw(); });
  responsive(b.chart, (w) => { wb = w; redraw(); });
}
