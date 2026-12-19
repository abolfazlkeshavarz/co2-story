import { AUTHOR, GROUP_NAME, PAGES_URL, REPO_URL, TEAM } from "../config";
import { esc } from "../lib/dom";
import type { Insights, Meta } from "../lib/data";

const link = (href: string, text: string) => `<a href="${esc(href)}" rel="noopener">${text}</a>`;

/** Phase 4: repository, site URL, skills, web stack, data handling. */
export function renderPhase4(el: HTMLElement, _insights: Insights, meta: Meta): void {
  const repo = REPO_URL ? link(REPO_URL, esc(REPO_URL.replace(/^https?:\/\//, ""))) : "<em>set at build time (VITE_REPO_URL); filled in automatically by the deployment workflow</em>";
  el.innerHTML = `
  <div class="wrap doc">
    <section class="doc-section" aria-labelledby="p4-links">
      <h2 id="p4-links">1 and 2. Repository and live site</h2>
      <table class="doc-table">
        <tbody>
          <tr><th scope="row">GitHub repository</th><td>${repo}</td></tr>
          <tr><th scope="row">GitHub Pages URL</th><td>${link(PAGES_URL, esc(PAGES_URL))}</td></tr>
          <tr><th scope="row">Visibility</th><td>Public</td></tr>
        </tbody>
      </table>
      <p>Checklist to finish the hand-in:</p>
      <ol>
        <li>Repository is <strong>public</strong> (Settings → General → Danger zone → Change visibility).</li>
        <li>Invite the instructor, <code>annalisabarla</code>, as a collaborator (Settings → Collaborators → Add people).</li>
        <li>Pages is enabled with <em>GitHub Actions</em> as the source (Settings → Pages); pushing to <code>main</code> publishes the site through <code>.github/workflows/pages.yml</code>.</li>
        <li>Submit both URLs on the course platform.</li>
      </ol>
    </section>

    <section class="doc-section" aria-labelledby="p4-skills">
      <h2 id="p4-skills">3. Self-evaluation of web programming skills</h2>
      <p>One entry per team member. This team has one member, so the evaluation is tied to what the repository actually contains, which is the evidence a reviewer can check.</p>
      <div class="table-wrap"><table class="doc-table">
        <caption>${esc(AUTHOR)} (${esc(TEAM[0].role.toLowerCase())})</caption>
        <thead><tr><th scope="col">Skill</th><th scope="col">Where it shows in this project</th></tr></thead>
        <tbody>
          <tr><th scope="row">HTML5</th><td>Semantic landmarks (<code>header</code>, <code>main</code>, <code>section</code>, <code>footer</code>, <code>nav</code>), one heading outline, skip link, accessible names on every chart.</td></tr>
          <tr><th scope="row">CSS</th><td>Design tokens as custom properties, a modular type scale with <code>clamp()</code>, grid and flexbox layouts, mobile-first breakpoints, no framework. All styling lives in <code>web/src/styles/</code>.</td></tr>
          <tr><th scope="row">JavaScript / TypeScript</th><td>Strict TypeScript, small modules, one file per chart, shared helpers for tooltips, responsiveness and lazy loading.</td></tr>
          <tr><th scope="row">D3.js</th><td>Scales, axes, shapes, stack and area, hierarchy and pack, kernel density, geo projections and paths, drag. Thirteen interactive charts in total.</td></tr>
          <tr><th scope="row">Data wrangling (Python)</th><td>Download with checksums, cleaning, short-gap interpolation, aggregation and unit tests, using only the standard library.</td></tr>
          <tr><th scope="row">Git, CI and deployment</th><td>Workflow for tests and for GitHub Pages, release bundles, Docker and nginx configuration for self-hosting.</td></tr>
        </tbody>
      </table></div>
      <p class="small">Edit the table in <code>web/src/phases/p45.ts</code> to reflect your own level; add one table per member.</p>
    </section>

    <section class="doc-section" aria-labelledby="p4-stack">
      <h2 id="p4-stack">4. Technologies for web programming</h2>
      <ul>
        <li><strong>HTML + CSS + JavaScript</strong> (hard requirement), written as TypeScript and compiled to plain static files.</li>
        <li><strong>D3.js v7</strong> for every chart; SVG output styled by CSS selectors, not by inline style attributes.</li>
        <li><strong>Vite</strong> for development server and build; the output uses relative paths so it works on GitHub Pages under <code>/&lt;repo&gt;/</code>.</li>
        <li><strong>topojson-client</strong> and <strong>world-atlas</strong> for the map geometry.</li>
        <li><strong>Roboto Slab</strong> and <strong>Fira Sans</strong>, self-hosted through Fontsource, as the course style guide asks.</li>
        <li><strong>Vitest</strong> for front-end unit tests; <strong>GitHub Actions</strong> for tests and Pages deployment.</li>
        <li>No UI framework: a framework would add weight for a page whose interactivity lives inside the charts.</li>
      </ul>
    </section>

    <section class="doc-section" aria-labelledby="p4-data">
      <h2 id="p4-data">5. Strategies and technologies for data handling</h2>
      <ol class="steps">
        <li><strong>Fetch</strong> (<code>preprocessing/fetch_data.py</code>): downloads ${meta.sources.length} raw files and records their SHA-256 and licence in <code>data/raw/SOURCES.json</code>. Raw files are not committed.</li>
        <li><strong>Clean and join</strong> (<code>preprocessing/build_dataset.py</code>): keep entities with an ISO code, join UN regions and the numeric ISO code used by the map, derive GDP per person, treat blanks as missing (never zero).</li>
        <li><strong>Impute sparingly</strong>: only interior gaps of at most ${meta.max_interpolated_gap_years} years are interpolated, and the count of changed cells is published.</li>
        <li><strong>Aggregate and compute insights</strong>: group totals, regional shares, distribution summaries; every number quoted in the text is computed here.</li>
        <li><strong>Write small JSON</strong> (about 400 kB in all) to <code>web/public/data/</code>, rounded only at the end.</li>
        <li><strong>Load lazily</strong>: each chart fetches its file only when it nears the viewport.</li>
        <li><strong>Test</strong>: <code>python -m unittest discover -s preprocessing/tests -t .</code></li>
      </ol>
    </section>
  </div>`;
}

/** Phase 5: the group proposal. */
export function renderPhase5(el: HTMLElement, _insights: Insights, meta: Meta): void {
  const sources = meta.sources.filter((s) => !s.file.includes("codebook"));
  el.innerHTML = `
  <div class="wrap doc">
    <section class="doc-section" aria-labelledby="p5-team">
      <h2 id="p5-team">1. Group and working title</h2>
      <p><strong>Working title:</strong> The Carbon Ledger: who emitted, who emits, who consumes.</p>
      <p><strong>Group:</strong> ${esc(GROUP_NAME)}. <strong>Members:</strong> ${TEAM.map((t) => `${esc(t.name)} (${esc(t.role.toLowerCase())})`).join(", ")}.</p>
    </section>

    <section class="doc-section" aria-labelledby="p5-q">
      <h2 id="p5-q">2. Main question and supporting questions</h2>
      <p class="lede"><strong>Main question:</strong> Who is responsible for the CO₂ in the atmosphere, and does the answer change depending on how responsibility is counted?</p>
      <ol>
        <li>How fast have global emissions grown since 1850, and how certain are the numbers?</li>
        <li>Which countries built up the stock, as against those that emit most today?</li>
        <li>How do emissions per person relate to income, and how large is the spread at a given income?</li>
        <li>How much of a country’s footprint is imported through trade?</li>
        <li>Are rich countries’ per-person emissions falling, and is that real or a result of trade?</li>
        <li>How do regions compare, and how are countries distributed around the average?</li>
        <li>Where on the map are the highest per-person emitters?</li>
      </ol>
    </section>

    <section class="doc-section" aria-labelledby="p5-aud">
      <h2 id="p5-aud">3. Intended audience</h2>
      <p>Curious non-specialists: students, journalists and citizens who read climate news and want to see the numbers behind “who is to blame”. No prior knowledge of emissions accounting is assumed; each chart is introduced in plain language and each caption states its source and limits.</p>
    </section>

    <section class="doc-section" aria-labelledby="p5-data">
      <h2 id="p5-data">4. Promising datasets</h2>
      <div class="table-wrap"><table class="doc-table">
        <thead><tr><th scope="col">Dataset</th><th scope="col">What it contributes</th><th scope="col">Licence</th></tr></thead>
        <tbody>
          ${sources.map((s) => `<tr><td>${link(s.home, esc(s.title))}</td><td>${esc(contribution(s.file))}</td><td>${esc(s.licence)}</td></tr>`).join("")}
          <tr><td>${link("https://github.com/topojson/world-atlas", "world-atlas (Natural Earth shapes)")}</td><td>Country outlines for the map, joined by ISO numeric code</td><td>ISC / public domain</td></tr>
        </tbody>
      </table></div>
    </section>

    <section class="doc-section" aria-labelledby="p5-viz">
      <h2 id="p5-viz">5. Initial visualization ideas and concerns</h2>
      <div class="table-wrap"><table class="doc-table">
        <thead><tr><th scope="col">Idea</th><th scope="col">Question</th><th scope="col">Concern about the data</th></tr></thead>
        <tbody>
          <tr><td>Line with uncertainty band</td><td>Q1</td><td>Older years are less certain than any band suggests; shown as indicative.</td></tr>
          <tr><td>Stacked area, flow versus stock</td><td>Q2</td><td>Present-day borders are applied to the past; “rest of world” includes shipping and aviation.</td></tr>
          <tr><td>Animated bubble chart</td><td>Q3</td><td>GDP is missing for many countries; they are left out and counted, not guessed.</td></tr>
          <tr><td>Dumbbell plot</td><td>Q4</td><td>Consumption accounts exist for only about half of countries and are modelled.</td></tr>
          <tr><td>Trajectories</td><td>Q5</td><td>Falling per-person emissions may reflect imports.</td></tr>
          <tr><td>Grouped bars, heatmap, 100% bars, waffle, packing</td><td>Q6</td><td>Regions are broad; aggregates hide countries.</td></tr>
          <tr><td>Box plot and ridgeline</td><td>Q6</td><td>Small states dominate the extremes; weighting by people changes the picture.</td></tr>
          <tr><td>Choropleth</td><td>Q7</td><td>Area bias, missing small states at coarse resolution, projection choice.</td></tr>
        </tbody>
      </table></div>
    </section>
  </div>`;
}

function contribution(file: string): string {
  if (file.includes("owid-co2")) return "Annual CO₂ by country and for the world, per-person and consumption-based figures, population and GDP (Global Carbon Budget and Maddison Project)";
  if (file.includes("un-regions")) return "UN regions and sub-regions, ISO alpha-3 and numeric codes for joining";
  return "Supporting data";
}
