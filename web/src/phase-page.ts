// Entry point of the phase pages (phase-1.html … phase-9.html).
// The whole project lives on index.html (main.ts); every phase is its own page.
import "@fontsource-variable/roboto-slab";
import "@fontsource/fira-sans/400.css";
import "@fontsource/fira-sans/400-italic.css";
import "@fontsource/fira-sans/500.css";
import "@fontsource/fira-sans/600.css";
import "@fontsource/fira-sans/700.css";
import "./styles/base.css";
import "./styles/layout.css";
import "./styles/charts.css";
import "./styles/phases.css";

import { loadJson, type Insights, type Meta } from "./lib/data";
import { PHASES, markPhaseBar, renderPhaseBar } from "./phases/phases";
import { renderFooter } from "./sections/chrome";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

async function boot(): Promise<void> {
  const n = Number(document.body.dataset.phase);
  const phase = PHASES.find((p) => p.n === n);
  const view = $("phase-view");
  renderPhaseBar($("phase-bar"));
  markPhaseBar($("phase-bar"), n);
  if (!phase) { view.innerHTML = `<p class="wrap chart-error">Unknown phase. <a href="index.html">Back to the whole project</a>.</p>`; return; }
  document.title = `Phase ${n}: ${phase.title} · The Carbon Ledger`;
  try {
    const [meta, insights] = await Promise.all([loadJson<Meta>("meta"), loadJson<Insights>("insights")]);
    const version = await fetch("version.json").then((r) => (r.ok ? r.json() : null)).catch(() => null);
    renderFooter($("footer"), meta, version);
    const { buildPhase } = await import("./phases/build");
    view.append(buildPhase(n, insights as Insights, meta as Meta));
    const h1 = view.querySelector<HTMLElement>("h1");
    if (h1) { h1.tabIndex = -1; h1.focus({ preventScroll: true }); }
    if (location.hash.length > 1) requestAnimationFrame(() => document.getElementById(location.hash.slice(1))?.scrollIntoView());
  } catch (err) {
    view.innerHTML = `<p class="wrap chart-error">The data could not be loaded (${(err as Error).message}). Please reload the page.</p>`;
  }
}

void boot();
