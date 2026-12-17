import { h } from "../lib/dom";
import { fmtNum } from "../lib/format";
import { REPO_URL } from "../config";

interface ReleaseInfo { id: string; version: string; commit: string; built: string; sha256: string; size: number; uploaded: string; source: string; }
interface ReleaseList { active: string; releases: ReleaseInfo[]; }

const api = (path: string, init?: RequestInit) => fetch(`api/${path}`, { credentials: "same-origin", ...init });

/** True only when the page is served by the self-hosted Go server (never on GitHub Pages). */
export async function detectAdmin(): Promise<boolean> {
  try {
    const res = await api("status", { signal: AbortSignal.timeout(3000) });
    if (!res.ok || !(res.headers.get("content-type") ?? "").includes("json")) return false;
    const body = await res.json();
    return body?.selfHosted === true;
  } catch { return false; }
}

async function sha256Hex(file: Blob): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Accepts a bare hash or a `sha256sum` line ("<hash>  file.tar.gz"). */
export function parseChecksum(text: string): string | null {
  const m = text.trim().toLowerCase().match(/\b[a-f0-9]{64}\b/);
  return m ? m[0] : null;
}

function notice(kind: "ok" | "err" | "info", text: string): HTMLElement {
  const n = h("div", { class: `notice ${kind}`, role: kind === "err" ? "alert" : "status" });
  n.textContent = text;
  return n;
}

export async function renderAdmin(view: HTMLElement): Promise<void> {
  view.replaceChildren(h("div", { class: "wrap" }, h("p", {}, "Loading…")));
  const session = await api("admin/session").then((r) => r.json()).catch(() => ({ authenticated: false }));
  if (!session.authenticated) return renderLogin(view);
  return renderPanel(view);
}

function renderLogin(view: HTMLElement): void {
  const pw = h("input", { type: "password", id: "pw", autocomplete: "current-password", required: true }) as HTMLInputElement;
  const msg = h("div", { "aria-live": "polite" });
  const form = h("form", { class: "admin-card", style: "max-width:30rem" },
    h("h2", {}, "Admin sign-in"),
    h("p", { class: "small" }, "Only the site owner can update the deployed site. The password is set on the server (ADMIN_PASSWORD)."),
    h("div", { class: "form-row" }, h("label", { for: "pw" }, "Password"), pw),
    h("button", { type: "submit", class: "btn primary" }, "Sign in"), msg);
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    msg.replaceChildren();
    const res = await api("admin/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password: pw.value }) });
    if (res.ok) return renderPanel(view);
    msg.replaceChildren(notice("err", res.status === 429 ? "Too many attempts. Try again in a few minutes." : "Wrong password."));
    pw.select();
  });
  view.replaceChildren(h("div", { class: "wrap" }, form));
}

async function renderPanel(view: HTMLElement): Promise<void> {
  const list: ReleaseList = await api("admin/releases").then((r) => r.json());
  const active = list.releases.find((r) => r.id === list.active);

  const file = h("input", { type: "file", id: "bundle", accept: ".tar.gz,.tgz,application/gzip", required: true }) as HTMLInputElement;
  const sum = h("input", { type: "text", id: "sum", placeholder: "64-character SHA-256, or a line from the .sha256 file", autocomplete: "off", spellcheck: "false", required: true }) as HTMLInputElement;
  const sumFile = h("input", { type: "file", id: "sumfile", accept: ".sha256,.txt,text/plain" }) as HTMLInputElement;
  const computed = h("p", { class: "mono", "aria-live": "polite" });
  const result = h("div", { "aria-live": "polite" });
  const bar = h("progress", { max: 100, value: 0, hidden: true }) as HTMLProgressElement;
  const submit = h("button", { type: "submit", class: "btn primary" }, "Verify and deploy") as HTMLButtonElement;

  let localHash = "";
  const compare = () => {
    const want = parseChecksum(sum.value);
    if (!localHash) { computed.textContent = ""; return; }
    computed.textContent = `Computed in your browser: ${localHash}`;
    if (want) {
      computed.append(h("br"), want === localHash ? "✔ matches the checksum you entered." : "✘ does NOT match the checksum you entered.");
      computed.style.color = want === localHash ? "var(--teal)" : "var(--accent)";
    }
  };
  file.addEventListener("change", async () => {
    localHash = file.files?.[0] ? await sha256Hex(file.files[0]) : "";
    compare();
  });
  sum.addEventListener("input", compare);
  sumFile.addEventListener("change", async () => {
    const t = await sumFile.files?.[0]?.text();
    if (t) { sum.value = parseChecksum(t) ?? t.trim(); compare(); }
  });

  const form = h("form", { class: "admin-card" },
    h("h2", {}, "Deploy a new release"),
    h("p", {}, "Upload the ", h("code", {}, "carbon-ledger-site-<version>.tar.gz"), " file from the GitHub release, together with its checksum. The server recomputes the SHA-256 and refuses the file unless it matches."),
    h("div", { class: "form-row" }, h("label", { for: "bundle" }, "1. Release bundle (.tar.gz)"), file),
    h("div", { class: "form-row" }, h("label", { for: "sum" }, "2. Expected SHA-256"), sum,
      h("span", { class: "hint" }, "Paste it from the release page, or load the .sha256 file here:"), sumFile),
    computed,
    submit, bar, result);

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const f = file.files?.[0];
    const want = parseChecksum(sum.value);
    result.replaceChildren();
    if (!f) return;
    if (!want) { result.replaceChildren(notice("err", "The checksum must be a 64-character hexadecimal SHA-256.")); return; }
    submit.disabled = true; bar.hidden = false; bar.value = 0;
    const body = new FormData();
    body.append("sha256", want);
    body.append("bundle", f, f.name);
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "api/admin/upload");
    xhr.upload.onprogress = (ev) => { if (ev.lengthComputable) bar.value = (ev.loaded / ev.total) * 100; };
    xhr.onload = () => {
      submit.disabled = false; bar.hidden = true;
      let json: { ok?: boolean; error?: string; message?: string; expected?: string; actual?: string; release?: ReleaseInfo } = {};
      try { json = JSON.parse(xhr.responseText); } catch { /* not JSON */ }
      if (xhr.status === 200 && json.release) {
        result.replaceChildren(notice("ok", `Deployed ${json.release.version} (${json.release.commit}). Reload the site to see it.`));
        setTimeout(() => renderPanel(view), 1200);
      } else if (json.error === "checksum_mismatch") {
        result.replaceChildren(notice("err", `Checksum mismatch: the file was NOT deployed. Expected ${json.expected}, the server computed ${json.actual}. Re-download the bundle or check you copied the right checksum.`));
      } else {
        result.replaceChildren(notice("err", json.message ?? `Upload failed (HTTP ${xhr.status}).`));
      }
    };
    xhr.onerror = () => { submit.disabled = false; bar.hidden = true; result.replaceChildren(notice("err", "Network error while uploading.")); };
    xhr.send(body);
  });

  const rel = h("ul", { class: "release-list" });
  list.releases.forEach((r) => {
    const isActive = r.id === list.active;
    const actions = h("div", { class: "control-group" });
    if (!isActive) {
      const useBtn = h("button", { type: "button", class: "btn" }, "Activate");
      useBtn.addEventListener("click", async () => {
        const res = await api("admin/activate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: r.id }) });
        if (res.ok) renderPanel(view);
      });
      const del = h("button", { type: "button", class: "btn" }, "Delete");
      del.addEventListener("click", async () => {
        if (!confirm(`Permanently delete release ${r.version} (${r.id})? This cannot be undone.`)) return;
        const res = await api(`admin/releases/${encodeURIComponent(r.id)}`, { method: "DELETE" });
        if (res.ok) renderPanel(view);
      });
      actions.append(useBtn, del);
    }
    rel.append(h("li", {},
      h("div", {}, h("strong", {}, r.version), " ", isActive ? h("span", { class: "badge" }, "ACTIVE") : "",
        h("div", { class: "small" }, `${r.source} · ${new Date(r.uploaded).toLocaleString()} · ${fmtNum(r.size / 1024, 0)} kB · commit ${r.commit}`),
        h("div", { class: "mono" }, r.sha256)),
      actions));
  });

  const logout = h("button", { type: "button", class: "btn" }, "Sign out");
  logout.addEventListener("click", async () => { await api("admin/logout", { method: "POST" }); renderLogin(view); });

  view.replaceChildren(h("div", { class: "wrap" },
    h("div", { class: "controls", style: "justify-content:space-between" }, h("h1", { style: "font-size:var(--step-4);margin:0" }, "Site administration"), logout),
    h("div", { class: "admin-card" },
      h("h2", {}, "Currently live"),
      active ? h("p", {}, h("strong", {}, active.version), ` · commit ${active.commit} · built ${active.built.slice(0, 10)}`) : h("p", {}, "No release information."),
      REPO_URL ? h("p", {}, h("a", { href: `${REPO_URL}/releases/latest`, rel: "noopener" }, "Open the latest GitHub release"), " to download a new bundle and its checksum.") : ""),
    form,
    h("div", { class: "admin-card" }, h("h2", {}, "Releases on this server"), h("p", { class: "small" }, "The newest five are kept. Activating an older one is an instant rollback."), rel)));
}
