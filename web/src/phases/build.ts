import { AUTHOR, GROUP_NAME } from "../config";
import { h } from "../lib/dom";
import { bindInsights } from "../lib/bind";
import type { Insights, Meta } from "../lib/data";
import { CHAPTERS, renderChapter } from "../sections/story";
import { renderIntro } from "../sections/intro";
import { PHASES, homeHref, phaseHref, type Phase } from "./phases";
import { renderPhase1 } from "./p1";
import { renderPhase2 } from "./p2";
import { renderPhase3 } from "./p3";
import { renderPhase4, renderPhase5 } from "./p45";

function pager(n: number): HTMLElement {
  const prev = PHASES.find((p) => p.n === n - 1), next = PHASES.find((p) => p.n === n + 1);
  const nav = h("nav", { class: "phase-pager", "aria-label": "Previous and next phase" });
  nav.innerHTML = `<div class="wrap pager-inner">
    ${prev ? `<a class="pager-link prev" href="${phaseHref(prev.n)}"><span class="small">← Phase ${prev.n}</span><strong>${prev.title}</strong></a>` : `<a class="pager-link prev" href="${homeHref}"><span class="small">← Back</span><strong>Whole project</strong></a>`}
    ${next ? `<a class="pager-link next" href="${phaseHref(next.n)}"><span class="small">Phase ${next.n} →</span><strong>${next.title}</strong></a>` : `<a class="pager-link next" href="${homeHref}"><span class="small">Finished →</span><strong>See the whole project</strong></a>`}
  </div>`;
  return nav;
}

function hero(p: Phase): HTMLElement {
  const el = h("section", { class: "phase-hero", "aria-labelledby": `ph-${p.n}-title` });
  el.innerHTML = `<div class="wrap">
    <p class="eyebrow">Phase ${p.n} of ${PHASES.length} · ${p.kind}</p>
    <h1 id="ph-${p.n}-title">${p.title}</h1>
    <p class="dek">${p.summary}</p>
    <details class="brief"><summary>The original task</summary><p>${p.brief}</p></details>
    <h2 class="small-h">What this page delivers</h2>
    <ul class="delivers">${p.delivers.map((d) => `<li>${d}</li>`).join("")}</ul>
  </div>`;
  return el;
}

/** Build the page for phase `n` (called once per phase; the result is cached by the router). */
export function buildPhase(n: number, insights: Insights, meta: Meta): HTMLElement {
  const p = PHASES.find((x) => x.n === n) as Phase;
  const page = h("div", { class: "phase-page", "data-phase": String(n) });
  page.append(hero(p));
  if (n <= 5) {
    const body = h("div", { class: "phase-body" });
    ({ 1: renderPhase1, 2: renderPhase2, 3: renderPhase3, 4: renderPhase4, 5: renderPhase5 } as Record<number, (el: HTMLElement, i: Insights, m: Meta) => void>)[n](body, insights, meta);
    page.append(body);
  } else {
    // phases 6 to 9: the website as it stood: homepage, then every section added so far
    const home = h("section", { class: "phase-home", "aria-label": "Homepage" });
    home.innerHTML = `<div class="wrap">
      <p class="eyebrow">Homepage</p>
      <p class="phase-site-title">The Carbon Ledger</p>
      <p class="phase-site-sub">${GROUP_NAME} · ${AUTHOR}</p>
    </div>`;
    page.append(home, renderIntro(meta, `p${n}-`));
    CHAPTERS.filter((c) => c.phase <= n).forEach((c) => page.append(renderChapter(c, insights, meta, { idPrefix: `p${n}-`, markNew: n })));
    bindInsights(page, insights, { last_year: meta.last_year });
  }
  page.append(pager(n));
  return page;
}
