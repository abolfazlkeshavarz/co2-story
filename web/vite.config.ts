import { defineConfig, type Plugin } from "vite";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const pkg = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf-8"));

/** Emits version.json next to index.html so the admin tab can show what is deployed. */
function versionFile(): Plugin {
  return {
    name: "emit-version-json",
    generateBundle() {
      const info = {
        version: process.env.APP_VERSION || pkg.version,
        commit: (process.env.GITHUB_SHA || process.env.APP_COMMIT || "local").slice(0, 12),
        built: new Date().toISOString(),
      };
      this.emitFile({ type: "asset", fileName: "version.json", source: JSON.stringify(info, null, 2) + "\n" });
    },
  };
}

export default defineConfig({
  // Relative base: the same build works at the root of a custom domain
  // (self-hosted) and under /<repo>/ on GitHub Pages.
  base: "./",
  plugins: [versionFile()],
  build: {
    target: "es2022", sourcemap: false, chunkSizeWarningLimit: 600,
    assetsInlineLimit: 0, // the server CSP (font-src self) forbids data: fonts
    // Server build: index.html is the whole project and phase-1.html … phase-4.html are one page per phase.
    // GitHub Pages build (VITE_SINGLE_PAGE=true): index.html only, phases live under #/phase/N.
    rollupOptions: { input: Object.fromEntries(["index", ...(process.env.VITE_SINGLE_PAGE === "true" ? [] : Array.from({ length: 4 }, (_, i) => `phase-${i + 1}`))].map((k) => [k, resolve(__dirname, `${k}.html`)])) },
  },
});
