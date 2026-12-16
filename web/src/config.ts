/** Set at build time (VITE_REPO_URL); the CI workflows fill it in automatically. */
export const REPO_URL: string = (import.meta.env.VITE_REPO_URL as string | undefined) ?? "";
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
