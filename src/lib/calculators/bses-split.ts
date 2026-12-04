/**
 * Delhi BSES (BRPL / BYPL) submeter bill splitter — divides ONE domestic
 * electricity bill between two households that each have a submeter.
 *
 * Inputs are just the bill amount and the two submeter readings. Delhi's
 * 200-unit subsidy is shared equally, so each house gets its first 100
 * units free and the whole bill is split by units above 100 — a house
 * within its 100 units pays ₹0. If neither house is above 100 (the meter
 * is within the free 200) any amount still on the bill is split by units
 * used.
 *
 * Party A's amount is whole rupees; Party B takes `bill − A`, so the two
 * shares always add up to the bill exactly.
 */

/** Units each household gets free under the shared 200-unit subsidy. */
export const FREE_UNITS_PER_HOUSE = 100;

export type BsesSplitInput = {
  /** Current-month bill amount (no arrears / late fees). */
  billAmount: number;
  unitsA: number;
  unitsB: number;
};

export type PartyShare = {
  units: number;
  /** Units charged after the free 100 (floored at 0). */
  chargedUnits: number;
  total: number;
};

/**
 *  - "free"  neither house is above 100 units → split by units used
 *  - "quota" bill split by units above 100
 */
export type SplitCase = "free" | "quota";

export type BsesSplitResult = {
  billAmount: number;
  totalUnits: number;
  case: SplitCase;
  a: PartyShare;
  b: PartyShare;
};

function clean(n: number | null | undefined): number {
  return typeof n === "number" && Number.isFinite(n) && n > 0 ? n : 0;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/** weightA ÷ (weightA + weightB), or ½ when both are 0. */
function ratio(weightA: number, weightB: number): number {
  return weightA + weightB > 0 ? weightA / (weightA + weightB) : 0.5;
}

export function calculateBsesSplit(input: BsesSplitInput): BsesSplitResult {
  const billAmount = clean(input.billAmount);
  const unitsA = clean(input.unitsA);
  const unitsB = clean(input.unitsB);
  const chargedA = Math.max(0, unitsA - FREE_UNITS_PER_HOUSE);
  const chargedB = Math.max(0, unitsB - FREE_UNITS_PER_HOUSE);
  const quota = chargedA + chargedB > 0;
  const shareA = quota ? ratio(chargedA, chargedB) : ratio(unitsA, unitsB);
  // A pays the whole bill when B owes nothing — no paise left over on B.
  const totalA = shareA >= 1 ? billAmount : Math.min(billAmount, Math.round(billAmount * shareA));

  return {
    billAmount,
    totalUnits: unitsA + unitsB,
    case: quota ? "quota" : "free",
    a: { units: unitsA, chargedUnits: chargedA, total: totalA },
    b: { units: unitsB, chargedUnits: chargedB, total: round2(billAmount - totalA) },
  };
}

/**
 * The other house's reading when the main meter total is known:
 * total − this house, floored at 0, rounded to 2 decimals. "" when either
 * value is blank so the field clears instead of showing a wrong number.
 */
export function otherHouseUnits(total: string, thisHouse: string): string {
  if (total.trim() === "" || thisHouse.trim() === "") return "";
  const t = Number(total);
  const u = Number(thisHouse);
  if (!Number.isFinite(t) || !Number.isFinite(u)) return "";
  return String(round2(Math.max(0, t - u)));
}

/** Each house's reading before either submeter is entered: total ÷ 2. */
export function halfUnits(total: string): string {
  if (total.trim() === "") return "";
  const t = Number(total);
  return Number.isFinite(t) && t > 0 ? String(round2(t / 2)) : "";
}

/* -------------------------------------------------------------------------- */
/* Share text + URL state                                                      */
/* -------------------------------------------------------------------------- */

/** Whole rupees with Indian grouping, paise only when present. Plain-text safe. */
export function rupees(n: number): string {
  const hasPaise = Math.abs(n - Math.round(n)) > 0.005;
  return (
    "₹" +
    n.toLocaleString("en-IN", {
      minimumFractionDigits: hasPaise ? 2 : 0,
      maximumFractionDigits: hasPaise ? 2 : 0,
    })
  );
}

/** One-line plain-text explanation — shared by the page, text, PDF and image. */
export function explainSplit(r: BsesSplitResult): string {
  if (r.case === "free") {
    return r.billAmount > 0
      ? `Both houses are within their ${FREE_UNITS_PER_HOUSE} free units, so the bill is split by units used.`
      : `Both houses are within their ${FREE_UNITS_PER_HOUSE} free units — nothing to pay.`;
  }
  return `First ${FREE_UNITS_PER_HOUSE} units of each house are free. The bill is split only by units above ${FREE_UNITS_PER_HOUSE}.`;
}

export type BsesShareInput = {
  result: BsesSplitResult;
  nameA: string;
  nameB: string;
  /** Prefilled calculator link so the other side can check the math. */
  link?: string;
};

/**
 * Polite WhatsApp-ready breakdown. Uses WhatsApp *bold*; reads fine as
 * plain text when copied elsewhere.
 */
export function buildShareText({ result: r, nameA, nameB, link }: BsesShareInput): string {
  const line = (name: string, p: PartyShare) =>
    r.case === "quota"
      ? `✅ *${name}: ${rupees(p.total)}* (${p.units} units, ${p.chargedUnits} charged)`
      : `✅ *${name}: ${rupees(p.total)}* (${p.units} units)`;
  const lines = [
    `Hi 🙏 here's the electricity bill split:`,
    "",
    `🧾 BSES bill: *${rupees(r.billAmount)}*`,
    explainSplit(r),
    "",
    line(nameA, r.a),
    line(nameB, r.b),
  ];
  if (link) lines.push("", `Check the math: ${link}`);
  return lines.join("\n");
}

export type BsesUrlState = {
  bill?: number;
  /**
   * Main meter total units, only when typed by the user (an estimate isn't
   * stored — it follows the bill amount). Key "total"; the old "units" key
   * held an example value and is ignored.
   */
  total?: number;
  a?: number;
  b?: number;
  /** The house whose reading was typed; the other is total − it. */
  pinned?: "a" | "b";
  nameA?: string;
  nameB?: string;
};

const NUM_KEYS = ["bill", "total", "a", "b"] as const;

export function toSearchParams(s: BsesUrlState): URLSearchParams {
  const p = new URLSearchParams();
  for (const k of NUM_KEYS) {
    const v = s[k];
    if (typeof v === "number" && Number.isFinite(v)) p.set(k, String(v));
  }
  if (s.pinned) p.set("p", s.pinned);
  if (s.nameA) p.set("na", s.nameA);
  if (s.nameB) p.set("nb", s.nameB);
  return p;
}

export function fromSearchParams(p: URLSearchParams): BsesUrlState {
  const out: BsesUrlState = {};
  for (const k of NUM_KEYS) {
    const raw = p.get(k);
    if (raw === null || raw === "") continue;
    const n = Number(raw);
    if (Number.isFinite(n) && n >= 0) out[k] = n;
  }
  const pinned = p.get("p");
  if (pinned === "a" || pinned === "b") out.pinned = pinned;
  const na = p.get("na");
  const nb = p.get("nb");
  if (na) out.nameA = na.slice(0, 30);
  if (nb) out.nameB = nb.slice(0, 30);
  return out;
}
