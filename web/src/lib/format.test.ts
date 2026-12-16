import { describe, expect, it } from "vitest";
import { fmtGt, fmtMoneyShort, fmtPop, fmtSig2 } from "./format";
import { getPath } from "./data";

describe("format", () => {
  it("converts Mt to Gt", () => expect(fmtGt(38647.414)).toBe("38.6"));
  it("rounds to two significant figures", () => {
    expect(fmtSig2(355.5)).toBe("360");
    expect(fmtSig2(12.4)).toBe("12");
  });
  it("formats money and population compactly", () => {
    expect(fmtMoneyShort(12000)).toBe("$12k");
    expect(fmtMoneyShort(500)).toBe("$500");
    expect(fmtPop(1_419_321_284)).toBe("1.42 bn");
    expect(fmtPop(5_400_000)).toBe("5.4 m");
  });
});

describe("getPath", () => {
  const obj = { a: { "United States": { x: 5 } } };
  it("walks dotted paths, including keys with spaces", () => {
    expect(getPath(obj, "a.United States.x")).toBe(5);
  });
  it("returns undefined for missing paths", () => expect(getPath(obj, "a.b.c")).toBeUndefined());
});
