import { AUTHOR, GROUP_NAME, HOME, REPO_URL, TEAM } from "../config";
import { esc } from "../lib/dom";
import type { Meta } from "../lib/data";

export function renderTeam(el: HTMLElement): void {
  const cards = TEAM.map((t) => `
    <div class="team-card">
      <div class="avatar" aria-hidden="true">${esc(t.name[0])}</div>
      <div>
        <h3>${esc(t.name)}</h3>
        <p><strong>${esc(t.role)}.</strong> Roles: ${esc(t.detail)}.</p>
      </div>
    </div>`).join("");
  el.innerHTML = `
  <div class="wrap">
    <p class="eyebrow">Team</p>
    <h2 id="team-title">Who made this</h2>
    <p>Group: <strong>${esc(GROUP_NAME)}</strong></p>
    ${cards}
    <p class="team-more">Built as a final project for a data visualization course. Feedback and corrections are welcome${REPO_URL ? ` as <a href="${esc(REPO_URL)}/issues" rel="noopener">issues in the repository</a>` : ""}.</p>
  </div>`;
}

export function renderFooter(el: HTMLElement, meta: Meta, version: { version: string; commit: string; built: string } | null): void {
  const links = meta.sources.filter((s) => s.file !== "owid-co2-codebook.csv")
    .map((s) => `<li><a href="${esc(s.home)}" rel="noopener">${esc(s.title)}</a> <span class="small">(${esc(s.licence)})</span></li>`).join("");
  el.innerHTML = `
  <div class="wrap footer-grid">
    <div>
      <h2>The Carbon Ledger</h2>
      <p>An interactive data story about who emitted, who emits and who consumes CO₂. By ${esc(AUTHOR)}. Code under the MIT licence; the data keeps the licences of its sources.</p>
      ${version ? `<p class="version">Version ${esc(version.version)} · build ${esc(version.commit)} · ${esc(version.built.slice(0, 10))}</p>` : ""}
    </div>
    <div><h2>Data sources</h2><ul>${links}<li><a href="https://globalcarbonbudget.org/" rel="noopener">Global Carbon Budget</a></li></ul></div>
    <div><h2>Explore</h2><ul>
      <li><a href="${HOME}#story">The story</a></li>
      <li><a href="${HOME}#roadmap">Course roadmap</a></li>
      <li><a href="${HOME}#methodology">Methodology</a></li>
      ${REPO_URL ? `<li><a href="${esc(REPO_URL)}" rel="noopener">Source code</a></li><li><a href="${esc(REPO_URL)}/releases/latest" rel="noopener">Downloadable releases</a></li>` : ""}
      <li><a href="#top">Back to top ↑</a></li>
    </ul></div>
  </div>`;
}
