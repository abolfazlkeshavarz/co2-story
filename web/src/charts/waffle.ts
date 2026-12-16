import { responsive, isNarrow } from "../lib/chart";
import { h } from "../lib/dom";
import { makeSvg, regionLegend, yearSelect } from "../lib/kit";
import { hideTip, showTip } from "../lib/tooltip";
import { REGION_ORDER, largestRemainder, sumBy } from "../lib/stats";
import type { Meta, Panel } from "../lib/data";

/** Two 10x10 waffles: one square = 1% of the world's people (left) or of its CO2 (right). */
export function mountWaffle(root: HTMLElement, panel: Panel, meta: Meta): void {
  let year = meta.last_year;
  let lastWidth = 0;
  const yearCtl = yearSelect(panel.years, year, (y) => { year = y; draw(lastWidth); });
  const chart = h("div", { class: "chart" });
  const status = h("p", { class: "status-line", "aria-live": "polite" });
  const legend = h("div");
  legend.innerHTML = regionLegend(REGION_ORDER);
  root.append(h("div", { class: "controls" }, yearCtl.el), legend, chart, status);

  const squares = (field: "pop" | "co2") => {
    const s = sumBy(panel, "r", field, year);
    const counts = largestRemainder(REGION_ORDER.map((r) => s.get(r) ?? 0));
    const cells: string[] = [];
    REGION_ORDER.forEach((r, i) => { for (let k = 0; k < counts[i]; k++) cells.push(r); });
    return { cells, counts };
  };

  function draw(width: number) {
    lastWidth = width;
    if (!width) return;
    const stacked = isNarrow(width);
    const gap = 3;
    const panelW = stacked ? width : (width - 48) / 2;
    const cell = Math.min(34, Math.floor((panelW - gap * 9) / 10));
    const side = cell * 10 + gap * 9;
    const titleH = 30;
    const height = stacked ? (side + titleH + 18) * 2 : side + titleH + 8;
    const waffles = [
      { title: "People", unit: "of the world’s population", ...squares("pop") },
      { title: "CO₂ emissions", unit: "of the world’s CO₂ (production)", ...squares("co2") },
    ];
    const svg = makeSvg(chart, width, height, `Two waffle charts for ${year}. Each square is one percent of the world: the left one counts people, the right one counts CO2 emissions, coloured by region. ${waffles.map((w) => `${w.title}: ` + REGION_ORDER.map((r, i) => `${r} ${w.counts[i]}%`).join(", ")).join(". ")}.`);
    waffles.forEach((w, wi) => {
      const ox = stacked ? 0 : wi * (panelW + 48);
      const oy = stacked ? wi * (side + titleH + 18) : 0;
      const g = svg.append("g").attr("class", "waffle").attr("transform", `translate(${ox},${oy})`);
      g.append("text").attr("class", "waffle-title").attr("x", 0).attr("y", 16).text(`${w.title}, ${year}`);
      w.cells.forEach((region, k) => {
        const col = k % 10, rowFromBottom = Math.floor(k / 10);
        g.append("rect").attr("class", `sq r-${region}`).attr("x", col * (cell + gap)).attr("y", titleH + (9 - rowFromBottom) * (cell + gap)).attr("width", cell).attr("height", cell).attr("rx", 2)
          .on("pointerenter pointerdown pointermove", (e: PointerEvent) => {
            const i = REGION_ORDER.indexOf(region as (typeof REGION_ORDER)[number]);
            showTip(`<div class="tt-title">${region}</div><div>${w.counts[i]}% ${w.unit}</div><div class="tt-note">1 square = 1%</div>`, e.clientX, e.clientY);
          })
          .on("pointerleave", (e: PointerEvent) => { if (e.pointerType === "mouse") hideTip(); });
      });
    });
    const i = REGION_ORDER.indexOf("Asia"), j = REGION_ORDER.indexOf("Africa");
    status.innerHTML = `<strong>${year}:</strong> Asia holds ${waffles[0].counts[i]} squares of people and ${waffles[1].counts[i]} of CO₂; Africa holds ${waffles[0].counts[j]} of people and ${waffles[1].counts[j]} of CO₂. Squares are rounded to whole percentages (largest-remainder method), so each grid has exactly 100. One square is 1%.`;
  }
  responsive(chart, draw);
}
