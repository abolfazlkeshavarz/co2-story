// Typed loaders for the JSON files produced by preprocessing/build_dataset.py.
// All files live in web/public/data and are fetched lazily, once.

export interface SourceRecord {
  file: string; title: string; url: string; home: string; licence: string; origin: string;
  bytes: number; sha256: string; retrieved: string;
}
export interface Quality {
  raw_rows: number;
  interpolated_cells: Record<string, number>;
  missing_cells: Record<string, number>;
  countries_in_panel: number;
  countries_skipped_no_un_region: string[];
  countries_without_any_gdp: number;
  countries_with_consumption_data: number;
  total_cells_per_field: number;
}
export interface Meta {
  title: string; last_year: number; gdp_last_year: number; world_from: number;
  panel_from: number; traj_from: number; traj_min_pop: number; max_interpolated_gap_years: number;
  sources: SourceRecord[]; quality: Quality;
}
export interface WorldRow { year: number; fossil: number | null; luc: number | null; cumulative: number | null; population: number | null; }
export interface World { unit: string; rows: WorldRow[]; }
export interface GroupSeries { key: string; name: string; annual: number[]; cumulative: number[]; }
export interface Groups { unit: string; years: number[]; series: GroupSeries[]; }
export type FieldKey = "pop" | "co2pc" | "gdppc" | "conspc" | "co2" | "cons";
export interface CountryMeta { n: string; r: string; sr: string; id: number | null; }
export interface Panel {
  years: number[];
  fields: Record<FieldKey, string>;
  countries: Record<string, CountryMeta>;
  data: Record<string, Record<FieldKey, (number | null)[]>>;
}
export interface Trajectories { years: number[]; series: Record<string, (number | null)[]>; }
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Insights = Record<string, any>;

const cache = new Map<string, Promise<unknown>>();

export function loadJson<T>(name: string): Promise<T> {
  let promise = cache.get(name) as Promise<T> | undefined;
  if (!promise) {
    promise = fetch(`${import.meta.env.BASE_URL}data/${name}.json`).then((res) => {
      if (!res.ok) throw new Error(`Could not load ${name}.json (HTTP ${res.status})`);
      return res.json() as Promise<T>;
    });
    cache.set(name, promise);
    // let a failed load be retried
    promise.catch(() => cache.delete(name));
  }
  return promise;
}

/** Read a dotted path such as "shares.United States.cumulative_share". */
export function getPath(obj: unknown, path: string): unknown {
  let cur: unknown = obj;
  for (const part of path.split(".")) {
    if (cur == null || typeof cur !== "object") return undefined;
    cur = (cur as Record<string, unknown>)[part];
  }
  return cur;
}
