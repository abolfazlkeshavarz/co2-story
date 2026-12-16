import { whenVisible } from "../lib/chart";
import { bindInsights } from "../lib/bind";
import { h } from "../lib/dom";
import { loadJson, type Groups, type Insights, type Meta, type Panel, type Trajectories, type World } from "../lib/data";
import { mountGlobalLine } from "../charts/globalLine";
import { mountStacked } from "../charts/stacked";
import { mountScatter } from "../charts/scatter";
import { mountDumbbell } from "../charts/dumbbell";
import { mountTrajectories } from "../charts/trajectories";

interface Chapter {
  id: string;
  num: string;
  title: string;
  lede: string;
  figureTitle: string;
  figureSub: string;
  caption: string;
  takeaway: string;
  mount: (slot: HTMLElement, insights: Insights, meta: Meta) => Promise<void>;
}

const b = (path: string, fmt?: string, fallback = "…") => `<span class="num" data-bind="${path}"${fmt ? ` data-fmt="${fmt}"` : ""}>${fallback}</span>`;

const CHAPTERS: Chapter[] = [
  {
    id: "climb", num: "Chapter 1 · The problem",
    title: "A hockey stick, drawn by industry",
    lede: `In 1850 the world released about ${b("world.fossil_start", "gt", "0.2")} billion tonnes of CO₂ from fossil fuels and cement. In ${b("last_year", "year", "2024")} it released ${b("world.fossil_end", "gt")}. Move across the chart to read any year.`,
    figureTitle: "Global CO₂ emissions per year",
    figureSub: "Fossil fuels and cement, with the quoted uncertainty. Optionally add land-use change (deforestation and similar).",
    caption: "Source: Global Carbon Budget via Our World in Data. Numbered markers are historical context added by the author, not data. The shaded band is an indicative ±5% (the Global Carbon Project's stated 1σ for recent global fossil emissions); older years are less certain than the band suggests.",
    takeaway: `Emissions follow industrial history: slumps in 1929 and 2020 are visible, but every recovery went higher. The record is still being set: the highest year so far is ${b("world.peak_year", "year", "2024")}.`,
    mount: async (slot) => { const w = await loadJson<World>("world"); const i = await loadJson<Insights>("insights"); mountGlobalLine(slot, w.rows, i); },
  },
  {
    id: "stock", num: "Chapter 2 · Evidence: the stock",
    title: "Who built the stock?",
    lede: "Warming follows the CO₂ that has accumulated in the atmosphere, not any single year’s flow. Switch between the yearly flow and the running total to see how differently they rank the big emitters.",
    figureTitle: "CO₂ emissions by country, 1850 onward",
    figureSub: "Seven large emitters plus everyone else. Select a name to isolate it; move across the chart to compare any year.",
    caption: "Source: Global Carbon Budget via Our World in Data. Fossil CO₂ and cement only; land-use change is excluded. “Rest of world” is the world total minus the seven countries shown, so it includes international aviation and shipping. The running total includes the few billion tonnes emitted before 1850.",
    takeaway: `The United States has emitted ${b("shares.United States.cumulative_share", "pct")} of all CO₂ since 1750, against ${b("shares.China.cumulative_share", "pct")} for China. Yet China now releases ${b("shares.China.annual_share", "pct")} of each year’s flow and passed the US in ${b("china_overtakes_us", "year", "2006")}. Responsibility for the stock and for the flow point to different countries.`,
    mount: async (slot) => { const g = await loadJson<Groups>("groups"); const i = await loadJson<Insights>("insights"); mountStacked(slot, g, i); },
  },
  {
    id: "footprints", num: "Chapter 3 · Evidence: the people",
    title: "Same planet, very different footprints",
    lede: "Totals hide how much each person emits. Press play to watch every country move across three decades of growth: richer usually means more CO₂ per person, but the link is loose.",
    figureTitle: "CO₂ per person against income, 1990 to 2022",
    figureSub: "Each bubble is a country; its area is the population. Choose a country to trace its own path.",
    caption: "Source: Global Carbon Budget (CO₂), Maddison Project Database 2023 (GDP, via Our World in Data), UN M49 regions. GDP per person is in international dollars at 2011 prices, so countries are comparable. The horizontal axis is logarithmic: equal distances mean equal multiples of income, not equal differences. Countries missing GDP in a year are not drawn and are counted below the chart.",
    takeaway: `Among countries with over 50 million people, emissions per person run from ${b("percapita_extremes_50m.low.value", "num2")} t in ${b("percapita_extremes_50m.low.name")} to ${b("percapita_extremes_50m.high.value", "num1")} t in the ${b("percapita_extremes_50m.high.name")}: a gap of roughly ${b("percapita_ratio", "sig2")}×. At any income level, look at the vertical spread: similar wealth does not imply a similar footprint.`,
    mount: async (slot, _i, meta) => { const p = await loadJson<Panel>("panel"); mountScatter(slot, p, meta); },
  },
  {
    id: "consumption", num: "Chapter 4 · Insight: whose footprint?",
    title: "Emitted here, consumed there",
    lede: "Standard accounts count CO₂ where it is released. Consumption-based accounts count it where the goods are used. The distance between the two dots is the emissions a country imports or exports through trade.",
    figureTitle: "Production versus consumption emissions",
    figureSub: "Filled dot: emissions caused by what the country consumes. Hollow dot: emissions released inside its borders.",
    caption: "Source: Global Carbon Budget (consumption-based accounting, from 1990) via Our World in Data. Only countries with at least 1 million people and 5 Mt of production emissions are compared; consumption data exists for a little over half of all countries, and the rest are omitted rather than estimated.",
    takeaway: `In ${b("trade.year", "year", "2022")}, ${b("trade.top_importers.0.name")}, ${b("trade.top_importers.1.name")} and ${b("trade.top_importers.2.name")} had a consumption footprint per person ${b("trade.top_importers.0.ratio", "ratio")}, ${b("trade.top_importers.1.ratio", "ratio")} and ${b("trade.top_importers.2.ratio", "ratio")} their production figure. At the other end, ${b("trade.top_exporters.0.name")} and ${b("trade.top_exporters.1.name")} emit far more than their own residents’ consumption explains.`,
    mount: async (slot, _i, meta) => { const p = await loadJson<Panel>("panel"); mountDumbbell(slot, p, meta); },
  },
  {
    id: "curve", num: "Chapter 5 · Insight: is it bending?",
    title: "Some curves have turned",
    lede: "Per-person emissions tell whether growth and carbon can be separated. Compare the countries below, or add any other from the list, to see who peaked and who is still climbing.",
    figureTitle: "CO₂ per person since 1950",
    figureSub: "Production-based, tonnes per person per year. The dashed line is the world average.",
    caption: "Source: Global Carbon Budget and population estimates via Our World in Data. A falling per-person line can partly reflect imported goods (see Chapter 4) rather than lower real consumption.",
    takeaway: `The United Kingdom is down ${b("decoupling.United Kingdom.change_from_peak", "frac")} from its ${b("decoupling.United Kingdom.peak_year", "year", "1971")} peak, Germany ${b("decoupling.Germany.change_from_peak", "frac")} from ${b("decoupling.Germany.peak_year", "year", "1979")}, the US ${b("decoupling.United States.change_from_peak", "frac")}. China (${b("decoupling.China.latest", "num1")} t) now emits more per person than Germany, while India’s ${b("decoupling.India.latest", "num1")} t is less than half the world’s ${b("world.per_capita_end", "num1")} t.`,
    mount: async (slot) => { const t = await loadJson<Trajectories>("trajectories"); const p = await loadJson<Panel>("panel"); mountTrajectories(slot, t, p); },
  },
];

export async function renderStory(root: HTMLElement, insights: Insights, meta: Meta): Promise<void> {
  CHAPTERS.forEach((c) => {
    const slot = h("div", { class: "chart-slot loading" });
    const section = h("section", { class: "chapter", id: c.id, "aria-labelledby": `${c.id}-title` },
      h("div", { class: "wrap" },
        h("header", { class: "chapter-head" },
          h("span", { class: "chapter-num" }, c.num),
          h("h2", { id: `${c.id}-title` }, c.title)),
        paragraph("lede", c.lede),
        h("figure", { class: "figure", style: "margin-inline:0" },
          h("h3", { class: "figure-title" }, c.figureTitle),
          paragraph("figure-sub", c.figureSub),
          slot,
          (() => { const cap = h("figcaption", { class: "figcap" }); cap.innerHTML = c.caption; return cap; })()),
        (() => { const t = h("aside", { class: "takeaway" }, h("h3", {}, "Takeaway")); const p = h("p"); p.innerHTML = c.takeaway; t.append(p); return t; })(),
      ));
    root.append(section);
    whenVisible(slot, () => {
      c.mount(slot, insights, meta)
        .then(() => slot.classList.remove("loading"))
        .catch((err: Error) => { slot.classList.remove("loading"); slot.replaceChildren(h("p", { class: "chart-error" }, `This chart could not be drawn: ${err.message}`)); });
    });
  });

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
      <header class="chapter-head"><span class="chapter-num">Chapter 6 · The takeaway</span><h2 id="conclusion-title">One atmosphere, three ledgers</h2></header>
      <p class="lede">Which ledger you read decides who looks responsible.</p>
      <ul class="takeaway-list" style="max-width:var(--measure);padding-left:1.2rem">
        <li><strong>The stock</strong> (Chapters 1 and 2) shows a history written mostly by early industrialisers.</li>
        <li><strong>The flow and the person</strong> (Chapter 3) shows that today’s largest total and the largest footprint per person are different countries.</li>
        <li><strong>The consumer</strong> (Chapter 4) shows that part of every rich country’s footprint sits in someone else’s factories.</li>
      </ul>
      <p>None of the three is “the” right count. A fair debate needs all of them on the table, and the limits of each stated openly, which is what the methodology below tries to do.</p>
      <p><a class="cta" href="#methodology">Read how the data was handled <span aria-hidden="true">↓</span></a></p>
    </div>`;
  return s;
}
