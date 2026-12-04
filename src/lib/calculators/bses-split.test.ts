import { describe, it, expect } from "vitest";
import {
  buildShareText,
  calculateBsesSplit,
  explainSplit,
  fromSearchParams,
  halfUnits,
  otherHouseUnits,
  rupees,
  toSearchParams,
} from "./bses-split";

describe("calculateBsesSplit", () => {
  it("is ₹0 each when both houses are within 100 units and the bill is ₹0", () => {
    const r = calculateBsesSplit({ billAmount: 0, unitsA: 80, unitsB: 95 });
    expect(r.case).toBe("free");
    expect(r.a.total).toBe(0);
    expect(r.b.total).toBe(0);
  });

  it("splits any amount on a bill with both houses under 100 by units used", () => {
    const r = calculateBsesSplit({ billAmount: 90, unitsA: 30, unitsB: 60 });
    expect(r.a.total).toBe(30);
    expect(r.b.total).toBe(60);
  });

  it("charges ₹0 to a house within its 100 free units", () => {
    const r = calculateBsesSplit({ billAmount: 1170, unitsA: 75, unitsB: 240 });
    expect(r.case).toBe("quota");
    expect(r.a.chargedUnits).toBe(0);
    expect(r.a.total).toBe(0);
    expect(r.b.total).toBe(1170);
  });

  it("splits the whole bill by units above 100", () => {
    const r = calculateBsesSplit({ billAmount: 2400, unitsA: 180, unitsB: 240 });
    expect(r.totalUnits).toBe(420);
    expect(r.a.chargedUnits).toBe(80);
    expect(r.b.chargedUnits).toBe(140);
    expect(r.a.total).toBe(873); // 2400 × 80/220
    expect(r.b.total).toBe(1527);
  });

  it("charges ₹0 at exactly 100 units", () => {
    const r = calculateBsesSplit({ billAmount: 500, unitsA: 100, unitsB: 150 });
    expect(r.a.total).toBe(0);
    expect(r.b.total).toBe(500);
  });

  it("always adds up to the bill exactly", () => {
    for (let i = 0; i < 300; i++) {
      const r = calculateBsesSplit({
        billAmount: Math.round(Math.random() * 900000) / 100,
        unitsA: Math.floor(Math.random() * 600),
        unitsB: Math.floor(Math.random() * 600),
      });
      expect(Math.abs(r.a.total + r.b.total - r.billAmount)).toBeLessThan(0.006);
      expect(r.a.total).toBeGreaterThanOrEqual(0);
      expect(r.b.total).toBeGreaterThanOrEqual(0);
      if (r.case === "quota" && r.a.chargedUnits === 0) expect(r.a.total).toBe(0);
      if (r.case === "quota" && r.b.chargedUnits === 0) expect(r.b.total).toBe(0);
    }
  });

  it("ignores negative and NaN inputs", () => {
    const r = calculateBsesSplit({ billAmount: -50, unitsA: Number.NaN, unitsB: -3 });
    expect(r.billAmount).toBe(0);
    expect(r.a.total).toBe(0);
    expect(r.b.total).toBe(0);
  });
});

describe("share text", () => {
  const result = calculateBsesSplit({ billAmount: 2400, unitsA: 180, unitsB: 240 });

  it("shows the bill, the rule and both amounts", () => {
    const text = buildShareText({ result, nameA: "Sharma ji", nameB: "Gupta ji" });
    expect(text).toContain("BSES bill: *₹2,400*");
    expect(text).toContain(explainSplit(result));
    expect(text).toContain("*Sharma ji: ₹873* (180 units, 80 charged)");
    expect(text).toContain("*Gupta ji: ₹1,527* (240 units, 140 charged)");
  });

  it("adds the link when given", () => {
    const text = buildShareText({ result, nameA: "A", nameB: "B", link: "https://easysplits.in/x" });
    expect(text).toContain("Check the math: https://easysplits.in/x");
  });

  it("formats rupees with Indian grouping", () => {
    expect(rupees(123456)).toBe("₹1,23,456");
    expect(rupees(99.5)).toBe("₹99.50");
  });
});

describe("URL state", () => {
  it("round-trips through search params", () => {
    const state = { bill: 2400, total: 420, a: 180, b: 240, pinned: "b" as const, nameA: "Sharma ji", nameB: "Gupta ji" };
    expect(fromSearchParams(toSearchParams(state))).toEqual(state);
  });

  it("ignores the old units key", () => {
    expect(fromSearchParams(new URLSearchParams("bill=4850&units=420&a=180"))).toEqual({ bill: 4850, a: 180 });
  });

  it("drops junk values", () => {
    expect(fromSearchParams(new URLSearchParams("bill=abc&b=-5&a=75"))).toEqual({ a: 75 });
  });
});

describe("otherHouseUnits", () => {
  it("is total minus this house", () => {
    expect(otherHouseUnits("315", "75")).toBe("240");
    expect(otherHouseUnits("100.5", "40.25")).toBe("60.25");
  });

  it("never goes below 0", () => {
    expect(otherHouseUnits("100", "150")).toBe("0");
  });

  it("is blank when either value is blank or junk", () => {
    expect(otherHouseUnits("", "75")).toBe("");
    expect(otherHouseUnits("315", "")).toBe("");
    expect(otherHouseUnits("abc", "75")).toBe("");
  });
});

describe("halfUnits", () => {
  it("splits the total into two exact halves", () => {
    expect(halfUnits("420")).toBe("210");
    expect(halfUnits("315")).toBe("157.5");
  });

  it("is blank for a blank or invalid total", () => {
    expect(halfUnits("")).toBe("");
    expect(halfUnits("abc")).toBe("");
    expect(halfUnits("0")).toBe("");
  });
});
