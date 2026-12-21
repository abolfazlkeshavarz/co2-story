import { esc } from "../lib/dom";
import { fmtNum } from "../lib/format";
import type { Meta } from "../lib/data";
import { REPO_URL } from "../config";

export function renderMethodology(el: HTMLElement, meta: Meta): void {
  const q = meta.quality;
  const cells = q.total_cells_per_field;
  const pctOf = (n: number, of: number) => `${fmtNum((n / of) * 100, 0)}%`;
  const gdpCells = q.countries_in_panel * (meta.gdp_last_year - meta.panel_from + 1);
  const consCells = q.countries_in_panel * (meta.last_year - meta.panel_from + 1);
  const interp = q.interpolated_cells;
  const sourceRows = meta.sources.map((s) => `
    <tr>
      <td><a href="${esc(s.home)}" rel="noopener">${esc(s.title)}</a><br /><span class="small">${esc(s.origin)}</span></td>
      <td>${esc(s.licence)}</td>
      <td class="n">${esc(s.retrieved)}</td>
      <td><code title="SHA-256 of the downloaded file">${esc(s.sha256.slice(0, 10))}…</code></td>
    </tr>`).join("");

  el.innerHTML = `
  <div class="wrap">
    <p class="eyebrow">Methodological transparency</p>
    <h2 id="method-title">Methodology</h2>
    <p class="lede">Everything on this page is produced by a short, re-runnable pipeline. This section says where the data comes from, what was changed, how it became the charts, and where it can mislead.</p>

    <div class="method-grid">
      <div class="method-block" id="m-sources">
        <h3>1. Data sources</h3>
        <p>All emissions figures come from the <strong>Global Carbon Budget</strong> (Global Carbon Project), redistributed in the open <em>CO₂ and Greenhouse Gas Emissions</em> dataset of Our World in Data. GDP is from the <strong>Maddison Project Database 2023</strong> and country regions from the <strong>UN M49</strong> classification. Files were downloaded on the dates below; the checksum identifies the exact bytes used.</p>
        <div class="table-wrap"><table>
          <thead><tr><th scope="col">Dataset</th><th scope="col">Licence</th><th scope="col" class="n">Retrieved</th><th scope="col">SHA-256</th></tr></thead>
          <tbody>${sourceRows}</tbody>
        </table></div>
        <p class="small"><strong>Map shapes:</strong> Natural Earth 1:110m country polygons from the <a href="https://github.com/topojson/world-atlas" rel="noopener">world-atlas</a> package (public domain), joined to the data by the ISO 3166-1 numeric code.</p>
        <p class="small">Units: CO₂ in million tonnes (Mt) or gigatonnes (Gt = 1,000 Mt); per-person values in tonnes of CO₂; GDP in international dollars at 2011 prices. Raw files are not stored in the repository: <code>preprocessing/fetch_data.py</code> downloads them and checks them against <code>data/raw/SOURCES.json</code>.</p>
      </div>

      <div class="method-block" id="m-cleaning">
        <h3>2. Data cleaning and imputation</h3>
        <ul>
          <li><strong>Scope.</strong> Only the ${fmtNum(q.countries_in_panel)} entities with an ISO country code are used for country charts. Regional and income-group aggregates in the source are dropped. Years after <strong>${meta.last_year}</strong> are dropped because the newest year in the source is a projection.</li>
          <li><strong>Blanks are missing, not zero.</strong> Empty cells stay empty (<code>null</code>) and are never charted as zero.</li>
          <li><strong>Tiny populations are not trended.</strong> In Chapter 5 a country-year is left out when fewer than ${fmtNum(meta.traj_min_pop)} people lived there, because dividing by a tiny number produces meaningless values (Sint Maarten in 1950 would show about 600 t per person). A zero in the consumption accounts is treated as missing, since a country with people cannot emit nothing.</li>
          <li><strong>Derived value.</strong> GDP per person = GDP ÷ population, both from the source.</li>
          <li><strong>Imputation, kept deliberately small.</strong> Only <em>interior</em> gaps of at most ${meta.max_interpolated_gap_years} years in population, CO₂ per person and GDP per person are linearly interpolated. This changed <strong>${fmtNum(interp.gdppc + interp.co2pc + interp.pop)}</strong> cells out of ${fmtNum(cells * 3)} (GDP per person: ${interp.gdppc}, CO₂ per person: ${interp.co2pc}, population: ${interp.pop}). Nothing is extrapolated at the ends of a series, and consumption-based figures are never imputed.</li>
          <li><strong>Regions.</strong> UN M49 regions are joined by ISO code. The one missing assignment (Taiwan) was set by hand to Asia.</li>
          <li><strong>Rest of world.</strong> Computed as the world total minus the nine named countries, so it also contains international aviation and shipping.</li>
          <li><strong>Rounding</strong> is applied only when writing the JSON (1–2 decimals), after all arithmetic.</li>
        </ul>
      </div>

      <div class="method-block" id="m-processing">
        <h3>3. Data processing and analysis</h3>
        <ol class="pipeline">
          <li>Download &amp; checksum</li>
          <li>Filter countries and years</li>
          <li>Join UN regions</li>
          <li>Derive GDP per person</li>
          <li>Interpolate short gaps</li>
          <li>Aggregate groups</li>
          <li>Compute insights</li>
          <li>Write JSON</li>
          <li>Draw with D3</li>
        </ol>
        <ul>
          <li>The script <code>preprocessing/build_dataset.py</code> writes six small JSON files to <code>web/public/data/</code> (a few hundred kB in total, gzip-compressed by the server). The browser fetches each one only when its chart is about to appear.</li>
          <li><strong>Every number in the prose</strong> (shares, ratios, peak years) is computed in the pipeline into <code>insights.json</code> and inserted into the text at load time; none is typed by hand.</li>
          <li><strong>Encodings.</strong> Position on a common scale carries the main value in every chart. Bubble area encodes population (square-root scale, so area is proportional). Colour encodes region or country and is never the only cue: names are labelled directly or in tooltips. Gaps in a line are real gaps.</li>
          <li>The pipeline is deterministic and covered by unit tests (<code>python -m unittest discover -s preprocessing/tests -t .</code>).</li>
        </ul>
      </div>

      <div class="method-block" id="m-limitations">
        <h3>4. Limitations and uncertainty</h3>
        <ul>
          <li><strong>Missing data is large in places.</strong> GDP per person is missing for ${q.countries_without_any_gdp} of ${q.countries_in_panel} countries (${pctOf(q.missing_cells.gdppc_1990_2022, gdpCells)} of all country-years to ${meta.gdp_last_year}), so they never appear in Chapter 3. Consumption-based emissions exist for only ${q.countries_with_consumption_data} countries (${pctOf(q.missing_cells.conspc_1990_2024, consCells)} of country-years missing), which limits Chapter 4.</li>
          <li><strong>Uncertainty bands are indicative.</strong> The ±5% shown on global fossil CO₂ is the Global Carbon Project’s stated 1σ for recent decades. Earlier years are less certain, and country-level estimates are less certain than the global total. Land-use change is far more uncertain and its methods differ between datasets.</li>
          <li><strong>Consumption-based accounts are modelled.</strong> They combine national inventories with trade tables and are less precise than production figures; the newest years can rely on provisional trade data.</li>
          <li><strong>Only CO₂.</strong> Methane, nitrous oxide and other greenhouse gases are out of scope, which understates agriculture-heavy economies.</li>
          <li><strong>Averages hide inequality.</strong> A per-person figure says nothing about the spread within a country; richer households everywhere emit more.</li>
          <li><strong>Present-day borders and my selection.</strong> Historic emissions are attributed to today’s countries, and I chose which nine countries to show individually in Chapter 2. A different selection would tell a slightly different story.</li>
          <li><strong>Grouping hides detail.</strong> Regions and sub-regions in Chapter 6 are UN M49 groups: a regional figure is total emissions over total population of the countries with data, so it is dominated by the largest country in the group (China in Eastern Asia, the US in Northern America).</li>
          <li><strong>Smoothed and summarised views.</strong> The ridgeline curves in Chapter 7 are kernel-density estimates (Gaussian kernel, bandwidth 0.13 in log₁₀ units) of countries with at least a million people, so they are estimates of a shape, not counts. Box plots count each country once, whatever its population.</li>
          <li><strong>Maps favour large areas.</strong> A choropleth gives the most ink to the biggest countries and the 1:110m geometry omits the smallest states and islands, which include several of the highest per-person emitters; the projection changes how big regions look (compare Mercator with Equal Earth).</li>
          <li><strong>Correlation, not causation.</strong> Chapter 3 shows association between income and emissions; it does not show that growth causes emissions or that decoupling is easy.</li>
          <li><strong>Context markers in Chapter 1</strong> (events such as the Paris Agreement) are editorial annotations, not data.</li>
        </ul>
      </div>
    </div>
    ${REPO_URL ? `<p class="method-link">Code, data pipeline and tests: <a href="${esc(REPO_URL)}" rel="noopener">${esc(REPO_URL.replace(/^https?:\/\//, ""))}</a>.</p>` : ""}
  </div>`;
}
