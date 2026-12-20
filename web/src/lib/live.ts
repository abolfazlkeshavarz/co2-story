// Live data for Chapter 9. Two places can answer:
//   1. the Go server (api/live), which keeps collecting while it runs and can
//      push a message when new data arrive (server-sent events);
//   2. a snapshot file (data/live-snapshot.json) that the GitHub Pages build
//      refreshes a few times a day. A static site has nothing else to offer.
// The page tries the server first and quietly falls back to the snapshot.

export interface MonthlyPoint { d: string; avg: number; trend: number; }
export interface DailyPoint { d: string; ppm: number; }
export interface CO2Data { source: string; monthly: MonthlyPoint[]; daily: DailyPoint[]; }
export interface GridPoint { t: string; actual: number | null; forecast: number | null; index: string; }
export interface GridData { source: string; region: string; points: GridPoint[]; }
export interface SourceStatus { ok: boolean; updated?: string; attempt?: string; error?: string; runs?: number; failures?: number; }
export interface LiveData {
  mode: "server" | "snapshot";
  generated: string;
  co2: CO2Data | null;
  grid: GridData | null;
  status: Record<string, SourceStatus>;
}

type Listener = (data: LiveData) => void;

let current: Promise<LiveData> | null = null;
let latest: LiveData | null = null;
const listeners = new Set<Listener>();
let stream: EventSource | null = null;

async function fromServer(): Promise<LiveData | null> {
  try {
    const res = await fetch("api/live", { headers: { Accept: "application/json" } });
    if (!res.ok || !(res.headers.get("content-type") ?? "").includes("json")) return null;
    const data = (await res.json()) as LiveData;
    return data.co2 || data.grid ? data : null;
  } catch {
    return null; // no server here: this is the normal case on GitHub Pages
  }
}

async function fromSnapshot(): Promise<LiveData> {
  const res = await fetch(`${import.meta.env.BASE_URL}data/live-snapshot.json`);
  if (!res.ok) throw new Error(`Could not load live-snapshot.json (HTTP ${res.status})`);
  return (await res.json()) as LiveData;
}

function openStream(): void {
  if (stream || typeof EventSource === "undefined") return;
  stream = new EventSource("api/live/stream");
  stream.addEventListener("update", async () => {
    const data = await fromServer();
    if (!data) return;
    latest = data;
    current = Promise.resolve(data);
    listeners.forEach((fn) => fn(data));
  });
}

/** The newest data, loaded once and shared by every chart in the chapter. */
export function loadLive(): Promise<LiveData> {
  if (!current) {
    current = (async () => {
      const server = await fromServer();
      latest = server ?? (await fromSnapshot());
      if (latest.mode === "server") openStream();
      return latest;
    })();
    current.catch(() => { current = null; });
  }
  return current;
}

/** Call `fn` whenever the server announces new data. Returns an unsubscribe function. */
export function onLive(fn: Listener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

// ------------------------------------------------------------- small helpers

const DAY = 24 * 3600 * 1000;

export const parseDay = (d: string): Date => new Date(`${d.length === 7 ? `${d}-15` : d}T12:00:00Z`);
export const parseSlot = (t: string): Date => new Date(t.replace(/Z$/, ":00Z"));

export const fmtDay = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
export const fmtMonth = (d: Date) => d.toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
export const fmtSlot = (d: Date) => `${d.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" })}, ${d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "UTC" })} UTC`;

/** "5 minutes ago", "3 hours ago", "2 days ago". */
export function ago(iso: string | undefined, now = Date.now()): string {
  if (!iso) return "never";
  const s = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (s < 90) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} minutes ago`;
  if (s < DAY / 1000) return `${Math.round(s / 3600)} hours ago`;
  const d = Math.round(s / (DAY / 1000));
  return `${d} day${d === 1 ? "" : "s"} ago`;
}

/** Latest monthly mean and the same month a year earlier, or null if either is missing. */
export function yearOnYear(monthly: MonthlyPoint[]): { now: MonthlyPoint; before: MonthlyPoint; change: number } | null {
  const now = monthly[monthly.length - 1];
  if (!now) return null;
  const y = Number(now.d.slice(0, 4)) - 1;
  const before = monthly.find((m) => m.d === `${y}${now.d.slice(4)}`);
  return before ? { now, before, change: now.avg - before.avg } : null;
}

/** The most recent reading that has an "actual" value (the newest slots are forecast only). */
export function latestActual(points: GridPoint[]): GridPoint | null {
  for (let i = points.length - 1; i >= 0; i--) if (points[i].actual != null) return points[i];
  return null;
}
