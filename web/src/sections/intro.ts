import { h } from "../lib/dom";
import { fmtNum } from "../lib/format";
import type { Meta } from "../lib/data";

/** Section 1 of the homepage: what the project is, and the data at hand. */
export function renderIntro(meta: Meta, idPrefix = ""): HTMLElement {
  const q = meta.quality;
  const el = h("section", { class: "intro", id: `${idPrefix}about`, "aria-labelledby": `${idPrefix}about-title` });
  el.innerHTML = `
  <div class="wrap intro-grid">
    <div>
      <p class="eyebrow">Section 1</p>
      <h2 id="${idPrefix}about-title">About this project</h2>
      <p class="lede">Carbon dioxide has one atmosphere but many ledgers. This project asks three questions of the same public data: who built up the CO₂ that is already there, who adds to it today, and whose consumption drives the emissions.</p>
      <p>Each chapter answers one question with an interactive chart. They go from the global trend, to countries and regions, to the spread within the world, to a map. The methodology at the bottom explains every choice made with the data.</p>
    </div>
    <aside class="data-at-hand" aria-label="Data at hand">
      <h3>Data at hand</h3>
      <ul>
        <li><strong>${fmtNum(q.countries_in_panel)}</strong> countries and territories, with population, income and emissions from ${meta.panel_from} to ${meta.last_year}</li>
        <li><strong>${meta.last_year - meta.world_from + 1} years</strong> of global emissions, from ${meta.world_from}</li>
        <li><strong>${fmtNum(q.countries_with_consumption_data)}</strong> countries with consumption-based accounts (emissions counted where goods are used)</li>
        <li><strong>${meta.sources.filter((s) => !s.file.includes("codebook")).length} open datasets</strong>, downloaded and checked by a script; about 400 kB of JSON reaches the browser</li>
      </ul>
    </aside>
  </div>`;
  return el;
}
