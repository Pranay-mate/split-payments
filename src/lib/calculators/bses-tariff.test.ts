import { describe, it, expect } from "vitest";
import { BSES_TARIFF, energyCharge, estimateBill, estimateUnits, fixedCharge } from "./bses-tariff";

describe("energyCharge", () => {
  it("charges each band at its own rate (telescopic)", () => {
    expect(energyCharge(200)).toBe(600);
    expect(energyCharge(300)).toBe(1050); // 200×3 + 100×4.5
    expect(energyCharge(1300)).toBe(7700); // 600 + 900 + 2600 + 2800 + 800
  });

  it("is 0 for no or invalid units", () => {
    expect(energyCharge(0)).toBe(0);
    expect(energyCharge(-5)).toBe(0);
  });
});

describe("fixedCharge", () => {
  it("applies the load bracket's rate to the whole load", () => {
    expect(fixedCharge(2)).toBe(40);
    expect(fixedCharge(3)).toBe(150);
    expect(fixedCharge(6)).toBe(600);
  });
});

describe("estimateBill", () => {
  it("reproduces a real BRPL bill (Jun-2026, 1 kW, 883 units over 1.0245 months)", () => {
    // Bill lines: A 20.48 · B 4646 · FPPAS 680.40 + 2.99 · surcharge 373.32 ·
    // pension 326.65 · tax 284.90 · total 6334.74. Slab bands on the bill
    // are rounded to whole units, so allow a few rupees.
    const b = estimateBill({ units: 883, loadKw: 1, ppacPct: 14.65, subsidy: false, months: 1.0245 });
    expect(b.fixed).toBeCloseTo(20.49, 1);
    expect(Math.abs(b.energy - 4646)).toBeLessThan(3);
    expect(Math.abs(b.surcharge - 373.32)).toBeLessThan(1);
    expect(Math.abs(b.pension - 326.65)).toBeLessThan(1);
    expect(Math.abs(b.tax - 284.9)).toBeLessThan(1);
    expect(Math.abs(b.net - 6334.74)).toBeLessThan(5);
  });

  it("finds the real bill's units back from its total", () => {
    const est = estimateUnits({ amount: 6334.74, loadKw: 1, ppacPct: 14.65, subsidy: false, months: 1.0245 });
    expect(Math.abs(est.units - 883)).toBeLessThanOrEqual(1);
  });

  it("charges surcharges on energy + fixed but tax only on the energy side", () => {
    const b = estimateBill({ units: 200, loadKw: 2, ppacPct: 0, subsidy: false });
    expect(b.energy).toBe(600);
    expect(b.fixed).toBe(40);
    expect(b.surcharge).toBe(51.2);
    expect(b.pension).toBe(44.8);
    expect(b.tax).toBe(32.4); // 5% × (600 + 8% × 600)
  });

  it("is ₹0 up to 200 units with subsidy", () => {
    const b = estimateBill({ units: 200 });
    expect(b.subsidy).toBe(b.gross);
    expect(b.net).toBe(0);
  });

  it("halves the bill between 201 and 400 units", () => {
    const b = estimateBill({ units: 300, loadKw: 3, ppacPct: 0 });
    expect(b.gross).toBe(1436.7); // 1200 + 96 + 84 + 5% × 1050 × 1.08
    expect(b.subsidy).toBe(718.35);
    expect(b.net).toBe(718.35);
  });

  it("caps the half subsidy at ₹800", () => {
    const b = estimateBill({ units: 400 });
    expect(b.subsidy).toBe(BSES_TARIFF.subsidy.halfCap);
  });

  it("gives no subsidy above 400 units", () => {
    expect(estimateBill({ units: 401 }).subsidy).toBe(0);
  });

  it("never goes down as units go up", () => {
    for (const subsidy of [true, false]) {
      for (const loadKw of [1, 3, 7]) {
        let prev = -1;
        for (let u = 0; u <= 1500; u++) {
          const { net } = estimateBill({ units: u, loadKw, subsidy });
          expect(net).toBeGreaterThanOrEqual(prev);
          prev = net;
        }
      }
    }
  });
});

describe("estimateUnits", () => {
  it("recovers the units from the bill the model produced", () => {
    for (const units of [201, 250, 352, 399, 450, 900, 1500]) {
      const est = estimateUnits({ amount: estimateBill({ units }).net });
      expect(est.kind).toBe("match");
      expect(Math.abs(est.units - units)).toBeLessThanOrEqual(1);
    }
  });

  it("works without subsidy too", () => {
    const { net } = estimateBill({ units: 150, subsidy: false });
    expect(estimateUnits({ amount: net, subsidy: false }).units).toBe(150);
  });

  it("says up to 200 units for a ₹0 subsidised bill", () => {
    const est = estimateUnits({ amount: 0 });
    expect(est.kind).toBe("free");
    expect(est.units).toBe(200);
  });

  it("flags amounts that fall in the 200 → 201 unit jump", () => {
    expect(estimateUnits({ amount: 100 }).kind).toBe("gap");
  });

  it("flags amounts below the fixed charges alone", () => {
    const est = estimateUnits({ amount: 10, subsidy: false }); // 1 kW fixed ≈ ₹27 with levies
    expect(est.kind).toBe("gap");
    expect(est.units).toBe(0);
  });

  it("caps very large amounts", () => {
    expect(estimateUnits({ amount: 10_000_000 }).kind).toBe("above");
  });
});

describe("against real BRPL bills (1 kW connection, Aug–Nov 2026)", () => {
  // Units consumed + amount paid from the BSES bill history. Amount payable
  // is rounded to ₹10, and FPPAS moved between ~10% and 17.94% over these
  // months, so allow 10% on the amount.
  const bills = [
    { units: 732, paid: 4850 },
    { units: 498, paid: 2990 },
    { units: 907, paid: 6850 },
    { units: 1013, paid: 7120 },
  ];

  it("models each bill within 10% using the defaults", () => {
    for (const b of bills) {
      const { net } = estimateBill({ units: b.units });
      expect(Math.abs(net - b.paid) / b.paid).toBeLessThan(0.1);
    }
  });

  it("estimates units within 75 of the real reading", () => {
    for (const b of bills) {
      expect(Math.abs(estimateUnits({ amount: b.paid }).units - b.units)).toBeLessThanOrEqual(75);
    }
  });
});
