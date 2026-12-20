import { axisBottom, axisLeft, bisector, extent, line, max, min, pointer, scaleLinear, scaleUtc, select, utcFormat } from "d3";
import { isNarrow, responsive } from "../lib/chart";
import { h, segmented } from "../lib/dom";
import { fmtNum } from "../lib/format";
import {
  ago, fmtDay, fmtMonth, fmtSlot, latestActual, loadLive, onLive, parseDay, parseSlot, yearOnYear,
  type GridPoint, type LiveData,
} from "../lib/live";
import { hideTip, showTip } from "../lib/tooltip";

const DAY = 24 * 3600 * 1000;
/** Widely quoted estimate of the level before industrialisation (ice cores), in ppm. */
const PRE_INDUSTRIAL_PPM = 280;

interface Tile { label: string; value: string; note: string; }

function tiles(items: Tile[]): HTMLElement {
  const ul = h("ul", { class: "live-tiles" });
  for (const t of items) {
    const li = h("li", { class: "live-tile" }, h("span", { class: "live-tile-label" }, t.label), h("strong", { class: "live-tile-value num" }, t.value), h("span", { class: "live-tile-note" }, t.note));
    ul.append(li);
  }
  return ul;
}

/** One line that says where the numbers came from and how fresh they are. */
function statusLine(d: LiveData, key: "co2" | "grid"): HTMLElement {
  const st = d.status[key] ?? { ok: false };
  const p = h("p", { class: "status-line live-status" });
  if (d.mode === "server") {
    const stale = !st.ok;
    p.classList.toggle("is-stale", stale);
    p.innerHTML = `<span class="live-dot${stale ? " off" : ""}" aria-hidden="true"></span><strong>Live</strong>: collected by this site’s server, last checked ${ago(st.attempt ?? st.updated)}.${stale ? ` The last check failed (${st.error || "no answer"}), so this is the previous data.` : ""}`;
  } else {
    p.innerHTML = `<span class="live-dot snap" aria-hidden="true"></span><strong>Snapshot</strong>: fetched ${ago(st.updated ?? d.generated)} by a scheduled build. GitHub Pages is static, so it cannot update while you read; the self-hosted version of this site collects continuously and pushes updates to the page.`;
  }
  return p;
}

/** Shared hover and keyboard reading for a time series. Returns a function that places the marker. */
function attachReader<T>(opts: {
  svg: SVGSVGElement; rows: T[]; time: (r: T) => Date; xPos: (d: Date) => number; marginLeft: number;
  show: (r: T, clientX: number, clientY: number) => void; mark: (r: T | null) => void;
}): void {
  const { svg, rows, time, xPos, marginLeft, show, mark } = opts;
  if (!rows.length) return;
  const times = rows.map((r) => time(r).getTime());
  const bis = bisector((t: number) => t).center;
  let cur = rows.length - 1;
  const at = (i: number, cx: number, cy: number) => { cur = i; mark(rows[i]); show(rows[i], cx, cy); };
  const fromPointer = (e: PointerEvent) => {
    const [px] = pointer(e, svg);
    const lo = xPos(time(rows[0])) + marginLeft, hi = xPos(time(rows[rows.length - 1])) + marginLeft;
    const f = (px - lo) / Math.max(1, hi - lo);
    const t = times[0] + f * (times[times.length - 1] - times[0]);
    at(bis(times, t), e.clientX, e.clientY);
  };
  svg.addEventListener("pointermove", fromPointer);
  svg.addEventListener("pointerdown", fromPointer);
  svg.addEventListener("pointerleave", (e) => { if (e.pointerType === "mouse") { mark(null); hideTip(); } });
  svg.addEventListener("blur", () => { mark(null); hideTip(); });
  svg.addEventListener("keydown", (e) => {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : e.key === "PageUp" ? 10 : e.key === "PageDown" ? -10 : 0;
    if (e.key === "Escape") { mark(null); hideTip(); return; }
    if (e.key === "Home" || e.key === "End" || step) {
      e.preventDefault();
      const i = e.key === "Home" ? 0 : e.key === "End" ? rows.length - 1 : Math.max(0, Math.min(rows.length - 1, cur + step));
      const r = svg.getBoundingClientRect();
      at(i, r.left + marginLeft + xPos(time(rows[i])), r.top + r.height / 3);
    }
  });
}

// ------------------------------------------------------------ CO2 at Mauna Loa

type CO2View = "all" | "year";

export async function mountCo2Live(root: HTMLElement): Promise<void> {
  const first = await loadLive();
  if (!first.co2) throw new Error("the live data has no CO₂ series yet");
  let data = first;
  let view: CO2View = "all";

  const status = h("div");
  const tileBox = h("div");
  const chart = h("div", { class: "chart" });
  const seg = segmented<CO2View>("Time range", [{ value: "all", text: "Since 1958" }, { value: "year", text: "Last 12 months" }], view, (v) => { view = v; draw(width); });
  root.append(status, tileBox, h("div", { class: "controls" }, h("div", { class: "control-group" }, h("span", { class: "control-label" }, "Range"), seg)), chart);

  let width = 0;
  function refreshText() {
    const co2 = data.co2;
    if (!co2) return;
    status.replaceChildren(statusLine(data, "co2"));
    const lastDay = co2.daily[co2.daily.length - 1];
    const yoy = yearOnYear(co2.monthly);
    const items: Tile[] = [];
    if (lastDay) items.push({ label: "Latest daily reading", value: `${fmtNum(lastDay.ppm, 2)} ppm`, note: fmtDay(parseDay(lastDay.d)) });
    if (yoy) items.push({ label: "Change in 12 months", value: `${yoy.change >= 0 ? "+" : "−"}${fmtNum(Math.abs(yoy.change), 2)} ppm`, note: `${fmtMonth(parseDay(yoy.before.d))} to ${fmtMonth(parseDay(yoy.now.d))}` });
    if (lastDay) items.push({ label: "Above pre-industrial", value: `+${fmtNum(lastDay.ppm - PRE_INDUSTRIAL_PPM, 0)} ppm`, note: `compared with about ${PRE_INDUSTRIAL_PPM} ppm before industry` });
    tileBox.replaceChildren(tiles(items));
  }

  function draw(w: number) {
    width = w;
    const co2 = data.co2;
    if (!co2 || !w) return;
    const narrow = isNarrow(w);
    const m = { top: 20, right: narrow ? 14 : 24, bottom: 44, left: narrow ? 48 : 58 };
    const height = narrow ? 300 : 400;
    const iw = w - m.left - m.right, ih = height - m.top - m.bottom;
    chart.innerHTML = "";

    const daily = co2.daily.slice(-366);
    const series = view === "all"
      ? co2.monthly.map((p) => ({ t: parseDay(p.d), v: p.avg, trend: p.trend, d: p.d }))
      : daily.map((p) => ({ t: parseDay(p.d), v: p.ppm, trend: null as number | null, d: p.d }));
    const [t0, t1] = extent(series, (s) => s.t) as [Date, Date];
    const x = scaleUtc().domain([t0, t1]).range([0, iw]);
    const lo = view === "all" ? PRE_INDUSTRIAL_PPM - 10 : (min(series, (s) => s.v) ?? 400) - 2;
    const hi = (max(series, (s) => s.v) ?? 430) + (view === "all" ? 6 : 2);
    const y = scaleLinear().domain([lo, hi]).nice().range([ih, 0]);

    const label = view === "all"
      ? `Line chart of monthly average CO2 at Mauna Loa from ${fmtMonth(t0)} to ${fmtMonth(t1)}, rising from ${fmtNum(series[0].v, 0)} to ${fmtNum(series[series.length - 1].v, 0)} parts per million, with a seasonal wobble. Use the arrow keys to read each month.`
      : `Line chart of daily CO2 at Mauna Loa over the last twelve months, ${fmtNum(series[series.length - 1].v, 1)} parts per million at the end. Use the arrow keys to read each day.`;
    const svg = select(chart).append("svg").attr("viewBox", `0 0 ${w} ${height}`).attr("width", w).attr("height", height)
      .attr("tabindex", 0).attr("role", "img").attr("aria-label", label);
    const g = svg.append("g").attr("transform", `translate(${m.left},${m.top})`);
    g.append("g").attr("class", "grid").call(axisLeft(y).ticks(5).tickSize(-iw).tickFormat(() => ""));
    g.append("g").attr("class", "axis").call(axisLeft(y).ticks(5).tickSizeOuter(0));
    g.append("g").attr("class", "axis").attr("transform", `translate(0,${ih})`)
      .call(axisBottom(x).ticks(narrow ? 4 : 8).tickFormat(((d: Date | { valueOf(): number }) => (view === "all" ? utcFormat("%Y") : utcFormat("%b %Y"))(d as Date))).tickSizeOuter(0));
    g.append("text").attr("class", "axis-title").attr("x", -m.left + 4).attr("y", -8).text("CO₂ in the air, parts per million (ppm)");

    if (view === "all") {
      const yRef = y(PRE_INDUSTRIAL_PPM);
      g.append("line").attr("class", "live-ref").attr("x1", 0).attr("x2", iw).attr("y1", yRef).attr("y2", yRef);
      g.append("text").attr("class", "live-ref-label").attr("x", 4).attr("y", yRef - 6).text(`about ${PRE_INDUSTRIAL_PPM} ppm before industry`);
      g.append("path").datum(series).attr("class", "live-month").attr("d", line<typeof series[number]>().x((s) => x(s.t)).y((s) => y(s.v)));
      g.append("path").datum(series).attr("class", "live-trend").attr("d", line<typeof series[number]>().x((s) => x(s.t)).y((s) => y(s.trend ?? s.v)));
    } else {
      g.append("path").datum(series).attr("class", "live-daily").attr("d", line<typeof series[number]>().x((s) => x(s.t)).y((s) => y(s.v)));
    }
    const lastPt = series[series.length - 1];
    g.append("text").attr("class", "label-strong").attr("x", x(lastPt.t)).attr("y", 6).attr("text-anchor", "end")
      .text(`latest ${fmtNum(lastPt.v, 1)} ppm`);

    const dot = g.append("circle").attr("class", "live-dot-mark is-hidden").attr("r", 5);
    attachReader({
      svg: svg.node() as SVGSVGElement, rows: series, time: (s) => s.t, xPos: (d) => x(d), marginLeft: m.left,
      mark: (s) => { if (!s) { dot.classed("is-hidden", true); return; } dot.classed("is-hidden", false).attr("cx", x(s.t)).attr("cy", y(s.v)); },
      show: (s, cx, cy) => showTip(view === "all"
        ? `<strong>${fmtMonth(s.t)}</strong><br>Monthly mean: ${fmtNum(s.v, 2)} ppm<br>Trend, seasons removed: ${fmtNum(s.trend ?? s.v, 2)} ppm`
        : `<strong>${fmtDay(s.t)}</strong><br>${fmtNum(s.v, 2)} ppm`, cx, cy),
    });
  }

  refreshText();
  responsive(chart, draw);
  const off = onLive((d) => { if (!root.isConnected) { off(); return; } data = d; refreshText(); draw(width); });
}

// ------------------------------------------------------- Great Britain's grid

type GridView = "48h" | "7d" | "all";

const WINDOW: Record<GridView, number> = { "48h": 2 * DAY, "7d": 7 * DAY, all: Infinity };

export async function mountGridLive(root: HTMLElement): Promise<void> {
  const first = await loadLive();
  if (!first.grid) throw new Error("the live data has no grid series yet");
  let data = first;
  let view: GridView = "48h";

  const status = h("div");
  const tileBox = h("div");
  const chart = h("div", { class: "chart" });
  const legend = h("ul", { class: "legend", "aria-label": "Chart legend" },
    h("li", {}, h("span", { class: "key live-key-actual" }), "Measured (actual)"),
    h("li", {}, h("span", { class: "key live-key-forecast" }), "Forecast made in advance"));
  const seg = segmented<GridView>("Time range", [{ value: "48h", text: "Last 48 hours" }, { value: "7d", text: "Last 7 days" }, { value: "all", text: "All stored" }], view, (v) => { view = v; draw(width); });
  root.append(status, tileBox, h("div", { class: "controls" }, h("div", { class: "control-group" }, h("span", { class: "control-label" }, "Range"), seg)), legend, chart);

  let width = 0;
  const visible = (): GridPoint[] => {
    const pts = data.grid?.points ?? [];
    const lastActual = latestActual(pts);
    const end = lastActual ? parseSlot(lastActual.t).getTime() : Date.now();
    // the window ends at the newest measured value; forecast beyond it is kept to the right
    const from = end - WINDOW[view];
    return pts.filter((p) => parseSlot(p.t).getTime() >= from);
  };

  function refreshText() {
    const grid = data.grid;
    if (!grid) return;
    status.replaceChildren(statusLine(data, "grid"));
    const now = latestActual(grid.points);
    const items: Tile[] = [];
    if (now) {
      items.push({ label: "Latest measured", value: `${fmtNum(now.actual as number)} g/kWh`, note: `${now.index || "no band"} · ${fmtSlot(parseSlot(now.t))}` });
      const endT = parseSlot(now.t).getTime();
      const last24 = grid.points.filter((p) => p.actual != null && parseSlot(p.t).getTime() > endT - DAY).map((p) => p.actual as number);
      if (last24.length) {
        items.push({ label: "Average over 24 hours", value: `${fmtNum(last24.reduce((a, b) => a + b, 0) / last24.length)} g/kWh`, note: `lowest ${fmtNum(Math.min(...last24))}, highest ${fmtNum(Math.max(...last24))}` });
      }
    }
    items.push({ label: "Stored by this page’s source", value: `${fmtNum(grid.points.length)} half hours`, note: `about ${fmtNum(grid.points.length / 48, 0)} days of history` });
    tileBox.replaceChildren(tiles(items));
  }

  function draw(w: number) {
    width = w;
    const pts = visible();
    if (!pts.length || !w) return;
    const narrow = isNarrow(w);
    const m = { top: 20, right: narrow ? 14 : 24, bottom: 44, left: narrow ? 48 : 58 };
    const height = narrow ? 300 : 380;
    const iw = w - m.left - m.right, ih = height - m.top - m.bottom;
    chart.innerHTML = "";

    const times = pts.map((p) => parseSlot(p.t));
    const x = scaleUtc().domain([times[0], times[times.length - 1]]).range([0, iw]);
    const vals = pts.flatMap((p) => [p.actual, p.forecast]).filter((v): v is number => v != null);
    const y = scaleLinear().domain([0, (max(vals) ?? 100) * 1.08]).nice().range([ih, 0]);
    const actual = pts.filter((p) => p.actual != null);
    const fc = pts.filter((p) => p.forecast != null);

    const svg = select(chart).append("svg").attr("viewBox", `0 0 ${w} ${height}`).attr("width", w).attr("height", height)
      .attr("tabindex", 0).attr("role", "img")
      .attr("aria-label", `Line chart of the carbon intensity of electricity in ${data.grid?.region}, in grams of CO2 per kilowatt hour, from ${fmtSlot(times[0])} to ${fmtSlot(times[times.length - 1])}. Use the arrow keys to read each half hour.`);
    const g = svg.append("g").attr("transform", `translate(${m.left},${m.top})`);
    g.append("g").attr("class", "grid").call(axisLeft(y).ticks(5).tickSize(-iw).tickFormat(() => ""));
    g.append("g").attr("class", "axis").call(axisLeft(y).ticks(5).tickSizeOuter(0));
    g.append("g").attr("class", "axis").attr("transform", `translate(0,${ih})`)
      .call(axisBottom(x).ticks(narrow ? 3 : 7).tickFormat(((d: Date | { valueOf(): number }) => (view === "48h" ? utcFormat("%d %b %H:%M") : utcFormat("%d %b"))(d as Date))).tickSizeOuter(0));
    g.append("text").attr("class", "axis-title").attr("x", -m.left + 4).attr("y", -8).text("g CO₂ per kWh of electricity (times in UTC)");
    const ln = (key: "actual" | "forecast") => line<GridPoint>().defined((p) => p[key] != null).x((p) => x(parseSlot(p.t))).y((p) => y(p[key] as number));
    g.append("path").datum(fc).attr("class", "live-grid-forecast").attr("d", ln("forecast"));
    g.append("path").datum(actual).attr("class", "live-grid-actual").attr("d", ln("actual"));

    const dot = g.append("circle").attr("class", "live-dot-mark is-hidden").attr("r", 5);
    attachReader({
      svg: svg.node() as SVGSVGElement, rows: pts, time: (p) => parseSlot(p.t), xPos: (d) => x(d), marginLeft: m.left,
      mark: (p) => {
        if (!p) { dot.classed("is-hidden", true); return; }
        dot.classed("is-hidden", false).attr("cx", x(parseSlot(p.t))).attr("cy", y((p.actual ?? p.forecast ?? 0)));
      },
      show: (p, cx, cy) => showTip(`<strong>${fmtSlot(parseSlot(p.t))}</strong><br>Measured: ${p.actual != null ? `${fmtNum(p.actual)} g/kWh` : "not yet"}<br>Forecast: ${p.forecast != null ? `${fmtNum(p.forecast)} g/kWh` : "none"}${p.index ? `<br>Band: ${p.index}` : ""}`, cx, cy),
    });
  }

  refreshText();
  responsive(chart, draw);
  const off = onLive((d) => { if (!root.isConnected) { off(); return; } data = d; refreshText(); draw(width); });
}
