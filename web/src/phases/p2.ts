import { axisBottom, axisLeft, extent, interpolateRainbow, interpolateViridis, lab, line, max, rgb, scaleBand, scaleLinear, select, type Selection } from "d3";
import { responsive } from "../lib/chart";
import { h, esc } from "../lib/dom";
import { makeSvg } from "../lib/kit";
import { fmtNum } from "../lib/format";
import { loadJson, type Insights, type Meta, type Panel } from "../lib/data";
import { hash01, perCapita } from "../lib/stats";
import { TRIALS } from "./p2-trials";

export function renderPhase2(el: HTMLElement, _insights: Insights, _meta: Meta): void {
  const intro = h("section", { class: "doc-section" });
  intro.innerHTML = `<p class="lede">Seven sentences, seven verdicts. Each trial gives the sentence, the verdict, the argument, the sources and what it changed in this project. Where a claim can be tested by hand there is a demonstration below the argument.</p>
    <nav aria-label="Trials"><ol class="trial-index">${TRIALS.map((t) => `<li><a href="#p2-${t.id}" data-trial="${t.id}">${esc(t.sentence)}</a><span class="verdict-mini ${t.verdictClass}">${t.verdict}</span></li>`).join("")}</ol></nav>`;
  const body = h("div", { class: "wrap doc" }, intro);
  const demos: Record<string, (slot: HTMLElement, panel: Panel) => void> = {
    gamut: demoGamut, average: demoAverage, rainbow: demoRainbow, same: demoContrast, cvd: demoCvd, alpha: demoAlpha, see: demoSee,
  };
  const slots = new Map<string, HTMLElement>();
  TRIALS.forEach((t, i) => {
    const art = h("article", { class: "trial", id: `p2-${t.id}`, "aria-labelledby": `p2-${t.id}-h` });
    art.innerHTML = `
      <p class="eyebrow">Trial ${i + 1} · ${esc(t.topic)}</p>
      <h2 id="p2-${t.id}-h">“${esc(t.sentence)}”</h2>
      <p><span class="verdict ${t.verdictClass}">Verdict: ${t.verdict}</span></p>
      <ul>${t.argument.map((a) => `<li>${a}</li>`).join("")}</ul>
      <div class="demo"><p class="demo-loading">Loading demonstration…</p></div>
      <p class="small"><strong>Sources.</strong> ${t.sources}</p>
      <p class="in-project"><strong>In this project.</strong> ${esc(t.project)}</p>`;
    body.append(art);
    slots.set(t.id, art.querySelector<HTMLElement>(".demo") as HTMLElement);
  });
  el.append(body);
  // the index links must not change the route (the hash is the router)
  intro.querySelectorAll<HTMLAnchorElement>("a[data-trial]").forEach((a) => a.addEventListener("click", (e) => {
    e.preventDefault();
    document.getElementById(`p2-${a.dataset.trial}`)?.scrollIntoView({ behavior: "smooth" });
  }));
  void loadJson<Panel>("panel").then((panel) => {
    for (const [id, slot] of slots) { slot.innerHTML = ""; demos[id](slot, panel); }
  });
}

/* ------------------------------------------------------------- helpers */

const toLinear = (c: number) => { const s = c / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
const fromLinear = (v: number) => Math.round(255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055));
const clamp255 = (v: number) => Math.max(0, Math.min(255, v));
const hex = (r: number, g: number, b: number) => rgb(clamp255(r), clamp255(g), clamp255(b)).formatHex();
const dE = (a: string, b: string) => { const x = lab(a), y = lab(b); return Math.hypot(x.l - y.l, x.a - y.a, x.b - y.b); };

function demoBox(slot: HTMLElement, title: string, hint: string): HTMLElement {
  const box = h("div", { class: "demo-box" }, h("h3", { class: "demo-title" }, title), h("p", { class: "small" }, hint));
  slot.append(box);
  return box;
}

/** Apply per-element colours from data attributes (keeps the markup free of style attributes). */
function paint(root: HTMLElement, selector: string, prop: "background" | "color" = "background"): void {
  root.querySelectorAll<HTMLElement>(selector).forEach((s) => { s.style[prop] = s.dataset.c ?? ""; });
}

/* --------------------------------------------------- 1. gamut (CIE xy) */

const LOCUS: [number, number, number][] = [
  [400, 0.1733, 0.0048], [420, 0.1714, 0.0051], [440, 0.1644, 0.0109], [460, 0.1440, 0.0297], [470, 0.1241, 0.0578], [480, 0.0913, 0.1327],
  [490, 0.0454, 0.2950], [500, 0.0082, 0.5384], [510, 0.0139, 0.7502], [520, 0.0743, 0.8338], [530, 0.1547, 0.8059], [540, 0.2296, 0.7543],
  [550, 0.3016, 0.6923], [560, 0.3731, 0.6245], [570, 0.4441, 0.5547], [580, 0.5125, 0.4866], [590, 0.5752, 0.4242], [600, 0.6270, 0.3725],
  [610, 0.6658, 0.3340], [620, 0.6915, 0.3083], [640, 0.7190, 0.2809], [660, 0.7300, 0.2700], [700, 0.7347, 0.2653],
];
const SRGB: [number, number][] = [[0.64, 0.33], [0.30, 0.60], [0.15, 0.06]];
const P3: [number, number][] = [[0.68, 0.32], [0.265, 0.69], [0.15, 0.06]];
const polyArea = (p: [number, number][]) => Math.abs(p.reduce((s, [x, y], i) => { const [x2, y2] = p[(i + 1) % p.length]; return s + (x * y2 - x2 * y); }, 0)) / 2;
function inTriangle(pt: [number, number], t: [number, number][]): boolean {
  const s = (a: [number, number], b: [number, number], c: [number, number]) => (a[0] - c[0]) * (b[1] - c[1]) - (b[0] - c[0]) * (a[1] - c[1]);
  const d1 = s(pt, t[0], t[1]), d2 = s(pt, t[1], t[2]), d3 = s(pt, t[2], t[0]);
  return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0));
}
function locusAt(nm: number): [number, number] {
  for (let i = 0; i < LOCUS.length - 1; i++) {
    const [a, b] = [LOCUS[i], LOCUS[i + 1]];
    if (nm >= a[0] && nm <= b[0]) { const t = (nm - a[0]) / (b[0] - a[0]); return [a[1] + t * (b[1] - a[1]), a[2] + t * (b[2] - a[2])]; }
  }
  return [LOCUS[0][1], LOCUS[0][2]];
}

function demoGamut(slot: HTMLElement): void {
  const box = demoBox(slot, "Demo: the horseshoe and the triangle", "The curved outline holds every colour a human can see (CIE 1931 xy chromaticity). The triangles are what screens with those primaries can show. Drag the slider along the spectrum.");
  const slider = h("input", { type: "range", min: 420, max: 680, step: 2, value: 510, "aria-label": "Wavelength in nanometres" }) as HTMLInputElement;
  const readout = h("p", { class: "status-line", "aria-live": "polite" });
  const chart = h("div", { class: "chart narrow-chart" });
  box.append(h("div", { class: "controls" }, h("div", { class: "control-group" }, h("span", { class: "control-label" }, "Wavelength"), slider)), chart, readout);
  const horseshoe: [number, number][] = LOCUS.map(([, x, y]) => [x, y] as [number, number]);
  const aSrgb = polyArea(SRGB) / polyArea(horseshoe), aP3 = polyArea(P3) / polyArea(horseshoe);
  responsive(chart, (width) => {
    const size = Math.min(width, 460), m = 34;
    const x = scaleLinear().domain([0, 0.8]).range([m, size - 10]), y = scaleLinear().domain([0, 0.9]).range([size - m, 10]);
    const svg = makeSvg(chart, width, size, "CIE xy chromaticity diagram with the sRGB and Display P3 triangles and a movable spectral colour.");
    svg.append("g").attr("class", "axis").attr("transform", `translate(0,${size - m})`).call(axisBottom(x).ticks(5).tickSizeOuter(0));
    svg.append("g").attr("class", "axis").attr("transform", `translate(${m},0)`).call(axisLeft(y).ticks(5).tickSizeOuter(0));
    svg.append("text").attr("class", "axis-title").attr("x", size - 10).attr("y", size - 4).attr("text-anchor", "end").text("x");
    svg.append("text").attr("class", "axis-title").attr("x", 4).attr("y", 14).text("y");
    const ln = line<[number, number]>().x((d) => x(d[0])).y((d) => y(d[1]));
    svg.append("path").attr("class", "locus").attr("d", `${ln(horseshoe)}Z`);
    svg.append("path").attr("class", "tri p3").attr("d", `${ln(P3)}Z`);
    svg.append("path").attr("class", "tri srgb").attr("d", `${ln(SRGB)}Z`);
    svg.append("text").attr("class", "tri-label").attr("x", x(0.36)).attr("y", y(0.2)).text("sRGB");
    svg.append("text").attr("class", "tri-label p3").attr("x", x(0.60)).attr("y", y(0.8)).text("Display P3");
    const dot = svg.append("circle").attr("class", "wl-dot").attr("r", 7);
    const update = () => {
      const nm = Number(slider.value), p = locusAt(nm);
      dot.attr("cx", x(p[0])).attr("cy", y(p[1]));
      const ok = inTriangle(p, SRGB), okP3 = inTriangle(p, P3);
      dot.classed("out", !ok);
      readout.innerHTML = `<strong>${nm} nm</strong> (x = ${fmtNum(p[0], 3)}, y = ${fmtNum(p[1], 3)}): ${ok ? "inside the sRGB triangle, so a standard screen can show it." : `<strong>outside sRGB</strong>${okP3 ? ", though inside Display P3" : " and outside Display P3"}, so a screen can only show a duller stand-in.`} By area in this diagram sRGB covers about <strong>${fmtNum(aSrgb * 100, 0)}%</strong> and Display P3 about <strong>${fmtNum(aP3 * 100, 0)}%</strong> of the visible colours (area in xy is not an even measure of perception).`;
    };
    slider.oninput = update;
    update();
  });
}

/* ------------------------------------------------- 2. average of colours */

function demoAverage(slot: HTMLElement): void {
  const box = demoBox(slot, "Demo: three ways to find the colour halfway", "Pick two colours. Each row mixes them 50/50 in a different space and shows the distance ΔE (in Lab) from each end to the result. A true perceptual midpoint has equal distances.");
  const ca = h("input", { type: "color", value: "#0000ff", "aria-label": "First colour" }) as HTMLInputElement;
  const cb = h("input", { type: "color", value: "#ffff00", "aria-label": "Second colour" }) as HTMLInputElement;
  const out = h("div", { class: "mix-grid" });
  box.append(h("div", { class: "controls" }, h("div", { class: "control-group" }, h("span", { class: "control-label" }, "Colour A"), ca), h("div", { class: "control-group" }, h("span", { class: "control-label" }, "Colour B"), cb)), out);
  const draw = () => {
    const A = rgb(ca.value), B = rgb(cb.value);
    const srgb = hex((A.r + B.r) / 2, (A.g + B.g) / 2, (A.b + B.b) / 2);
    const lin = hex(fromLinear((toLinear(A.r) + toLinear(B.r)) / 2), fromLinear((toLinear(A.g) + toLinear(B.g)) / 2), fromLinear((toLinear(A.b) + toLinear(B.b)) / 2));
    const la = lab(ca.value), lb = lab(cb.value);
    const labMid = lab((la.l + lb.l) / 2, (la.a + lb.a) / 2, (la.b + lb.b) / 2).formatHex();
    const rows: [string, string, string][] = [
      ["Average of the sRGB numbers", srgb, "what the sentence proposes"],
      ["Average of the light (linear RGB)", lin, "physically correct mixing of light"],
      ["Average in CIELAB", labMid, "perceptually even"],
    ];
    out.innerHTML = rows.map(([name, c, note]) => `
      <div class="mix-row"><span class="mix-name">${name}<br><span class="small">${note}</span></span>
        <span class="mix-strip"><span class="mix-sw" data-c="${ca.value}"></span><span class="mix-sw big" data-c="${c}"></span><span class="mix-sw" data-c="${cb.value}"></span></span>
        <span class="mix-de num">ΔE A→mid ${fmtNum(dE(ca.value, c), 0)} · mid→B ${fmtNum(dE(c, cb.value), 0)}</span></div>`).join("");
    paint(out, ".mix-sw");
  };
  ca.addEventListener("input", draw);
  cb.addEventListener("input", draw);
  draw();
}

/* -------------------------------------------------- 3. rainbow v sequential */

function demoRainbow(slot: HTMLElement, panel: Panel): void {
  const box = demoBox(slot, "Demo: the same data, two palettes", "CO₂ per person by UN sub-region and year (the data of the phase 6 heatmap). Switch to greyscale to see what a printer, or a colour-blind reader, gets.");
  const gray = h("input", { type: "checkbox", id: "p2-gray" }) as HTMLInputElement;
  const label = h("label", { for: "p2-gray", class: "check" }, gray, " Show in greyscale");
  const pair = h("div", { class: "pair" });
  const A = h("figure", { class: "figure compact" }, h("h3", { class: "figure-title" }, "Rainbow"));
  const B = h("figure", { class: "figure compact" }, h("h3", { class: "figure-title" }, "Sequential (Viridis)"));
  const ca = h("div", { class: "chart" }), cb = h("div", { class: "chart" });
  A.append(ca);
  B.append(cb);
  pair.append(A, B);
  box.append(h("div", { class: "controls" }, label), pair);
  gray.addEventListener("change", () => pair.classList.toggle("grayscale", gray.checked));
  const years = panel.years.filter((_, i) => i % 2 === 0);
  const subs = [...new Set(Object.values(panel.countries).map((c) => c.sr))];
  const perYear = years.map((y) => perCapita(panel, "sr", "co2", y));
  const grid = subs.map((sr) => perYear.map((m) => m.get(sr)?.value ?? null));
  const hi = max(grid.flat().filter((v): v is number => v != null)) ?? 1;
  let uid = 0;
  const draw = (chart: HTMLElement, width: number, interp: (t: number) => string) => {
    const cw = width / years.length, chh = 14, hgt = subs.length * chh + 34;
    const svg = makeSvg(chart, width, hgt, "Heatmap of CO2 per person by sub-region and year");
    grid.forEach((row, i) => row.forEach((v, j) => {
      if (v != null) svg.append("rect").attr("class", "cell").attr("x", j * cw).attr("y", i * chh).attr("width", cw + 0.5).attr("height", chh + 0.5).attr("fill", interp(Math.sqrt(v / hi)));
    }));
    const id = `p2-ramp-${uid++}`;
    const gr = svg.append("defs").append("linearGradient").attr("id", id);
    for (let k = 0; k <= 10; k++) gr.append("stop").attr("offset", `${k * 10}%`).attr("stop-color", interp(k / 10));
    svg.append("rect").attr("class", "legend-ramp").attr("x", 0).attr("y", subs.length * chh + 10).attr("width", width).attr("height", 12).attr("fill", `url(#${id})`);
  };
  responsive(ca, (w) => draw(ca, w, interpolateRainbow));
  responsive(cb, (w) => draw(cb, w, interpolateViridis));
  box.append(h("p", { class: "status-line" }, "Look for: a bright band in the rainbow that the Viridis version does not have (a feature of the palette, not of the data), and which version still orders low to high once it is grey. The bar underneath each chart is its colour scale from low to high."));
}

/* ----------------------------------------------- 4. same value, new context */

function demoContrast(slot: HTMLElement): void {
  const box = demoBox(slot, "Demo: one grey, two backgrounds", "The two small squares have exactly the same colour. Change the grey and see whether they ever look the same.");
  const slider = h("input", { type: "range", min: 40, max: 215, value: 128, "aria-label": "Grey value" }) as HTMLInputElement;
  const val = h("span", { class: "num" }, "128");
  const chart = h("div", { class: "chart" });
  box.append(h("div", { class: "controls" }, h("div", { class: "control-group" }, h("span", { class: "control-label" }, "Grey value"), slider, val)), chart);
  let lastW = 400;
  const draw = (width: number) => {
    lastW = width;
    const hgt = 150, hw = width / 2;
    const svg = makeSvg(chart, width, hgt, "Two identical grey squares, one on a dark background and one on a light background.");
    svg.append("rect").attr("class", "bg-dark").attr("width", hw).attr("height", hgt);
    svg.append("rect").attr("class", "bg-light").attr("x", hw).attr("width", hw).attr("height", hgt);
    const grey = `rgb(${slider.value},${slider.value},${slider.value})`;
    [hw / 2, hw + hw / 2].forEach((cx) => svg.append("rect").attr("class", "grey-sq").attr("x", cx - 30).attr("y", hgt / 2 - 30).attr("width", 60).attr("height", 60).attr("fill", grey));
  };
  responsive(chart, draw);
  slider.addEventListener("input", () => { val.textContent = slider.value; draw(lastW); });
}

/* ------------------------------------------- 5. colour vision and categories */

const CVD: Record<string, number[][] | null> = {
  normal: null,
  protanopia: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  deuteranopia: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
  tritanopia: [[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.3039]],
};
function simulate(color: string, kind: string): string {
  const m = CVD[kind];
  if (!m) return color;
  const c = rgb(color), v = [toLinear(c.r), toLinear(c.g), toLinear(c.b)];
  const o = m.map((row) => Math.max(0, Math.min(1, row[0] * v[0] + row[1] * v[1] + row[2] * v[2])));
  return hex(fromLinear(o[0]), fromLinear(o[1]), fromLinear(o[2]));
}

function demoCvd(slot: HTMLElement): void {
  const box = demoBox(slot, "Demo: the same palettes through other eyes", "Choose a vision type. A palette is good if you can still tell every swatch apart. Then raise the number of categories: how far can you go?");
  const kinds = Object.keys(CVD);
  const sel = h("select", { "aria-label": "Colour vision type" }, ...kinds.map((k) => h("option", { value: k }, k[0].toUpperCase() + k.slice(1)))) as HTMLSelectElement;
  const n = h("input", { type: "range", min: 3, max: 8, value: 6, "aria-label": "Number of categories" }) as HTMLInputElement;
  const nv = h("span", { class: "num" }, "6");
  const out = h("div", { class: "cvd-grid" });
  box.append(h("div", { class: "controls" }, h("div", { class: "control-group" }, h("span", { class: "control-label" }, "Vision"), sel), h("div", { class: "control-group" }, h("span", { class: "control-label" }, "Categories"), n, nv)), out);
  const naive = ["#d62728", "#2ca02c", "#ff7f0e", "#1f77b4", "#8c564b", "#9467bd", "#bcbd22", "#17becf"];
  const okabe = ["#e69f00", "#56b4e9", "#009e73", "#0072b2", "#d55e00", "#cc79a7", "#f0e442", "#000000"];
  const draw = () => {
    const k = Number(n.value);
    nv.textContent = String(k);
    const row = (name: string, pal: string[]) => `<div class="cvd-row"><span class="cvd-name">${name}</span><span class="cvd-strip">${pal.slice(0, k).map((c, i) => `<span class="cvd-sw" data-c="${simulate(c, sel.value)}"><span class="cvd-n">${i + 1}</span></span>`).join("")}</span></div>`;
    out.innerHTML = row("Common default (red, green, orange…)", naive) + row("Okabe–Ito (colour-blind safe)", okabe);
    paint(out, ".cvd-sw");
  };
  sel.addEventListener("change", draw);
  n.addEventListener("input", draw);
  draw();
  box.append(h("p", { class: "status-line" }, "The numbers on the swatches are a second, redundant code: when colour fails they still tell the categories apart. Simulation matrices from Machado et al. (2009), full severity."));
}

/* --------------------------------------------------------- 6. transparency */

function demoAlpha(slot: HTMLElement): void {
  const box = demoBox(slot, "Demo: overplotting, transparency and the message", "Two groups of 1,500 points overlap. Change the opacity and the size, and turn the group colours on or off.");
  const alpha = h("input", { type: "range", min: 3, max: 100, value: 100, "aria-label": "Opacity in percent" }) as HTMLInputElement;
  const size = h("input", { type: "range", min: 1, max: 8, step: 0.5, value: 4, "aria-label": "Dot radius" }) as HTMLInputElement;
  const groups = h("input", { type: "checkbox", id: "p2-grp", checked: true }) as HTMLInputElement;
  const av = h("span", { class: "num" }, "100%");
  const chart = h("div", { class: "chart" });
  const status = h("p", { class: "status-line", "aria-live": "polite" });
  box.append(h("div", { class: "controls" },
    h("div", { class: "control-group" }, h("span", { class: "control-label" }, "Opacity"), alpha, av),
    h("div", { class: "control-group" }, h("span", { class: "control-label" }, "Radius"), size),
    h("label", { for: "p2-grp", class: "check" }, groups, " Colour by group")), chart, status);
  const gauss = (k: string) => (hash01(`${k}a`) + hash01(`${k}b`) + hash01(`${k}c`) + hash01(`${k}d`) - 2) * 1.6;
  const pts = Array.from({ length: 3000 }, (_, k) => {
    const g = k % 2;
    return { x: gauss(`x${k}`) + (g ? 0.55 : -0.55), y: gauss(`y${k}`) + (g ? 0.2 : -0.2), g };
  });
  let lastW = 400;
  const draw = (width: number) => {
    lastW = width;
    const hgt = Math.min(360, width * 0.75), m = 8;
    const x = scaleLinear().domain(extent(pts, (d) => d.x) as [number, number]).range([m, width - m]);
    const y = scaleLinear().domain(extent(pts, (d) => d.y) as [number, number]).range([hgt - m, m]);
    const svg = makeSvg(chart, width, hgt, "Scatter plot of two overlapping groups of points.");
    svg.selectAll("circle").data(pts).join("circle").attr("class", (d) => (groups.checked ? `ov-dot g${d.g}` : "ov-dot g2")).attr("cx", (d) => x(d.x)).attr("cy", (d) => y(d.y)).attr("r", Number(size.value)).attr("fill-opacity", Number(alpha.value) / 100);
    const a = Number(alpha.value);
    select(status).html(`At <strong>${a}%</strong> opacity ${a > 60 ? "the points on top of each pile hide everything under them, so density is not visible." : a > 15 ? "density becomes visible, but where the groups overlap the two colours blend into a third that belongs to neither group." : "density is clear, but isolated points and outliers are nearly gone and every colour is washed out."}`);
    av.textContent = `${a}%`;
  };
  responsive(chart, draw);
  [alpha, size, groups].forEach((c) => c.addEventListener("input", () => draw(lastW)));
}

/* --------------------------------------------------- 7. seeing is not believing */

function demoSee(slot: HTMLElement): void {
  searchDemo(demoBox(slot, "Demo A: how fast can you find the odd one out?", "Find the single red circle. In “feature” mode the others are all blue circles; in “conjunction” mode they are red squares and blue circles. Your time is measured."));
  flickerDemo(demoBox(slot, "Demo B: change blindness", "Two versions of the same chart alternate. One bar is different. Start the flicker and try to find it, with and without the blank flash between versions."));
}

function searchDemo(box: HTMLElement): void {
  const results: Record<string, number[]> = { feature: [], conjunction: [] };
  const btnF = h("button", { type: "button", class: "btn primary" }, "New round: feature");
  const btnC = h("button", { type: "button", class: "btn primary" }, "New round: conjunction");
  const chart = h("div", { class: "chart" });
  const status = h("p", { class: "status-line", "aria-live": "polite" }, "Press a button to start, then click the red circle as quickly as you can.");
  box.append(h("div", { class: "controls" }, btnF, btnC), chart, status);
  const round = (mode: "feature" | "conjunction") => {
    const width = chart.getBoundingClientRect().width || 400, cols = 14, rows = 7, cell = width / cols, hgt = cell * rows;
    const svg = makeSvg(chart, width, hgt, "A grid of shapes with one red circle to find.");
    const target = Math.floor(Math.random() * cols * rows);
    const t0 = performance.now();
    for (let k = 0; k < cols * rows; k++) {
      const cx = (k % cols) * cell + cell / 2, cy = Math.floor(k / cols) * cell + cell / 2;
      const isT = k === target;
      const square = mode === "conjunction" && !isT && Math.random() < 0.5;
      const node = (square ? svg.append("rect") : svg.append("circle")) as unknown as Selection<SVGElement, unknown, null, undefined>;
      if (square) node.attr("x", cx - cell * 0.28).attr("y", cy - cell * 0.28).attr("width", cell * 0.56).attr("height", cell * 0.56);
      else node.attr("cx", cx).attr("cy", cy).attr("r", cell * 0.3);
      node.attr("class", `shape ${isT || square ? "red" : "blue"}`);
      node.on("pointerdown", () => {
        if (!isT) { status.textContent = "Not that one. Keep looking."; return; }
        const dt = performance.now() - t0;
        results[mode].push(dt);
        const avg = results[mode].reduce((a, b) => a + b, 0) / results[mode].length;
        status.innerHTML = `<strong>${fmtNum(dt, 0)} ms.</strong> Average for ${mode}: ${fmtNum(avg, 0)} ms over ${results[mode].length} round${results[mode].length > 1 ? "s" : ""}. Feature search stays quick however many shapes there are; conjunction search is slower because you inspect the shapes one by one.`;
        svg.selectAll("*").remove();
      });
    }
    status.textContent = "Find the red circle…";
  };
  btnF.addEventListener("click", () => round("feature"));
  btnC.addEventListener("click", () => round("conjunction"));
}

function flickerDemo(box: HTMLElement): void {
  const run = h("button", { type: "button", class: "btn primary" }, "Start flicker");
  const blankChk = h("input", { type: "checkbox", id: "p2-blank", checked: true }) as HTMLInputElement;
  const reveal = h("button", { type: "button", class: "btn" }, "Show the difference");
  const chart = h("div", { class: "chart" });
  box.append(h("div", { class: "controls" }, run, h("label", { for: "p2-blank", class: "check" }, blankChk, " Blank flash between versions"), reveal), chart);
  const base = [62, 48, 71, 55, 80, 43, 66, 58, 74, 51];
  const changed = 6;
  let which = 0, blank = false, timer = 0, show = false, lastW = 400, tick = 0;
  const draw = (width: number) => {
    lastW = width;
    const hgt = 200;
    const x = scaleBand<number>().domain(base.map((_, i) => i)).range([0, width]).padding(0.25), y = scaleLinear().domain([0, 100]).range([hgt, 0]);
    const svg = makeSvg(chart, width, hgt, "A bar chart that alternates between two versions that differ in one bar.");
    if (blank) { svg.append("rect").attr("class", "flash").attr("width", width).attr("height", hgt); return; }
    base.forEach((v, i) => {
      const val = i === changed && which === 1 ? v + 22 : v;
      svg.append("rect").attr("class", `fbar${show && i === changed ? " diff" : ""}`).attr("x", x(i) ?? 0).attr("width", x.bandwidth()).attr("y", y(val)).attr("height", hgt - y(val));
    });
  };
  const step = () => {
    if (!chart.isConnected || chart.offsetParent === null) return; // page not visible: skip
    if (blankChk.checked) { tick = (tick + 1) % 4; blank = tick % 2 === 1; which = tick >= 2 ? 1 : 0; } else { which = which === 0 ? 1 : 0; blank = false; }
    draw(lastW);
  };
  run.addEventListener("click", () => {
    if (timer) { window.clearInterval(timer); timer = 0; run.textContent = "Start flicker"; blank = false; which = 0; draw(lastW); } else { timer = window.setInterval(step, 450); run.textContent = "Stop flicker"; }
  });
  reveal.addEventListener("click", () => { show = !show; draw(lastW); });
  responsive(chart, draw);
}
