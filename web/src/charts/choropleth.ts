import { drag, geoEqualEarth, geoGraticule10, geoMercator, geoNaturalEarth1, geoOrthographic, geoPath, scaleThreshold, schemeOranges, type GeoProjection } from "d3";
import { feature } from "topojson-client";
import type { GeometryCollection, Topology } from "topojson-specification";
import type { Feature, FeatureCollection, Geometry } from "geojson";
import { responsive, isNarrow } from "../lib/chart";
import { h, segmented } from "../lib/dom";
import { makeSvg, yearSelect, labelled } from "../lib/kit";
import { fmtNum, fmtPop } from "../lib/format";
import { hideTip, showTip } from "../lib/tooltip";
import { yearIndex } from "../lib/stats";
import type { Meta, Panel } from "../lib/data";

type Metric = "pc" | "cons" | "net";
type Proj = "equalEarth" | "naturalEarth" | "mercator" | "globe";

interface Country { iso: string; name: string; pc: number | null; cons: number | null; net: number | null; pop: number | null; }

const METRICS: Record<Metric, { label: string; unit: string; breaks: number[]; colors: string[]; diverging: boolean }> = {
  pc: { label: "CO₂ per person (emitted inside the country)", unit: "t CO₂ per person", breaks: [1, 2, 4, 8, 12, 16], colors: [...schemeOranges[7]], diverging: false },
  cons: { label: "CO₂ per person (caused by consumption)", unit: "t CO₂ per person", breaks: [1, 2, 4, 8, 12, 16], colors: [...schemeOranges[7]], diverging: false },
  net: { label: "Imported minus exported emissions per person", unit: "t CO₂ per person", breaks: [-4, -1, -0.25, 0.25, 1, 4], colors: ["#0b6b62", "#4fa399", "#b4d8d2", "#efe9db", "#f6c9ad", "#e8743b", "#b23c0b"], diverging: true },
};

const PROJECTIONS: Record<Proj, { label: string; make: () => GeoProjection; note: string }> = {
  equalEarth: { label: "Equal Earth", make: () => geoEqualEarth(), note: "Equal Earth keeps areas true to size, which matters for a map where colour covers area. Shapes are slightly bent towards the poles." },
  naturalEarth: { label: "Natural Earth", make: () => geoNaturalEarth1(), note: "Natural Earth is a compromise projection: nothing is exact, nothing is badly wrong. Areas near the poles are somewhat enlarged." },
  mercator: { label: "Mercator", make: () => geoMercator(), note: "Mercator preserves angles, not area: Russia, Canada and Greenland look far bigger than they are and Africa far smaller. Compare Africa with Greenland here and in Equal Earth." },
  globe: { label: "Globe (drag to turn)", make: () => geoOrthographic().rotate([-10, -20]), note: "The orthographic globe shows one hemisphere at a time and looks true, but half the countries are always hidden. Drag to rotate." },
};

/** Choropleth world map with a switchable projection. Geometry: Natural Earth 1:110m via the world-atlas package. */
export async function mountChoropleth(root: HTMLElement, panel: Panel, meta: Meta): Promise<void> {
  const topo = (await import("world-atlas/countries-110m.json")).default as unknown as Topology<{ countries: GeometryCollection }>;
  const fc = feature(topo, topo.objects.countries) as unknown as FeatureCollection<Geometry, { name: string }>;
  const features = fc.features.filter((f) => String(f.id) !== "010"); // Antarctica: no data, wastes space
  const byId = new Map<number, string>();
  for (const [iso, c] of Object.entries(panel.countries)) if (c.id != null) byId.set(c.id, iso);

  let metric: Metric = "pc";
  let year = meta.gdp_last_year;
  let proj: Proj = "equalEarth";
  let rotation: [number, number] = [-10, -20];
  let lastWidth = 0;

  const yearCtl = yearSelect(panel.years, year, (y) => { year = y; draw(lastWidth); });
  const metricCtl = segmented<Metric>("Colour shows", [{ value: "pc", text: "Emitted" }, { value: "cons", text: "Consumed" }, { value: "net", text: "Imported − exported" }], metric, (v) => { metric = v; draw(lastWidth); });
  const projCtl = h("select", { "aria-label": "Map projection" }, ...(Object.keys(PROJECTIONS) as Proj[]).map((k) => h("option", { value: k }, PROJECTIONS[k].label))) as HTMLSelectElement;
  projCtl.addEventListener("change", () => { proj = projCtl.value as Proj; draw(lastWidth); });
  const chart = h("div", { class: "chart map" });
  const note = h("p", { class: "status-line" });
  const status = h("p", { class: "status-line", "aria-live": "polite" });
  root.append(h("div", { class: "controls" }, labelled("Colour shows", metricCtl), yearCtl.el, labelled("Projection", projCtl)), chart, note, status);

  const values = (): Map<number, Country> => {
    const i = yearIndex(panel, year);
    const out = new Map<number, Country>();
    for (const [iso, c] of Object.entries(panel.countries)) {
      if (c.id == null) continue;
      const d = panel.data[iso];
      const pc = d.co2pc[i], cons = d.conspc[i];
      out.set(c.id, { iso, name: c.n, pc, cons, net: pc != null && cons != null ? cons - pc : null, pop: d.pop[i] });
    }
    return out;
  };

  function draw(width: number) {
    lastWidth = width;
    if (!width) return;
    const cfg = METRICS[metric];
    const data = values();
    const val = (id: number): number | null => { const c = data.get(id); return c ? (metric === "pc" ? c.pc : metric === "cons" ? c.cons : c.net) : null; };
    const color = scaleThreshold<number, string>().domain(cfg.breaks).range(cfg.colors);

    const sphere = { type: "Sphere" } as const;
    const projection = PROJECTIONS[proj].make();
    if (proj === "globe") projection.rotate(rotation);
    projection.fitWidth(proj === "globe" ? Math.min(width, 560) : width, sphere);
    const path = geoPath(projection);
    const [[, y0], [, y1]] = path.bounds(sphere);
    const mapH = Math.ceil(y1 - y0) + 2;
    const legendH = 58;
    const globeW = Math.min(width, 560);
    projection.translate([proj === "globe" ? width / 2 : projection.translate()[0], projection.translate()[1] - y0 + 1]);

    const svg = makeSvg(chart, width, mapH + legendH, `Map of the world coloured by ${cfg.label} in ${year}, in ${PROJECTIONS[proj].label} projection. Countries without data are hatched.`);
    const defs = svg.append("defs");
    const pat = defs.append("pattern").attr("id", "nodata-hatch").attr("width", 6).attr("height", 6).attr("patternUnits", "userSpaceOnUse").attr("patternTransform", "rotate(45)");
    pat.append("rect").attr("class", "hatch-bg").attr("width", 6).attr("height", 6);
    pat.append("line").attr("class", "hatch-line").attr("x1", 0).attr("y1", 0).attr("x2", 0).attr("y2", 6);

    const g = svg.append("g").attr("class", "map-g");
    g.append("path").attr("class", "sphere").attr("d", path(sphere));
    g.append("path").attr("class", "graticule").attr("d", path(geoGraticule10()));
    const paths = g.selectAll<SVGPathElement, Feature<Geometry, { name: string }>>("path.country").data(features).join("path")
      .attr("class", (f) => (val(Number(f.id)) == null ? "country nodata" : "country"))
      .attr("fill", (f) => { const v = val(Number(f.id)); return v == null ? null : color(v); })
      .attr("d", (f) => path(f))
      .on("pointerenter pointerdown pointermove", (e: PointerEvent, f) => {
        const c = data.get(Number(f.id));
        const v = val(Number(f.id));
        const name = c?.name ?? f.properties.name;
        const shown = v == null ? "no data" : `${metric === "net" && v > 0 ? "+" : metric === "net" && v < 0 ? "−" : ""}${fmtNum(Math.abs(v), 1)} t`;
        showTip(`<div class="tt-title">${name}, ${year}</div><table><tr><td>${cfg.label.split(" (")[0]}</td><td>${shown}</td></tr>${c?.pop ? `<tr><td>Population</td><td>${fmtPop(c.pop)}</td></tr>` : ""}</table>`, e.clientX, e.clientY);
      })
      .on("pointerleave", (e: PointerEvent) => { if (e.pointerType === "mouse") hideTip(); });
    g.append("path").attr("class", "sphere-edge").attr("d", path(sphere));

    if (proj === "globe") {
      svg.classed("globe", true);
      svg.call(drag<SVGSVGElement, unknown>().on("drag", (e) => {
        rotation = [rotation[0] + e.dx * 0.4, Math.max(-70, Math.min(70, rotation[1] - e.dy * 0.4))];
        projection.rotate(rotation);
        g.select("path.sphere").attr("d", path(sphere));
        g.select("path.graticule").attr("d", path(geoGraticule10()));
        paths.attr("d", (f) => path(f));
      }));
    }

    // legend: one swatch per class
    const narrow = isNarrow(width);
    const cw = Math.min(narrow ? 42 : 64, (width - 20) / cfg.colors.length);
    const lx = proj === "globe" ? (globeW - cw * cfg.colors.length) / 2 + (width - globeW) / 2 : 8;
    const lg = svg.append("g").attr("class", "map-legend").attr("transform", `translate(${lx},${mapH + 14})`);
    cfg.colors.forEach((c, k) => {
      lg.append("rect").attr("class", "legend-class").attr("x", k * cw).attr("width", cw).attr("height", 10).attr("fill", c);
      if (k > 0) lg.append("text").attr("class", "legend-label num").attr("x", k * cw).attr("y", 26).attr("text-anchor", "middle").text(cfg.breaks[k - 1] > 0 && cfg.diverging ? `+${cfg.breaks[k - 1]}` : String(cfg.breaks[k - 1]).replace("-", "−"));
    });
    lg.append("rect").attr("class", "legend-class nodata").attr("x", cfg.colors.length * cw + 14).attr("width", cw * 0.8).attr("height", 10);
    lg.append("text").attr("class", "legend-label").attr("x", cfg.colors.length * cw + 14 + cw * 0.4).attr("y", 26).attr("text-anchor", "middle").text("no data");
    lg.append("text").attr("class", "axis-title").attr("x", 0).attr("y", 44).text(`${cfg.unit}${cfg.diverging ? ": teal = exports emissions, orange = imports emissions" : ""}`);

    // status
    const ranked = [...data].map(([id, c]) => ({ c, v: val(id) })).filter((r): r is { c: Country; v: number } => r.v != null && (r.c.pop ?? 0) >= 1_000_000).sort((a, b) => b.v - a.v);
    const withData = features.filter((f) => val(Number(f.id)) != null).length;
    note.textContent = PROJECTIONS[proj].note;
    status.innerHTML = `<strong>${year}:</strong> ${withData} of ${features.length} mapped countries have data (hatched = none). Highest ${metric === "net" ? "net importers" : "values"} among countries over 1 million people: ${ranked.slice(0, 3).map((r) => `${r.c.name} (${fmtNum(r.v, 1)} t)`).join(", ")}.`;
  }
  responsive(chart, draw);
}
