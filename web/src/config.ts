/** Set at build time (VITE_REPO_URL); the CI workflows fill it in automatically. */
export const REPO_URL: string = (import.meta.env.VITE_REPO_URL as string | undefined) ?? "";
/**
 * One page or many. The server build (default) gives every phase its own page:
 * index.html is the whole project and phase-1.html ... phase-9.html are the phases.
 * The GitHub Pages build sets VITE_SINGLE_PAGE=true and keeps everything on index.html,
 * with the phases under #/phase/N.
 */
export const SINGLE_PAGE: boolean = import.meta.env.VITE_SINGLE_PAGE === "true";
/** Phase pages are separate HTML files; their links to the home page need the file name. */
export const HOME: string = !SINGLE_PAGE && document.body?.dataset.page === "phase" ? "index.html" : "";
export const AUTHOR = "Abolfazl";

/** Group name and members, shown in the page subtitle and in the Team section. */
export const GROUP_NAME = "The Carbon Ledger";
export const TEAM = [
  {
    name: AUTHOR,
    role: "Sole author",
    detail: "research and story, data engineering (preprocessing pipeline), visual and interaction design, front-end development, deployment and release tooling",
  },
];
export const PAGES_URL = "https://abolfazlkeshavarz.github.io/co2-story/";
