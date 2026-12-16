import { select, type Selection } from "d3";

export type Svg = Selection<SVGSVGElement, unknown, null, undefined>;

/** Empties `container` and returns a fresh, labelled, scalable SVG inside it. */
export function makeSvg(container: HTMLElement, width: number, height: number, label: string): Svg {
  container.innerHTML = "";
  return select(container).append("svg")
    .attr("viewBox", `0 0 ${width} ${height}`)
    .attr("width", width).attr("height", height)
    .attr("role", "img").attr("aria-label", label) as unknown as Svg;
}

/** Region colour classes live in charts.css (.r-Asia, .r-Africa ...). */
export const regionClass = (region: string) => `r-${region}`;

/** A legend list of region swatches. */
export function regionLegend(regions: readonly string[], extra: Record<string, string> = {}): string {
  const items = regions.map((r) => `<li><span class="key dot ${regionClass(r)}-bg"></span>${r}${extra[r] ? ` <span class="num">${extra[r]}</span>` : ""}</li>`);
  return `<ul class="legend">${items.join("")}</ul>`;
}

import { h } from "./dom";

/** A labelled <select> of years; returns the wrapper and a getter. */
export function yearSelect(years: number[], initial: number, onChange: (year: number) => void, label = "Year"): { el: HTMLElement; get: () => number } {
  const sel = h("select", { "aria-label": label },
    ...[...years].reverse().map((y) => h("option", { value: y, ...(y === initial ? { selected: true } : {}) }, String(y)))) as HTMLSelectElement;
  sel.addEventListener("change", () => onChange(Number(sel.value)));
  return { el: h("div", { class: "control-group" }, h("span", { class: "control-label" }, label), sel), get: () => Number(sel.value) };
}

/** Wrap one control with a visible label. */
export const labelled = (label: string, control: HTMLElement) =>
  h("div", { class: "control-group" }, h("span", { class: "control-label" }, label), control);
