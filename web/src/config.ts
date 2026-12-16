/** Set at build time (VITE_REPO_URL); the CI workflows fill it in automatically. */
export const REPO_URL: string = (import.meta.env.VITE_REPO_URL as string | undefined) ?? "";
export const AUTHOR = "Abolfazl";
