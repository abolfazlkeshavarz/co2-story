import { defineConfig, type Plugin } from "vite";
import { readFileSync } from "node:fs";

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
  build: { target: "es2022", sourcemap: false, chunkSizeWarningLimit: 600, assetsInlineLimit: 0 } // 0: the server CSP (font-src self) forbids data: fonts,
});
