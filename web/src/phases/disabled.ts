import type { Phase } from "./phases";

/**
 * Switched off for now: nothing in the site refers to these, and they are not part of PHASES.
 * Their page code is still in p1.ts, p2.ts, p3.ts and p45.ts.
 */
export const DISABLED_PHASES: Phase[] = [
  {
    n: 1, short: "Critique", title: "Critique a real visualization", kind: "Written task",
    summary: "Look hard at a published chart: what works, what misleads, how to redo it.",
  },
  {
    n: 2, short: "Colour & perception", title: "Colour and perception on trial", kind: "Written task",
    summary: "Seven sentences about colour and seeing, each proved or disproved with evidence and a live demo.",
  },
  {
    n: 3, short: "Same message, two charts", title: "One message, two chart types", kind: "Written task",
    summary: "Four cases where data, aggregation and takeaway stay fixed and only the encoding changes.",
  },
  {
    n: 4, short: "Tech plan", title: "Technology and data-handling plan", kind: "Written task",
    summary: "Repository, GitHub Pages URL, skills, web technologies and data pipeline.",
  },
  {
    n: 5, short: "Proposal", title: "Group proposal", kind: "Written task",
    summary: "Team, working title, questions, audience, datasets and first visualization ideas.",
  },
];
