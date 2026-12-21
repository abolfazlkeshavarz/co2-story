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

import { bindInsights } from "./lib/bind";
import { loadJson, type Insights, type Meta } from "./lib/data";
import { renderStory } from "./sections/story";
import { renderIntro } from "./sections/intro";
import { AUTHOR, GROUP_NAME, SINGLE_PAGE } from "./config";
import { PHASES, markPhaseBar, renderPhaseBar, renderRoadmap } from "./phases/phases";
import { renderMethodology } from "./sections/method";
import { renderFooter, renderTeam } from "./sections/chrome";
import { detectAdmin, renderAdmin } from "./sections/admin";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

let adminAvailable = false;
let insightsData: Insights | null = null;
let metaData: Meta | null = null;
let current: "home" | "phase" | "admin" | "" = "";
const phasePages = new Map<number, HTMLElement>(); // single-page build only
const SITE_TITLE = "The Carbon Ledger — who emitted, who emits, who consumes";

function showHome(hash: string): void {
  const wasHome = current === "home";
  $("public-view").hidden = false; $("phase-view").hidden = true; $("admin-view").hidden = true;
  current = "home";
  document.title = SITE_TITLE;
  markPhaseBar($("phase-bar"), 0);
  const id = hash.startsWith("#") && !hash.startsWith("#/") ? hash.slice(1) : "";
  if (id) requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView());
  else if (!wasHome) window.scrollTo(0, 0);
}

/** Single-page build: a phase is shown inside index.html, built the first time it is opened. */
async function showPhase(n: number): Promise<void> {
  if (!insightsData || !metaData) return;
  $("public-view").hidden = true; $("admin-view").hidden = true; $("phase-view").hidden = false;
  let page = phasePages.get(n);
  if (!page) {
    const { buildPhase } = await import("./phases/build");
    if (location.hash !== `#/phase/${n}`) return; // the reader moved on while the page was loading
    page = buildPhase(n, insightsData, metaData);
    phasePages.set(n, page);
    $("phase-view").append(page);
  }
  phasePages.forEach((p, k) => { p.hidden = k !== n; });
  current = "phase";
  const phase = PHASES.find((p) => p.n === n);
  document.title = `Phase ${n}: ${phase?.title ?? ""} · The Carbon Ledger`;
  markPhaseBar($("phase-bar"), n);
  window.scrollTo(0, 0);
  const h1 = page.querySelector<HTMLElement>("h1");
  if (h1) { h1.tabIndex = -1; h1.focus({ preventScroll: true }); }
}

function route(): void {
  const hash = location.hash;
  const phase = hash.match(/^#\/phase\/(\d+)/);
  if (hash.startsWith("#/admin") && adminAvailable) {
    $("public-view").hidden = true; $("phase-view").hidden = true; $("admin-view").hidden = false;
    current = "admin";
    document.title = "Admin · The Carbon Ledger";
    window.scrollTo(0, 0);
    void renderAdmin($("admin-view"));
  } else if (phase && PHASES.some((p) => p.n === Number(phase[1]))) {
    if (SINGLE_PAGE) void showPhase(Number(phase[1]));
    else location.replace(`phase-${phase[1]}.html`); // old bookmark: phases used to be #/phase/N
  } else {
    if (hash.startsWith("#/admin")) history.replaceState(null, "", location.pathname);
    showHome(hash);
  }
}

async function boot(): Promise<void> {
  renderPhaseBar($("phase-bar"));
  $("hero-sub").textContent = `${GROUP_NAME} · ${AUTHOR}`;
  try {
    const [meta, insights] = await Promise.all([loadJson<Meta>("meta"), loadJson<Insights>("insights")]);
    insightsData = insights; metaData = meta;
    $("intro-mount").append(renderIntro(meta));
    bindInsights($("public-view"), insights, { last_year: meta.last_year });
    const version = await fetch("version.json").then((r) => (r.ok ? r.json() : null)).catch(() => null);
    renderRoadmap($("roadmap"));
    renderMethodology($("methodology"), meta);
    renderTeam($("team"));
    renderFooter($("footer"), meta, version);
    await renderStory($("story"), insights, meta);
  } catch (err) {
    $("story").innerHTML = `<p class="wrap chart-error">The data could not be loaded (${(err as Error).message}). Please reload the page.</p>`;
  }

  adminAvailable = await detectAdmin();
  if (adminAvailable) $("admin-link").hidden = false;
  window.addEventListener("hashchange", route);
  route();
}

void boot();
