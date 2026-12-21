import { SINGLE_PAGE } from "../config";

export interface Phase {
  n: number;
  short: string;
  title: string;
  kind: "Written task" | "Live website";
  summary: string;
  /** The original assignment, condensed. */
  brief: string;
  /** What this page delivers. */
  delivers: string[];
}

export const PHASES: Phase[] = [
  {
    n: 1, short: "Critique", title: "Critique a real visualization", kind: "Written task",
    summary: "Look hard at a published chart: what works, what misleads, how to redo it.",
    brief: "Pick one data visualization found online (news, blog, dashboard, paper). Agree on a shared analysis of (1) what works well, (2) what doesn’t work or could mislead, (3) how you would improve it. Present it in about five minutes, followed by a class discussion.",
    delivers: ["A structured critique of one real chart (the “flatten the curve” diagram)", "A redraw built with D3 that applies the critique", "The same checklist applied to this project’s own charts"],
  },
  {
    n: 2, short: "Colour & perception", title: "Colour and perception on trial", kind: "Written task",
    summary: "Seven sentences about colour and seeing, each proved or disproved with evidence and a live demo.",
    brief: "Using slides, papers and books as reference, prove or disprove a trial sentence on seven topics: RGB gamut, averaging colours, the rainbow palette, equal colour values, colour-vision differences, transparency, and trusting what we see.",
    delivers: ["Seven verdicts, each with the argument in short", "Six interactive demonstrations you can play with", "How each verdict shaped a choice in this project"],
  },
  {
    n: 3, short: "Same message, two charts", title: "One message, two chart types", kind: "Written task",
    summary: "Four cases where data, aggregation and takeaway stay fixed and only the encoding changes.",
    brief: "Pick a clear message about the data and show it with two chart types while keeping the same data subset and aggregation. For each case discuss the message, the encodings, perception, clarity and bias, which chart to recommend, and the limits when data are scarce or big. Cover at least three chart families across four cases.",
    delivers: ["Four cases (composition, comparison, trend, relationship), eight charts", "For each: message, encoding, perception and bias, recommendation, limits", "All built from this project’s own data"],
  },
  {
    n: 4, short: "Tech plan", title: "Technology and data-handling plan", kind: "Written task",
    summary: "Repository, GitHub Pages URL, skills, web technologies and data pipeline.",
    brief: "Share the GitHub repository (inviting the instructor as a member), the GitHub Pages URL, a self-evaluation of web programming skills for each team member, the technologies planned for web programming, and the strategies and technologies for data handling and processing.",
    delivers: ["Repository and live site links, with the invitation checklist", "A skills self-evaluation tied to evidence in the repository", "The web stack and the data pipeline, step by step"],
  },
  {
    n: 5, short: "Proposal", title: "Group proposal", kind: "Written task",
    summary: "Team, working title, questions, audience, datasets and first visualization ideas.",
    brief: "Prepare a short group proposal: members and working title; main and supporting questions; intended audience; links to promising datasets with what each contributes; initial visualization ideas and concerns about data availability.",
    delivers: ["Title, team, main question and supporting questions", "Audience and datasets with links", "First visualization ideas, and which concerns turned out to be real"],
  },
  {
    n: 6, short: "Comparing categories", title: "Website, part 1: comparing categories", kind: "Live website",
    summary: "The homepage plus a new section with grouped bar, heatmap, 100% stacked bar, waffle chart and more.",
    brief: "The website should already display the homepage (title, subtitle, introduction, footer). Add a new section with title, subtitle, some text and at least five charts of this type. Mandatory: grouped bar chart, heatmap, 100% stacked bar chart, waffle chart. Extra: circle packing, dumbbell plot, small multiples, pie chart, other “comparison” charts.",
    delivers: ["Homepage: title, subtitle, introduction (Section 1), footer", "Grouped bar, heatmap, 100% stacked bar, waffle (mandatory)", "Circle packing and a dumbbell plot (extra)"],
  },
  {
    n: 7, short: "Time & distribution", title: "Website, part 2: time and distribution", kind: "Live website",
    summary: "Everything from phase 6, plus line charts for change over time and box plot and ridgeline for distributions.",
    brief: "The website should already display the homepage and the comparing-categories section. Add a new section with at least three charts. Mandatory: one visualization of a time-dependent phenomenon (e.g. line chart) and one of the distribution of one or more variables (box plot, scatter/jitter, violin). Extra: ridgeline plot (time and distribution).",
    delivers: ["Line chart with uncertainty band, stacked area, animated bubbles and trajectories (time)", "Box plot with jittered dots (distribution)", "Ridgeline plot (time and distribution, extra)"],
  },
  {
    n: 8, short: "Maps", title: "Website, part 3: spatial data", kind: "Live website",
    summary: "Everything so far, plus a choropleth world map with a choice of projections.",
    brief: "Add at least one map to your website. Use any projection you deem fit.",
    delivers: ["A choropleth map joined to the data by ISO code", "Four projections to compare (Equal Earth, Natural Earth, Mercator, a rotating globe)", "Missing data shown explicitly"],
  },
  {
    n: 9, short: "Live data", title: "Beyond the course: live data", kind: "Live website",
    summary: "Everything so far, plus a chapter on numbers measured now: CO₂ in the air and the carbon cost of Britain’s electricity.",
    brief: "Not part of the original eight tasks. The yearly data in this story is always a year or more old, so this extension adds two series that are measured continuously. The self-hosted server collects them on a schedule, keeps the history and pushes updates to open pages; GitHub Pages can only show a snapshot that a scheduled build refreshes.",
    delivers: ["The Keeling curve: CO₂ at Mauna Loa since 1958, with the last 12 months in daily detail", "Carbon intensity of Britain’s grid, in half-hour steps, measured and forecast", "A collector in the Go server, a stored history, and live updates over server-sent events", "A snapshot fallback so the same chapter works on GitHub Pages"],
  },
];

export const phaseHref = (n: number) => (SINGLE_PAGE ? `#/phase/${n}` : `phase-${n}.html`);
/** Link to the whole project (the home page). */
export const homeHref = SINGLE_PAGE ? "#/" : "index.html";

/** Roadmap bar: whole project plus the nine phases, one after another. */
export function renderPhaseBar(el: HTMLElement): void {
  const items = [`<li><a href="${homeHref}" data-phase="0">Whole project</a></li>`, ...PHASES.map((p) => `<li><a href="${phaseHref(p.n)}" data-phase="${p.n}"><span class="pb-num">${p.n}</span><span class="pb-text">${p.short}</span></a></li>`)];
  el.innerHTML = `<div class="wrap"><p class="pb-label">Course roadmap</p><ol class="pb-list">${items.join("")}</ol></div>`;
}

export function markPhaseBar(el: HTMLElement, current: number): void {
  el.querySelectorAll<HTMLAnchorElement>("a[data-phase]").forEach((a) => {
    if (Number(a.dataset.phase) === current) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
  });
}

/** The roadmap cards shown on the home page. */
export function renderRoadmap(el: HTMLElement): void {
  const cards = PHASES.map((p) => `
    <li class="road-card">
      <a href="${phaseHref(p.n)}">
        <span class="road-num" aria-hidden="true">${p.n}</span>
        <span class="road-kind">${p.kind}</span>
        <span class="road-title">${p.title}</span>
        <span class="road-sum">${p.summary}</span>
      </a>
    </li>`).join("");
  el.innerHTML = `
  <div class="wrap">
    <p class="eyebrow">For students</p>
    <h2 id="roadmap-title">The course roadmap, phase by phase</h2>
    <p class="lede">This site was built step by step. Open any phase to see the task and exactly what was delivered at that stage: phases 1 to 5 are the written tasks, phases 6 to 8 are the website as it stood after each new section, and phase 9 adds live data beyond the course. ${SINGLE_PAGE ? "The page you are on is the finished project." : "Each phase is its own page; this home page is the finished project."}</p>
    <ol class="road-grid">${cards}</ol>
  </div>`;
}
