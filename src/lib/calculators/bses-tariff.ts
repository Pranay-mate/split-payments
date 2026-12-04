/**
 * Delhi domestic (LT-I) tariff model for BSES (BRPL / BYPL), used to
 * estimate how many units a bill amount corresponds to when the main meter
 * total isn't known.
 *
 * Forward: units → estimated bill (telescopic slabs + fixed charges by
 * sanctioned load + PPAC + 8% surcharge + 7% pension trust surcharge + 5%
 * electricity tax − GNCTD subsidy). Inverse: bill amount → units, by binary
 * search on the forward model, which never goes down as units go up.
 *
 * Line rules checked against a real BRPL bill (Jun-2026, 883 units, total
 * ₹6,334.74 — see the test): FPPAS, 8% surcharge and 7% pension surcharge
 * are charged on energy + fixed; the 5% electricity tax is on energy +
 * FPPAS on energy + 8% surcharge on energy. Slab limits and fixed charges
 * stretch with the billing period ("1.02 Mth(s)" on a 31-day bill).
 *
 * Still an ESTIMATE: sanctioned load and FPPAS vary per connection, and the
 * 201–400 subsidy is taken as 50% of the bill, capped at ₹800. FPPAS
 * changes every few months — update ppacPct from the BSES site.
 */

export const BSES_TARIFF = {
  /** ₹/unit, telescopic: each band charged at its own rate. */
  slabs: [
    { upTo: 200, rate: 3 },
    { upTo: 400, rate: 4.5 },
    { upTo: 800, rate: 6.5 },
    { upTo: 1200, rate: 7 },
    { upTo: Number.POSITIVE_INFINITY, rate: 8 },
  ],
  /** ₹/kW/month — the bracket's rate applies to the whole sanctioned load. */
  fixedPerKw: [
    { upTo: 2, rate: 20 },
    { upTo: 5, rate: 50 },
    { upTo: 15, rate: 100 },
    { upTo: 25, rate: 200 },
    { upTo: Number.POSITIVE_INFINITY, rate: 250 },
  ],
  surchargePct: 8,
  pensionPct: 7,
  electricityTaxPct: 5,
  /** BRPL FPPAS per DERC order dated 10.11.2026 (BYPL: 17.43%). */
  ppacPct: 17.94,
  subsidy: { freeUpTo: 200, halfUpTo: 400, halfCap: 800 },
  /**
   * Sanctioned load the estimate assumes. 1 kW fits the owner's connection:
   * against 4 real bills (Aug–Nov 2026) it lands within 30 units on 3 of 4,
   * where 3 kW was 10–89 units low. See the test.
   */
  defaultLoadKw: 1,
} as const;

export type BillEstimateInput = {
  units: number;
  /** Sanctioned load in kW. */
  loadKw?: number;
  ppacPct?: number;
  subsidy?: boolean;
  /** Billing period in months (bill shows e.g. "1.02 Mth(s)"). Default 1. */
  months?: number;
};

export type BillBreakdown = {
  units: number;
  energy: number;
  fixed: number;
  ppac: number;
  surcharge: number;
  pension: number;
  tax: number;
  /** Bill before subsidy. */
  gross: number;
  subsidy: number;
  /** What the consumer pays. */
  net: number;
};

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function pos(n: number): number {
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/** Telescopic energy charge; slab limits scale with the billing period. */
export function energyCharge(units: number, months = 1): number {
  let remaining = pos(units);
  let prev = 0;
  let total = 0;
  for (const { upTo, rate } of BSES_TARIFF.slabs) {
    const limit = upTo * months;
    const band = Math.min(remaining, limit - prev);
    total += band * rate;
    remaining -= band;
    prev = limit;
    if (remaining <= 0) break;
  }
  return total;
}

export function fixedCharge(loadKw: number, months = 1): number {
  const kw = pos(loadKw);
  const bracket = BSES_TARIFF.fixedPerKw.find((b) => kw <= b.upTo) ?? BSES_TARIFF.fixedPerKw[0];
  return kw * bracket.rate * months;
}

export function estimateBill(input: BillEstimateInput): BillBreakdown {
  const units = pos(input.units);
  const months = input.months && input.months > 0 ? input.months : 1;
  const energy = energyCharge(units, months);
  const fixed = fixedCharge(input.loadKw ?? BSES_TARIFF.defaultLoadKw, months);
  const base = energy + fixed;
  const ppacRate = pos(input.ppacPct ?? BSES_TARIFF.ppacPct) / 100;
  const surchargeRate = BSES_TARIFF.surchargePct / 100;
  const ppac = base * ppacRate;
  const surcharge = base * surchargeRate;
  const pension = (base * BSES_TARIFF.pensionPct) / 100;
  // Tax base excludes fixed charges and pension surcharge.
  const tax = (energy * (1 + ppacRate + surchargeRate) * BSES_TARIFF.electricityTaxPct) / 100;
  const gross = base + ppac + surcharge + pension + tax;

  const { freeUpTo, halfUpTo, halfCap } = BSES_TARIFF.subsidy;
  const subsidised = input.subsidy ?? true;
  let subsidy = 0;
  if (subsidised && units <= freeUpTo) subsidy = gross;
  else if (subsidised && units <= halfUpTo) subsidy = Math.min(gross / 2, halfCap);

  return {
    units,
    energy: round2(energy),
    fixed: round2(fixed),
    ppac: round2(ppac),
    surcharge: round2(surcharge),
    pension: round2(pension),
    tax: round2(tax),
    gross: round2(gross),
    subsidy: round2(subsidy),
    net: round2(gross - subsidy),
  };
}

/** Highest unit count the search considers. */
const MAX_UNITS = 5000;

/**
 * - "free"   ₹0 with subsidy → anywhere from 0 to 200 units
 * - "match"  a unit count lands close to the amount
 * - "gap"    the amount sits in a jump of the tariff (e.g. ₹1–₹500 with
 *            subsidy: 200 units is ₹0 but 201 units is already ~₹600), or
 *            below the fixed charges alone
 * - "above"  more than MAX_UNITS worth
 */
export type UnitsEstimateKind = "free" | "match" | "gap" | "above";

export type UnitsEstimate = {
  kind: UnitsEstimateKind;
  units: number;
  /** Bill the model gives for `units` — compare with the amount entered. */
  bill: BillBreakdown;
};

export function estimateUnits(input: Omit<BillEstimateInput, "units"> & { amount: number }): UnitsEstimate {
  const amount = pos(input.amount);
  const at = (units: number) => estimateBill({ ...input, units });

  if ((input.subsidy ?? true) && amount < 1) {
    const units = BSES_TARIFF.subsidy.freeUpTo;
    return { kind: "free", units, bill: at(units) };
  }

  const zero = at(0);
  if (amount < zero.net) return { kind: "gap", units: 0, bill: zero };

  let lo = 0;
  let hi = MAX_UNITS;
  if (at(hi).net <= amount) return { kind: "above", units: hi, bill: at(hi) };

  // Largest unit count whose bill is still ≤ amount.
  while (hi - lo > 1) {
    const mid = Math.floor((lo + hi) / 2);
    if (at(mid).net <= amount) lo = mid;
    else hi = mid;
  }
  const below = at(lo);
  const above = at(hi);
  const pick = amount - below.net <= above.net - amount ? below : above;
  // One unit costs at most ~₹12 here; a wider step means a tariff jump.
  const kind: UnitsEstimateKind = above.net - below.net > 15 ? "gap" : "match";
  return { kind, units: pick.units, bill: pick };
}
