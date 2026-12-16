import { describe, expect, it } from "vitest";
import { hash01, largestRemainder, perCapita, sumBy } from "./stats";
import type { Panel } from "./data";

const panel: Panel = {
  years: [2000, 2001],
  fields: { pop: "", co2pc: "", gdppc: "", conspc: "", co2: "", cons: "" },
  countries: {
    AAA: { n: "A", r: "Asia", sr: "East", id: 1 },
    BBB: { n: "B", r: "Asia", sr: "East", id: 2 },
    CCC: { n: "C", r: "Africa", sr: "West", id: 3 },
  },
  data: {
    AAA: { pop: [1e6, 1e6], co2pc: [5, 5], gdppc: [1, 1], conspc: [6, 6], co2: [5, 5], cons: [6, 6] },
    BBB: { pop: [3e6, 3e6], co2pc: [1, 1], gdppc: [1, 1], conspc: [null, null], co2: [3, 3], cons: [null, null] },
    CCC: { pop: [2e6, 2e6], co2pc: [1, 1], gdppc: [1, 1], conspc: [1, 1], co2: [2, 2], cons: [2, 2] },
  },
};

describe("largestRemainder", () => {
  it("always adds up to the total", () => {
    for (const shares of [[1, 1, 1], [62.5, 19.3, 12.9, 4.1, 1.2], [0.4, 0.4, 99.2]]) {
      expect(largestRemainder(shares).reduce((a, b) => a + b, 0)).toBe(100);
    }
  });
  it("keeps the order of the sizes", () => {
    const r = largestRemainder([60, 30, 10]);
    expect(r).toEqual([60, 30, 10]);
  });
});

describe("perCapita", () => {
  it("divides group totals by group population, not an average of averages", () => {
    const asia = perCapita(panel, "r", "co2", 2000).get("Asia");
    expect(asia?.value).toBeCloseTo((8 * 1e6) / 4e6); // (5 + 3) Mt over 4 m people = 2 t
    expect(asia?.n).toBe(2);
  });
  it("can restrict to countries that report both accounts", () => {
    const asia = perCapita(panel, "r", "co2", 2000, true).get("Asia");
    expect(asia?.value).toBeCloseTo(5); // only AAA has consumption data
  });
});

describe("sumBy and hash01", () => {
  it("sums a field per region", () => {
    expect(sumBy(panel, "r", "co2", 2001).get("Asia")).toBe(8);
  });
  it("is stable and within [0, 1)", () => {
    expect(hash01("QAT")).toBe(hash01("QAT"));
    expect(hash01("QAT")).toBeGreaterThanOrEqual(0);
    expect(hash01("QAT")).toBeLessThan(1);
  });
});
