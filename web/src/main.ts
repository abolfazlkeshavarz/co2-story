import "@fontsource-variable/fraunces";
import "@fontsource-variable/inter";
import "./styles/base.css";
import "./styles/layout.css";
import "./styles/charts.css";

import { bindInsights } from "./lib/bind";
import { loadJson, type Insights, type Meta } from "./lib/data";
import { renderStory } from "./sections/story";
import { renderMethodology } from "./sections/method";
import { renderFooter, renderTeam } from "./sections/chrome";
import { detectAdmin, renderAdmin } from "./sections/admin";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

let adminAvailable = false;

function route(): void {
  const wantsAdmin = location.hash.startsWith("#/admin");
  const pub = $("public-view"), adm = $("admin-view");
  if (wantsAdmin && adminAvailable) {
    pub.hidden = true; adm.hidden = false;
    document.title = "Admin · The Carbon Ledger";
    window.scrollTo(0, 0);
    void renderAdmin(adm);
  } else {
    if (wantsAdmin) history.replaceState(null, "", location.pathname);
    pub.hidden = false; adm.hidden = true;
    document.title = "The Carbon Ledger — who emitted, who emits, who consumes";
  }
}

async function boot(): Promise<void> {
  try {
    const [meta, insights] = await Promise.all([loadJson<Meta>("meta"), loadJson<Insights>("insights")]);
    bindInsights($("public-view"), insights, { last_year: meta.last_year });
    const version = await fetch("version.json").then((r) => (r.ok ? r.json() : null)).catch(() => null);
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
