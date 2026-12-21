import { whenVisible } from "../lib/chart";
import { bindInsights } from "../lib/bind";
import { HOME } from "../config";
import { h } from "../lib/dom";
import { loadJson, type Groups, type Insights, type Meta, type Panel, type Trajectories, type World } from "../lib/data";
import { mountGlobalLine } from "../charts/globalLine";
import { mountStacked } from "../charts/stacked";
import { mountScatter } from "../charts/scatter";
import { mountDumbbell } from "../charts/dumbbell";
import { mountTrajectories } from "../charts/trajectories";
import { mountGroupedBar } from "../charts/groupedBar";
import { mountHeatmap } from "../charts/heatmap";
import { mountShareBars } from "../charts/shareBars";
import { mountWaffle } from "../charts/waffle";
import { mountPacking } from "../charts/packing";
import { mountBoxplot } from "../charts/boxplot";
import { mountRidgeline } from "../charts/ridgeline";
import { mountChoropleth } from "../charts/choropleth";
import { mountCo2Live, mountGridLive } from "../charts/live";

/** One extra figure inside a chapter (a chapter has a main figure plus any number of these). */
export interface FigureSpec {
  title: string;
  sub: string;
  caption: string;
  mount: (slot: HTMLElement, insights: Insights, meta: Meta) => Promise<void>;
}

export interface Chapter {
  id: string;
  /** Phase in which this chapter first appears (1 = comparing categories, 2 = time and distribution, 3 = maps, 4 = live data). */
  phase: number;
  num: string;
  title: string;
  lede: string;
  figureTitle: string;
  figureSub: string;
  caption: string;
  takeaway: string;
  mount: (slot: HTMLElement, insights: Insights, meta: Meta) => Promise<void>;
  more?: FigureSpec[];
}

const b = (path: string, fmt?: string, fallback = "…") => `<span class="num" data-bind="${path}"${fmt ? ` data-fmt="${fmt}"` : ""}>${fallback}</span>`;

export const CHAPTERS: Chapter[] = [
  {
    id: "climb", phase: 2, num: "Chapter 1 · The problem",
    title: "A hockey stick, drawn by industry",
    lede: `In 1850 the world released about ${b("world.fossil_start", "gt", "0.2")} billion tonnes of CO₂ from fossil fuels and cement. In ${b("last_year", "year", "2024")} it released ${b("world.fossil_end", "gt")}. Move across the chart to read any year.`,
    figureTitle: "Global CO₂ emissions per year",
    figureSub: "Fossil fuels and cement, with the quoted uncertainty. Optionally add land-use change (deforestation and similar).",
    caption: "Source: Global Carbon Budget via Our World in Data. Numbered markers are historical context added by the author, not data. The shaded band is an indicative ±5% (the Global Carbon Project's stated 1σ for recent global fossil emissions); older years are less certain than the band suggests.",
    takeaway: `Emissions follow industrial history: slumps in 1929 and 2020 are visible, but every recovery went higher. The record is still being set: the highest year so far is ${b("world.peak_year", "year", "2024")}.`,
    mount: async (slot) => { const w = await loadJson<World>("world"); const i = await loadJson<Insights>("insights"); mountGlobalLine(slot, w.rows, i); },
  },
  {
    id: "stock", phase: 2, num: "Chapter 2 · Evidence: the stock",
    title: "Who built the stock?",
    lede: "Warming follows the CO₂ that has accumulated in the atmosphere, not any single year’s flow. Switch between the yearly flow and the running total to see how differently they rank the big emitters.",
    figureTitle: "CO₂ emissions by country, 1850 onward",
    figureSub: "Nine large emitters plus everyone else. Select a name to isolate it; move across the chart to compare any year.",
    caption: "Source: Global Carbon Budget via Our World in Data. Fossil CO₂ and cement only; land-use change is excluded. “Rest of world” is the world total minus the nine countries shown, so it includes international aviation and shipping. The running total includes the few billion tonnes emitted before 1850.",
    takeaway: `The United States has emitted ${b("shares.United States.cumulative_share", "pct")} of all CO₂ since 1750, against ${b("shares.China.cumulative_share", "pct")} for China. Yet China now releases ${b("shares.China.annual_share", "pct")} of each year’s flow and passed the US in ${b("china_overtakes_us", "year", "2006")}. Responsibility for the stock and for the flow point to different countries.`,
    mount: async (slot) => { const g = await loadJson<Groups>("groups"); const i = await loadJson<Insights>("insights"); mountStacked(slot, g, i); },
  },
  {
    id: "footprints", phase: 2, num: "Chapter 3 · Evidence: the people",
    title: "Same planet, very different footprints",
    lede: "Totals hide how much each person emits. Press play to watch every country move across three decades of growth: richer usually means more CO₂ per person, but the link is loose.",
    figureTitle: "CO₂ per person against income, 1990 to 2022",
    figureSub: "Each bubble is a country; its area is the population. Choose a country to trace its own path.",
    caption: "Source: Global Carbon Budget (CO₂), Maddison Project Database 2023 (GDP, via Our World in Data), UN M49 regions. GDP per person is in international dollars at 2011 prices, so countries are comparable. The horizontal axis is logarithmic: equal distances mean equal multiples of income, not equal differences. Countries missing GDP in a year are not drawn and are counted below the chart.",
    takeaway: `Among countries with over 50 million people, emissions per person run from ${b("percapita_extremes_50m.low.value", "num2")} t in ${b("percapita_extremes_50m.low.name")} to ${b("percapita_extremes_50m.high.value", "num1")} t in the ${b("percapita_extremes_50m.high.name")}: a gap of roughly ${b("percapita_ratio", "sig2")}×. At any income level, look at the vertical spread: similar wealth does not imply a similar footprint.`,
    mount: async (slot, _i, meta) => { const p = await loadJson<Panel>("panel"); mountScatter(slot, p, meta); },
  },
  {
    id: "consumption", phase: 1, num: "Chapter 4 · Insight: whose footprint?",
    title: "Emitted here, consumed there",
    lede: "Standard accounts count CO₂ where it is released. Consumption-based accounts count it where the goods are used. The distance between the two dots is the emissions a country imports or exports through trade.",
    figureTitle: "Production versus consumption emissions",
    figureSub: "Filled dot: emissions caused by what the country consumes. Hollow dot: emissions released inside its borders.",
    caption: "Source: Global Carbon Budget (consumption-based accounting, from 1990) via Our World in Data. Only countries with at least 1 million people and 5 Mt of production emissions are compared; consumption data exists for a little over half of all countries, and the rest are omitted rather than estimated.",
    takeaway: `In ${b("trade.year", "year", "2022")}, ${b("trade.top_importers.0.name")}, ${b("trade.top_importers.1.name")} and ${b("trade.top_importers.2.name")} had a consumption footprint per person ${b("trade.top_importers.0.ratio", "ratio")}, ${b("trade.top_importers.1.ratio", "ratio")} and ${b("trade.top_importers.2.ratio", "ratio")} their production figure. At the other end, ${b("trade.top_exporters.0.name")} and ${b("trade.top_exporters.1.name")} emit far more than their own residents’ consumption explains.`,
    mount: async (slot, _i, meta) => { const p = await loadJson<Panel>("panel"); mountDumbbell(slot, p, meta); },
  },
  {
    id: "curve", phase: 2, num: "Chapter 5 · Insight: is it bending?",
    title: "Some curves have turned",
    lede: "Per-person emissions tell whether growth and carbon can be separated. Compare the countries below, or add any other from the list, to see who peaked and who is still climbing.",
    figureTitle: "CO₂ per person since 1950",
    figureSub: "Production-based, tonnes per person per year. The dashed line is the world average.",
    caption: "Source: Global Carbon Budget and population estimates via Our World in Data. A falling per-person line can partly reflect imported goods (see {ch:consumption}) rather than lower real consumption.",
    takeaway: `The United Kingdom is down ${b("decoupling.United Kingdom.change_from_peak", "frac")} from its ${b("decoupling.United Kingdom.peak_year", "year", "1971")} peak, Germany ${b("decoupling.Germany.change_from_peak", "frac")} from ${b("decoupling.Germany.peak_year", "year", "1979")}, the US ${b("decoupling.United States.change_from_peak", "frac")} and Italy ${b("decoupling.Italy.change_from_peak", "frac")} from ${b("decoupling.Italy.peak_year", "year", "2004")}. Iran, by contrast, is still climbing: ${b("decoupling.Iran.latest", "num1")} t per person. China (${b("decoupling.China.latest", "num1")} t) now emits more per person than Germany, while India’s ${b("decoupling.India.latest", "num1")} t is less than half the world’s ${b("world.per_capita_end", "num1")} t.`,
    mount: async (slot) => { const t = await loadJson<Trajectories>("trajectories"); const p = await loadJson<Panel>("panel"); mountTrajectories(slot, t, p); },
  },
  {
    id: "regions", phase: 1, num: "Chapter 6 · Comparing categories",
    title: "Five regions, five different ledgers",
    lede: "The same emissions data can be cut by category in many ways, and each chart type answers a slightly different question. Below, the five world regions (and their UN sub-regions) are compared with a grouped bar, a heatmap, a 100% stacked bar, a waffle chart and a circle packing.",
    figureTitle: "Grouped bars: CO₂ per person by region",
    figureSub: "Each group is a region. Switch between production versus consumption, and four moments in time.",
    caption: "Source: Global Carbon Budget via Our World in Data; regions from UN M49. Per-person values are a region’s total emissions divided by the population of the countries that have data, not an average of country averages.",
    takeaway: `Asia now holds ${b("regions.last.pop_share.Asia", "num1")}% of the world’s people and releases ${b("regions.last.co2_share.Asia", "num1")}% of its CO₂, while Africa holds ${b("regions.last.pop_share.Africa", "num1")}% of the people but only ${b("regions.last.co2_share.Africa", "num1")}% of the CO₂. Per person, Oceania (${b("regions.last.per_capita.Oceania", "num1")} t) emits about ${b("regions.ratio_oceania_africa", "sig2")} times as much as Africa (${b("regions.last.per_capita.Africa", "num1")} t). Which chart you use decides which of these facts is easiest to see.`,
    mount: async (slot, _i, meta) => { const p = await loadJson<Panel>("panel"); mountGroupedBar(slot, p, meta); },
    more: [
      {
        title: "Heatmap: sub-regions by year",
        sub: "Each row is a UN sub-region, each column a year; darker means more CO₂ per person (or more in total).",
        caption: "Source: as above. Sub-region values are total emissions divided by population of countries with data. A sequential single-hue palette is used so that darker always means more; the scale is square-root so small values stay visible.",
        mount: async (slot) => { const p = await loadJson<Panel>("panel"); mountHeatmap(slot, p); },
      },
      {
        title: "100% stacked bars: who holds what share of the world",
        sub: "Every bar is 100% of the world; segments are regions.",
        caption: "Source: as above. Shares are computed from the countries in the dataset; they are shares of the whole, so they hide whether the whole itself grew.",
        mount: async (slot, _i, meta) => { const p = await loadJson<Panel>("panel"); mountShareBars(slot, p, meta); },
      },
      {
        title: "Waffle: 100 squares of people against 100 squares of CO₂",
        sub: "One square is 1% of the world. Compare how many squares each region gets in each grid.",
        caption: "Source: as above. Squares are rounded to whole percentages so each grid has exactly 100; regions under 0.5% may not get a square.",
        mount: async (slot, _i, meta) => { const p = await loadJson<Panel>("panel"); mountWaffle(slot, p, meta); },
      },
      {
        title: "Circle packing: every country inside its region",
        sub: "Circle area is proportional to CO₂ emitted (or population). Countries are nested in their region.",
        caption: "Source: as above. Area is hard to compare precisely, so use this chart to see structure (a few giants and many small countries), not to read exact values.",
        mount: async (slot, _i, meta) => { const p = await loadJson<Panel>("panel"); mountPacking(slot, p, meta); },
      },
    ],
  },
  {
    id: "spread", phase: 2, num: "Chapter 7 · Distribution",
    title: "The average hides the spread",
    lede: "Every chart so far summarises countries by a total or an average. A distribution shows the whole crowd: where most countries sit, how far the extremes are, and how that has shifted over time.",
    figureTitle: "Box plot with every country as a dot",
    figureSub: "CO₂ per person by region. The box is the middle half of countries; the thick line is the median.",
    caption: "Source: Global Carbon Budget via Our World in Data. Each country counts once. Small states with very high per-person values (oil exporters, islands) stretch the right-hand end; the logarithmic axis makes the bulk easier to read.",
    takeaway: `In ${b("last_year", "year", "2024")} the typical country (median of ${b("distribution.last.n", "int")} with over a million people) emitted ${b("distribution.last.median", "num1")} t per person, while ${b("distribution.last.top.0.name")} reached ${b("distribution.last.top.0.value", "num1")} t: ${b("distribution.last.max_over_median", "sig2")} times the median. Weighted by people instead of countries, the typical person sits at ${b("distribution.last.people_median", "num1")} t.`,
    mount: async (slot, _i, meta) => { const p = await loadJson<Panel>("panel"); mountBoxplot(slot, p, meta); },
    more: [
      {
        title: "Ridgeline: the distribution, year after year",
        sub: "One density curve per two years, from the earliest to the latest. Lower ridges are later.",
        caption: "Source: as above. Curves are kernel-density estimates on a logarithmic axis (Gaussian kernel, bandwidth 0.13 in log₁₀ units) for countries with at least 1 million people. Smoothing can suggest more precision than the data has.",
        mount: async (slot, _i, meta) => { const p = await loadJson<Panel>("panel"); mountRidgeline(slot, p, meta); },
      },
    ],
  },
  {
    id: "map", phase: 3, num: "Chapter 8 · Where",
    title: "Put it on the map",
    lede: "A map is the right chart when location is the question. It also carries a trap: big countries get more ink than they deserve. Colour the world by what a country emits, by what it consumes, or by the gap between the two, and try different projections.",
    figureTitle: "CO₂ per person, by country",
    figureSub: "Choose what the colour shows, the year and the map projection. Hover or tap a country for its value.",
    caption: "Source: Global Carbon Budget via Our World in Data; country shapes from Natural Earth (1:110m) via the world-atlas package; the data is joined on the ISO 3166-1 numeric code. At this resolution the smallest states and islands are not drawn. Hatched countries have no data for the chosen measure.",
    takeaway: `The highest per-person emitters are not the countries with the most total CO₂: in ${b("last_year", "year", "2024")} the top three (${b("distribution.last.top.0.name")}, ${b("distribution.last.top.1.name")} and ${b("distribution.last.top.2.name")}) are small, rich, fossil-fuel exporters, too small to show as more than a speck at world scale (the line below the map names them). Switch to <em>Imported − exported</em> to see Europe and East Asia import emissions and resource exporters send them out.`,
    mount: async (slot, _i, meta) => { const p = await loadJson<Panel>("panel"); await mountChoropleth(slot, p, meta); },
  },
  {
    id: "now", phase: 4, num: "Chapter 9 · Now",
    title: "What the air and the grid say today",
    lede: "Every chart above is built from yearly totals that arrive a year or more late. These two are measured continuously. The first is the carbon already in the air, read on a Hawaiian volcano since 1958. The second is how much CO₂ each unit of electricity in Britain is producing, half hour by half hour, so you can see a grid cleaning up and fouling again within a single day.",
    figureTitle: "CO₂ in the atmosphere, Mauna Loa (the Keeling curve)",
    figureSub: "Monthly means since 1958, and the daily readings of the last twelve months. The wobble is the northern-hemisphere growing season breathing in and out; the thick line is the trend with that removed.",
    caption: "Source: NOAA Global Monitoring Laboratory, with data from the Scripps Institution of Oceanography before 1974. The newest months are preliminary and can be revised. Measurements were interrupted by the 2022 eruption and resumed in July 2023, with readings from a nearby site in between. The 280 ppm line is the widely quoted ice-core estimate for before industrialisation, added for context.",
    takeaway: "The level in the air keeps climbing even in years when emissions dip, because it is the accumulated stock that is measured, not the yearly flow. The seasonal wobble repeats; the staircase underneath it does not.",
    mount: async (slot) => { await mountCo2Live(slot); },
    more: [{
      title: "Carbon intensity of electricity, Great Britain",
      sub: "Grams of CO₂ emitted per kilowatt hour generated, in half-hour steps. Solid is what was measured, dashed is what was forecast in advance.",
      caption: "Source: Carbon Intensity API, National Energy System Operator (Great Britain only, half-hourly, times in UTC). A new reading takes a while to be confirmed, so the newest half hours show a forecast only. One country’s grid, not a world figure.",
      mount: async (slot) => { await mountGridLive(slot); },
    }],
  },
];

export interface RenderOptions {
  idPrefix?: string;
  markNew?: number;
  /**
   * Chapter numbers for THIS view (id -> 1, 2, 3 ...). Every view numbers the chapters it shows in order,
   * so a phase that shows only some chapters has no gaps. Default: the numbers of the whole project.
   */
  numbers?: Record<string, number>;
}

/** Numbers 1, 2, 3 ... for the given chapters, in the order shown. */
export function numberChapters(list: Chapter[]): Record<string, number> {
  return Object.fromEntries(list.map((c, i) => [c.id, i + 1]));
}

/** "Chapter 4 · Insight: whose footprint?" shown as "Chapter 1 · ..." when it is the first chapter in the view. */
const labelFor = (c: Chapter, k: number) => c.num.replace(/^Chapter \d+/, `Chapter ${k}`);
/** Cross-references in the text are written {ch:id} and become "Chapter N" in the numbering of the view. */
const resolveRefs = (html: string, numbers: Record<string, number>) =>
  html.replace(/\{ch:([a-z]+)\}/g, (_m, id: string) => (numbers[id] ? `Chapter ${numbers[id]}` : "an earlier chapter"));

/** Build one chapter section and start its charts when it scrolls into view. */
export function renderChapter(c: Chapter, insights: Insights, meta: Meta, opts: RenderOptions = {}): HTMLElement {
  const pre = opts.idPrefix ?? "";
  const numbers = opts.numbers ?? numberChapters(CHAPTERS);
  const figures: FigureSpec[] = [{ title: c.figureTitle, sub: c.figureSub, caption: c.caption, mount: c.mount }, ...(c.more ?? [])];
  const section = h("section", { class: "chapter", id: `${pre}${c.id}`, "aria-labelledby": `${pre}${c.id}-title` });
  const head = h("header", { class: "chapter-head" },
    h("span", { class: "chapter-num" }, labelFor(c, numbers[c.id] ?? 0)),
    h("h2", { id: `${pre}${c.id}-title` }, c.title));
  if (opts.markNew !== undefined && c.phase === opts.markNew) head.prepend(h("span", { class: "badge new-badge" }, `New in phase ${c.phase}`));
  const wrap = h("div", { class: "wrap" }, head, paragraph("lede", c.lede));
  for (const f of figures) {
    const slot = h("div", { class: "chart-slot loading" });
    const cap = h("figcaption", { class: "figcap" });
    cap.innerHTML = resolveRefs(f.caption, numbers);
    wrap.append(h("figure", { class: "figure" }, h("h3", { class: "figure-title" }, f.title), paragraph("figure-sub", f.sub), slot, cap));
    whenVisible(slot, () => {
      f.mount(slot, insights, meta)
        .then(() => slot.classList.remove("loading"))
        .catch((err: Error) => { slot.classList.remove("loading"); slot.replaceChildren(h("p", { class: "chart-error" }, `This chart could not be drawn: ${err.message}`)); });
    });
  }
  const t = h("aside", { class: "takeaway" }, h("h3", {}, "Takeaway"));
  const tp = h("p");
  tp.innerHTML = c.takeaway;
  t.append(tp);
  wrap.append(t);
  section.append(wrap);
  return section;
}

export async function renderStory(root: HTMLElement, insights: Insights, meta: Meta): Promise<void> {
  CHAPTERS.forEach((c) => root.append(renderChapter(c, insights, meta)));
  root.append(closing());
  bindInsights(root, insights, { last_year: meta.last_year });
}

function paragraph(cls: string, html: string): HTMLElement {
  const p = h("p", { class: cls });
  p.innerHTML = html;
  return p;
}

function closing(): HTMLElement {
  const s = h("section", { class: "chapter", id: "conclusion", "aria-labelledby": "conclusion-title" });
  s.innerHTML = `
    <div class="wrap">
      <header class="chapter-head"><span class="chapter-num">Chapter 10 · The takeaway</span><h2 id="conclusion-title">One atmosphere, three ledgers</h2></header>
      <p class="lede">Which ledger you read decides who looks responsible.</p>
      <ul class="takeaway-list">
        <li><strong>The stock</strong> (Chapters 1 and 2) shows a history written mostly by early industrialisers.</li>
        <li><strong>The flow and the person</strong> (Chapter 3) shows that today’s largest total and the largest footprint per person are different countries.</li>
        <li><strong>The consumer</strong> (Chapter 4) shows that part of every rich country’s footprint sits in someone else’s factories.</li>
        <li><strong>The categories</strong> (Chapter 6) show that regions with the same share of people can hold very different shares of the carbon.</li>
        <li><strong>The spread and the place</strong> (Chapters 7 and 8) show that behind every average is a wide distribution, and that where a country sits on the map is not why it emits.</li>
        <li><strong>The air today</strong> (Chapter 9) shows the stock still rising, and a single country’s grid swinging several-fold within days.</li>
      </ul>
      <p>None of the three is “the” right count. A fair debate needs all of them on the table, and the limits of each stated openly, which is what the methodology below tries to do.</p>
      <p><a class="cta" href="${HOME}#methodology">Read how the data was handled <span aria-hidden="true">↓</span></a></p>
    </div>`;
  return s;
}
