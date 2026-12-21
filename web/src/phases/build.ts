import { AUTHOR, GROUP_NAME } from "../config";
import { esc, h } from "../lib/dom";
import { bindInsights } from "../lib/bind";
import type { Insights, Meta } from "../lib/data";
import { CHAPTERS, numberChapters, renderChapter } from "../sections/story";
import { renderIntro } from "../sections/intro";
import { PHASES, homeHref, phaseHref, type Phase } from "./phases";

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
    <p class="eyebrow">Phase ${p.n} of ${PHASES.length}</p>
    <h1 id="ph-${p.n}-title">${p.title}</h1>
    <p class="dek">${p.summary}</p>
    <nav class="outline" aria-label="On this page" hidden><h2 class="small-h">On this page</h2><ol class="outline-list"></ol></nav>
  </div>`;
  return el;
}

/**
 * The "On this page" list: built from the headings that are really on the page, so it can never
 * drift from the content. Each entry scrolls to its section; the one being read is highlighted.
 */
let jumpToken = 0; // a newer click cancels the re-align loop of an older one

function fillOutline(page: HTMLElement): void {
  const nav = page.querySelector<HTMLElement>(".outline");
  const list = nav?.querySelector<HTMLOListElement>(".outline-list");
  if (!nav || !list) return;
  const heads = [...page.querySelectorAll<HTMLElement>("h2[id]")].filter((e) => !e.closest(".phase-hero, .phase-pager"));
  if (heads.length < 2) return;
  const links = new Map<string, HTMLAnchorElement>();
  for (const hd of heads) {
    const tag = hd.parentElement?.querySelector<HTMLElement>(".chapter-num, .eyebrow")?.textContent?.trim() ?? "";
    const li = h("li", {});
    const a = h("a", { href: `#${hd.id}` });
    a.innerHTML = `${tag ? `<span class="o-tag">${esc(tag)}</span>` : ""}<span class="o-text">${esc((hd.textContent ?? "").replace(/^\d+( and \d+)?\.\s+/, ""))}</span>`;
    a.addEventListener("click", (ev) => {
      ev.preventDefault();
      // Charts above the target load lazily and change the page height, so align again once they have settled.
      const mine = ++jumpToken;
      let stop = false;
      const cancel = () => { stop = true; };
      for (const t of ["wheel", "touchstart", "keydown"]) window.addEventListener(t, cancel, { once: true, passive: true });
      const go = () => hd.scrollIntoView({ behavior: "instant", block: "start" }); // the site CSS is smooth; repeated smooth jumps would fight
      const pad = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
      go();
      let tries = 0;
      const settle = () => {
        if (stop || mine !== jumpToken || ++tries > 14) return;
        if (Math.abs(hd.getBoundingClientRect().top - pad) > 4) go();
        setTimeout(settle, 250);
      };
      setTimeout(settle, 250);
    });
    li.append(a); list.append(li); links.set(hd.id, a);
  }
  nav.hidden = false;
  const mark = (id: string) => links.forEach((a, k) => { if (k === id) a.setAttribute("aria-current", "location"); else a.removeAttribute("aria-current"); });
  // The heading closest above the middle of the screen is "the one being read".
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) if (e.isIntersecting) mark((e.target as HTMLElement).id);
  }, { rootMargin: "0px 0px -60% 0px" });
  heads.forEach((hd) => io.observe(hd));
}

/** Build the page for phase `n` (called once per phase; the result is cached by the router). */
export function buildPhase(n: number, insights: Insights, meta: Meta): HTMLElement {
  const p = PHASES.find((x) => x.n === n) as Phase;
  const page = h("div", { class: "phase-page", "data-phase": String(n) });
  page.append(hero(p));
  {
    // the website as it stood in this phase: homepage, then every section added so far
    const home = h("section", { class: "phase-home", "aria-label": "Homepage" });
    home.innerHTML = `<div class="wrap">
      <p class="eyebrow">Homepage</p>
      <p class="phase-site-title">The Carbon Ledger</p>
      <p class="phase-site-sub">${GROUP_NAME} · ${AUTHOR}</p>
    </div>`;
    page.append(home, renderIntro(meta, `p${n}-`));
    const shown = CHAPTERS.filter((c) => c.phase <= n);
    const numbers = numberChapters(shown); // this phase numbers its own chapters 1, 2, 3 ... with no gaps
    shown.forEach((c) => page.append(renderChapter(c, insights, meta, { idPrefix: `p${n}-`, markNew: n, numbers })));
    bindInsights(page, insights, { last_year: meta.last_year });
  }
  page.append(pager(n));
  fillOutline(page);
  return page;
}
