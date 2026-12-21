import { SINGLE_PAGE } from "../config";

export interface Phase {
  n: number;
  short: string;
  title: string;
  kind: string;
  summary: string;
}

export const PHASES: Phase[] = [
  {
    n: 1, short: "Comparing categories", title: "Website, part 1: comparing categories", kind: "Website",
    summary: "The homepage plus a new section with grouped bar, heatmap, 100% stacked bar, waffle chart and more.",
  },
  {
    n: 2, short: "Time & distribution", title: "Website, part 2: time and distribution", kind: "Website",
    summary: "Everything from phase 1, plus line charts for change over time and box plot and ridgeline for distributions.",
  },
  {
    n: 3, short: "Maps", title: "Website, part 3: spatial data", kind: "Website",
    summary: "Everything so far, plus a choropleth world map with a choice of projections.",
  },
  {
    n: 4, short: "Live data", title: "Live data", kind: "Live data",
    summary: "Everything so far, plus a chapter on numbers measured now: CO₂ in the air and the carbon cost of Britain’s electricity.",
  },
];

export const phaseHref = (n: number) => (SINGLE_PAGE ? `#/phase/${n}` : `phase-${n}.html`);
/** Link to the whole project (the home page). */
export const homeHref = SINGLE_PAGE ? "#/" : "index.html";

/**
 * The "Phases" tab in the header. One button; its menu lists the whole project and phases 1 to 9.
 * It opens on click, and also while the mouse rests on it (or the keyboard focus is inside it);
 * Escape, a click elsewhere, or moving away closes it.
 */
export function renderPhaseBar(el: HTMLElement): void {
  const items = [`<li><a href="${homeHref}" data-phase="0"><span class="pm-num pm-home" aria-hidden="true">★</span><span class="pm-text">Whole project<small>The finished site</small></span></a></li>`,
    ...PHASES.map((p) => `<li><a href="${phaseHref(p.n)}" data-phase="${p.n}"><span class="pm-num" aria-hidden="true">${p.n}</span><span class="pm-text">${p.short}<small>${p.kind}</small></span></a></li>`)];
  el.innerHTML = `<button type="button" class="phases-btn" aria-expanded="false" aria-controls="phases-menu" aria-haspopup="true">Phases<span class="pb-cur"></span> <span class="pb-caret" aria-hidden="true">▾</span></button>
    <ul class="phases-menu" id="phases-menu" aria-label="Phases" hidden>${items.join("")}</ul>`;
  const btn = el.querySelector<HTMLButtonElement>(".phases-btn") as HTMLButtonElement;
  const menu = el.querySelector<HTMLElement>(".phases-menu") as HTMLElement;
  let closeTimer = 0;
  const set = (open: boolean) => { window.clearTimeout(closeTimer); menu.hidden = !open; btn.setAttribute("aria-expanded", String(open)); };
  btn.addEventListener("click", () => set(menu.hidden));
  menu.addEventListener("click", (e) => { if ((e.target as HTMLElement).closest("a")) set(false); }); // single-page build: no reload, so close it ourselves
  // Hover only for a real mouse; on touch screens a tap on the button is the way in.
  const hover = window.matchMedia("(hover: hover)");
  el.addEventListener("mouseenter", () => { if (hover.matches) set(true); });
  el.addEventListener("mouseleave", () => { if (hover.matches) closeTimer = window.setTimeout(() => set(false), 250); });
  el.addEventListener("focusout", (e) => { if (!el.contains(e.relatedTarget as Node | null)) set(false); });
  el.addEventListener("keydown", (e) => { if (e.key === "Escape" && !menu.hidden) { set(false); btn.focus(); } });
  document.addEventListener("click", (e) => { if (!el.contains(e.target as Node)) set(false); });
}

/** Marks the open phase (0 = the whole project) in the menu and on the Phases tab. */
export function markPhaseBar(el: HTMLElement, current: number): void {
  el.querySelectorAll<HTMLAnchorElement>("a[data-phase]").forEach((a) => {
    if (Number(a.dataset.phase) === current) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
  });
  const btn = el.querySelector<HTMLElement>(".phases-btn");
  if (btn) {
    const cur = btn.querySelector(".pb-cur");
    if (current > 0) btn.dataset.active = String(current); else delete btn.dataset.active;
    if (cur) cur.textContent = current > 0 ? ` · ${current}` : "";
  }
}

/** The roadmap cards shown on the home page. */
export function renderRoadmap(el: HTMLElement): void {
  const cards = PHASES.map((p) => `
    <li class="road-card">
      <a href="${phaseHref(p.n)}">
        <span class="road-num" aria-hidden="true">${p.n}</span>
        <span class="road-kind">${p.kind}</span>
        <span class="road-title">${p.title}</span>
        <span class="road-sum">${p.summary}</span>
      </a>
    </li>`).join("");
  el.innerHTML = `
  <div class="wrap">
    <p class="eyebrow">Phases</p>
    <h2 id="roadmap-title">Built in four phases</h2>
    <p class="lede">This site was built step by step. Open any phase to see the site exactly as it stood at that stage: phase 1 compares categories, phase 2 adds change over time and distributions, phase 3 adds the map, and phase 4 adds live data. ${SINGLE_PAGE ? "The page you are on is the finished project." : "Each phase is its own page; this home page is the finished project."}</p>
    <ol class="road-grid">${cards}</ol>
  </div>`;
}
