import { area, axisBottom, axisLeft, curveBasis, line, max, range, scaleLinear } from "d3";
import { responsive, isNarrow } from "../lib/chart";
import { h } from "../lib/dom";
import { makeSvg } from "../lib/kit";
import type { Insights, Meta } from "../lib/data";

/** Phase 1: critique of one published chart, plus a redraw that applies the critique. */
export function renderPhase1(el: HTMLElement, _insights: Insights, _meta: Meta): void {
  el.innerHTML = `
  <div class="wrap doc">
    <section class="doc-section" aria-labelledby="p1-chosen">
      <h2 id="p1-chosen">The chart we critique</h2>
      <p class="lede">The “flatten the curve” diagram, as published on <a href="https://www.michiganmedicine.org/health-lab/flattening-curve-covid-19-what-does-it-mean-and-how-can-you-help" rel="noopener">Michigan Medicine’s Health Lab</a>. It is probably the most widely shared chart of 2020, and a good test of the three questions: what works, what misleads, how to improve.</p>
      <p>It is a <strong>schematic</strong>: two bell-shaped curves of new infections over time, one tall and early (“no protective measures”) and one low and wide (“with protective measures”), with a horizontal line for the capacity of the healthcare system. The critique below describes the schematic as it is usually reproduced; open the link to compare it with the version you see.</p>
    </section>

    <section class="doc-section" aria-labelledby="p1-works">
      <h2 id="p1-works">1. What works well</h2>
      <ul>
        <li><strong>One message, instantly.</strong> A single comparison (tall versus flat) and a single threshold. A non-specialist gets it in seconds, which is why it spread.</li>
        <li><strong>The capacity line turns a shape into a consequence.</strong> Without it the curves are just curves; with it, “above the line” means overwhelmed hospitals.</li>
        <li><strong>Position and length do the work.</strong> Height on a common baseline is the most accurately read visual channel, so the comparison of peaks is honest.</li>
        <li><strong>Minimal ink.</strong> No gridlines, no decoration, direct labels on the curves rather than a legend to decode.</li>
        <li><strong>It shows a mechanism, not a number.</strong> The point is how timing changes the peak, and a schematic is the right tool for that.</li>
      </ul>
    </section>

    <section class="doc-section" aria-labelledby="p1-fails">
      <h2 id="p1-fails">2. What doesn’t work or could mislead</h2>
      <ul>
        <li><strong>It looks like data but is not.</strong> A smooth curve with axes invites the reader to treat it as a forecast. Nothing on the chart says it is illustrative.</li>
        <li><strong>The axes are weak.</strong> Typical versions have a y-axis with no scale or unit and a time axis with no dates. “How flat? How long? How many people?” cannot be answered.</li>
        <li><strong>The areas look unequal.</strong> The tall curve visibly encloses more area than the flat one, which reads as “fewer people infected with measures”. The real claim is different: the <em>same</em> people may be infected, only later and more slowly. Drawing equal areas would say that.</li>
        <li><strong>The capacity line is drawn as fixed and low.</strong> In reality capacity can be expanded, and exceeding it is a matter of degree, not a cliff.</li>
        <li><strong>The flat curve’s cost is hidden.</strong> A longer epidemic means a longer period of restrictions. The chart shows the benefit only.</li>
        <li><strong>Colour and contrast.</strong> Versions with red and green curves fail for red-green colour blindness unless the curves are also labelled directly.</li>
      </ul>
    </section>

    <section class="doc-section" aria-labelledby="p1-better">
      <h2 id="p1-better">3. How we would improve it</h2>
      <ol>
        <li><strong>Say it is a model.</strong> Title it “Illustrative scenario, not a forecast”.</li>
        <li><strong>Label the axes</strong> with a unit (“new cases per week”) and a time scale (“weeks since first case”), even if the numbers are illustrative.</li>
        <li><strong>Draw equal areas</strong> and annotate it: “same total number of cases, spread over a longer time”.</li>
        <li><strong>Show the trade-off</strong>: mark the longer duration of the flattened curve.</li>
        <li><strong>Direct labels and colour-blind-safe colours</strong> (blue and orange from the Okabe–Ito palette) with a dashed versus solid line as a second cue.</li>
        <li><strong>When real data exist, replace the schematic</strong> with a line chart of observed cases and the actual bed capacity.</li>
      </ol>
      <figure class="figure">
        <h3 class="figure-title">Redraw: same cases, spread over time</h3>
        <p class="figure-sub">Illustrative scenario built with D3. Both curves enclose the same area.</p>
        <div class="chart-slot" id="p1-chart"></div>
        <figcaption class="figcap">Two Gaussian curves of equal area (the wide one has twice the spread and half the height). The numbers are arbitrary units; nothing here is a prediction.</figcaption>
      </figure>
    </section>

    <section class="doc-section" aria-labelledby="p1-own">
      <h2 id="p1-own">4. The same checklist applied to this project</h2>
      <div class="table-wrap"><table class="doc-table">
        <thead><tr><th scope="col">Weakness found above</th><th scope="col">What this site does instead</th></tr></thead>
        <tbody>
          <tr><td>Looks like data but is not</td><td>Editorial markers in Chapter 1 are numbered and labelled as the author’s context, not data.</td></tr>
          <tr><td>Axes without units</td><td>Every axis title carries its unit (Gt CO₂, t CO₂ per person, international-$).</td></tr>
          <tr><td>Uncertainty hidden</td><td>Global fossil emissions carry an indicative ±5% band; land-use change is dashed and labelled “very uncertain”.</td></tr>
          <tr><td>Truncated or misleading baselines</td><td>Bars start at zero; the logarithmic axis in Chapter 3 is announced in the caption.</td></tr>
          <tr><td>Colour alone</td><td>Okabe–Ito palette plus direct labels, legends that act as filters, and tooltips.</td></tr>
          <tr><td>Missing data shown as zero</td><td>Missing is <code>null</code> and is counted under each chart, never drawn as zero.</td></tr>
        </tbody>
      </table></div>
    </section>

    <section class="doc-section" aria-labelledby="p1-more">
      <h2 id="p1-more">Other candidates from the course list</h2>
      <ul>
        <li><a href="https://www.nytimes.com/2020/12/05/health/coronavirus-swiss-cheese-infection-mackay.html" rel="noopener">The “Swiss cheese” model of respiratory-virus defence</a> (The New York Times)</li>
        <li><a href="https://www.datasciencecentral.com/the-worst-covid-19-misleading-graphs/" rel="noopener">The worst COVID-19 misleading graphs</a></li>
        <li><a href="https://www.nytimes.com/interactive/2024/11/05/us/elections/results-president.html" rel="noopener">2024 presidential results</a> and <a href="https://www.foxnews.com/elections" rel="noopener">Fox News elections</a> (compare two electoral maps)</li>
        <li><a href="https://www.gapminder.org/tools/" rel="noopener">Gapminder bubble chart</a> (a model for Chapter 3 of this site)</li>
        <li><a href="https://www.nytimes.com/projects/2012/snow-fall/index.html" rel="noopener">Snow Fall</a> and <a href="https://www.nytimes.com/interactive/2018/09/08/world/europe/genoa-italy-bridge-italian.html" rel="noopener">the Genoa bridge</a> (scrollytelling)</li>
      </ul>
    </section>
  </div>`;

  const slot = el.querySelector<HTMLElement>("#p1-chart") as HTMLElement;
  const chart = h("div", { class: "chart" });
  slot.append(chart);
  responsive(chart, (width) => drawFlatten(chart, width));
}

function drawFlatten(chart: HTMLElement, width: number): void {
  const narrow = isNarrow(width);
  const m = { top: 24, right: narrow ? 12 : 24, bottom: 48, left: 50 };
  const height = narrow ? 300 : 360;
  const iw = width - m.left - m.right, ih = height - m.top - m.bottom;
  const weeks = range(0, 40.5, 0.5);
  const gauss = (mu: number, sigma: number, total: number) => (t: number) => (total / (sigma * Math.sqrt(2 * Math.PI))) * Math.exp(-0.5 * ((t - mu) / sigma) ** 2);
  const fast = gauss(10, 3, 100), slow = gauss(14, 6, 100);
  const peak = max(weeks, fast) ?? 1;
  const x = scaleLinear().domain([0, 40]).range([0, iw]);
  const y = scaleLinear().domain([0, peak * 1.1]).range([ih, 0]);
  const cap = peak * 0.55;

  const svg = makeSvg(chart, width, height, "Two curves of new cases over time with equal area. Without protective measures the curve is tall and early and passes the healthcare capacity line; with protective measures it is lower and wider and stays under it.");
  const g = svg.append("g").attr("transform", `translate(${m.left},${m.top})`);
  g.append("g").attr("class", "grid").call(axisLeft(y).ticks(4).tickSize(-iw).tickFormat(() => ""));
  g.append("g").attr("class", "axis").attr("transform", `translate(0,${ih})`).call(axisBottom(x).ticks(8).tickSizeOuter(0));
  g.append("g").attr("class", "axis").call(axisLeft(y).ticks(4).tickFormat(() => "").tickSizeOuter(0));
  g.append("text").attr("class", "axis-title").attr("x", iw / 2).attr("y", ih + 40).attr("text-anchor", "middle").text("Weeks since the first case");
  g.append("text").attr("class", "axis-title").attr("transform", `translate(-18,${ih / 2}) rotate(-90)`).attr("text-anchor", "middle").text("New cases per week (arbitrary units)");

  const ar = area<number>().x((t) => x(t)).y0(ih).curve(curveBasis);
  g.append("path").attr("class", "flat-fill-fast").attr("d", ar.y1((t) => y(fast(t)))(weeks));
  g.append("path").attr("class", "flat-fill-slow").attr("d", ar.y1((t) => y(slow(t)))(weeks));
  const ln = line<number>().x((t) => x(t)).curve(curveBasis);
  g.append("path").attr("class", "flat-line-fast").attr("d", ln.y((t) => y(fast(t)))(weeks));
  g.append("path").attr("class", "flat-line-slow").attr("d", ln.y((t) => y(slow(t)))(weeks));
  g.append("line").attr("class", "capacity-line").attr("x1", 0).attr("x2", iw).attr("y1", y(cap)).attr("y2", y(cap));
  g.append("text").attr("class", "annot-text").attr("x", iw).attr("y", y(cap) - 6).attr("text-anchor", "end").text("Healthcare capacity (illustrative)");
  g.append("text").attr("class", "annot-text fast").attr("x", x(10) - 10).attr("y", y(peak) + 4).attr("text-anchor", "end").text("Without measures: sharp peak");
  g.append("text").attr("class", "annot-text slow").attr("x", x(20)).attr("y", y(slow(14)) - 8).text(narrow ? "With measures" : "With measures: lower, but longer");
  g.append("text").attr("class", "annot-text").attr("x", x(narrow ? 22 : 24)).attr("y", y(peak * 0.3)).text("Same area = same total cases");
}
