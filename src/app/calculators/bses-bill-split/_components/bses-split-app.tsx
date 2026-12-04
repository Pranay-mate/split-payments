"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Check, Copy, FileDown, ImageDown, MessageCircle } from "lucide-react";
import {
  buildShareText,
  calculateBsesSplit,
  explainSplit,
  fromSearchParams,
  halfUnits,
  otherHouseUnits,
  toSearchParams,
  type PartyShare,
} from "@/lib/calculators/bses-split";
import { estimateUnits } from "@/lib/calculators/bses-tariff";
import { formatINR } from "@/lib/format";
import { SITE } from "@/lib/site";
import { downloadPdf, shareOrDownloadImage } from "./bses-export";

const PATH = "/calculators/bses-bill-split";
const NAMES_KEY = "easysplits:bses-names";

function str(n: number | undefined): string {
  return typeof n === "number" && Number.isFinite(n) ? String(n) : "";
}

/** Total units estimated from the bill amount, or "" when it can't be. */
function estimateTotal(bill: string): string {
  const amount = Number(bill);
  if (!(amount > 0)) return "";
  const est = estimateUnits({ amount });
  return est.kind === "match" || est.kind === "above" ? String(est.units) : "";
}

const START_BILL = "2400";
const START_TOTAL = estimateTotal(START_BILL);

export function BsesSplitApp() {
  const [bill, setBill] = useState(START_BILL);
  const [totalUnits, setTotalUnits] = useState(START_TOTAL);
  /** True while total units follows the bill amount (not typed by the user). */
  const [totalAuto, setTotalAuto] = useState(true);
  const [nameA, setNameA] = useState("");
  const [nameB, setNameB] = useState("");
  const [unitsA, setUnitsA] = useState(halfUnits(START_TOTAL));
  const [unitsB, setUnitsB] = useState(halfUnits(START_TOTAL));
  /** House whose reading was typed; null = both are total ÷ 2. */
  const [pinned, setPinned] = useState<"a" | "b" | null>(null);
  const [hydrated, setHydrated] = useState(false);
  const [flash, setFlash] = useState<string | null>(null);

  // Prefill from a shared link; otherwise remember the names.
  useEffect(() => {
    const s = fromSearchParams(new URLSearchParams(window.location.search));
    /* eslint-disable react-hooks/set-state-in-effect -- one-time hydration from URL/localStorage */
    const billV = s.bill !== undefined ? str(s.bill) : START_BILL;
    const typedTotal = s.total !== undefined;
    const totalV = typedTotal ? str(s.total) : estimateTotal(billV);
    setBill(billV);
    setTotalUnits(totalV);
    setTotalAuto(!typedTotal);
    setPinned(s.pinned ?? null);
    // Re-derive from the typed house so the readings always add up.
    if (totalV !== "" && s.pinned === "a" && s.a !== undefined) {
      setUnitsA(str(s.a));
      setUnitsB(otherHouseUnits(totalV, str(s.a)));
    } else if (totalV !== "" && s.pinned === "b" && s.b !== undefined) {
      setUnitsB(str(s.b));
      setUnitsA(otherHouseUnits(totalV, str(s.b)));
    } else if (totalV !== "") {
      setPinned(null);
      setUnitsA(halfUnits(totalV));
      setUnitsB(halfUnits(totalV));
    } else {
      if (s.a !== undefined) setUnitsA(str(s.a));
      if (s.b !== undefined) setUnitsB(str(s.b));
    }
    let names: { a?: string; b?: string } = {};
    try {
      names = JSON.parse(localStorage.getItem(NAMES_KEY) ?? "{}") as typeof names;
    } catch {
      // storage blocked — defaults are fine
    }
    const a = s.nameA ?? names.a;
    const b = s.nameB ?? names.b;
    if (a) setNameA(a);
    if (b) setNameB(b);
    setHydrated(true);
    /* eslint-enable react-hooks/set-state-in-effect */
  }, []);

  const urlParams = useMemo(
    () =>
      toSearchParams({
        bill: Number(bill),
        total: totalAuto || totalUnits.trim() === "" ? undefined : Number(totalUnits),
        a: Number(unitsA),
        b: Number(unitsB),
        pinned: pinned ?? undefined,
        nameA: nameA.trim(),
        nameB: nameB.trim(),
      }).toString(),
    [bill, totalUnits, totalAuto, unitsA, unitsB, pinned, nameA, nameB],
  );

  // Keep the address bar shareable; remember names for next month.
  useEffect(() => {
    if (!hydrated) return;
    window.history.replaceState(null, "", `${PATH}?${urlParams}`);
    try {
      localStorage.setItem(NAMES_KEY, JSON.stringify({ a: nameA.trim(), b: nameB.trim() }));
    } catch {
      // ignore
    }
  }, [hydrated, urlParams, nameA, nameB]);

  const result = useMemo(
    () => calculateBsesSplit({ billAmount: Number(bill), unitsA: Number(unitsA), unitsB: Number(unitsB) }),
    [bill, unitsA, unitsB],
  );

  const labelA = nameA.trim() || "House 1";
  const labelB = nameB.trim() || "House 2";
  const exportInput = { result, nameA: labelA, nameB: labelB };
  const shareText = buildShareText({ ...exportInput, link: `${SITE.url}${PATH}?${urlParams}` });

  // With a total, typing one house's reading fills in the other.
  // A new total keeps the typed house and recomputes the other; with
  // nothing typed yet both houses get half.
  const applyTotal = (v: string) => {
    setTotalUnits(v);
    if (v.trim() === "") return;
    if (pinned === "a") setUnitsB(otherHouseUnits(v, unitsA));
    else if (pinned === "b") setUnitsA(otherHouseUnits(v, unitsB));
    else {
      setUnitsA(halfUnits(v));
      setUnitsB(halfUnits(v));
    }
  };
  // Typing (or clearing) the box stops it following the bill amount.
  const changeTotal = (v: string) => {
    setTotalAuto(false);
    applyTotal(v);
  };
  const changeBill = (v: string) => {
    setBill(v);
    if (totalAuto) applyTotal(estimateTotal(v));
  };
  const useEstimate = () => {
    setTotalAuto(true);
    applyTotal(estimateTotal(bill));
  };
  const changeUnitsA = (v: string) => {
    setPinned("a");
    setUnitsA(v);
    if (totalUnits.trim() !== "") setUnitsB(otherHouseUnits(totalUnits, v));
  };
  const changeUnitsB = (v: string) => {
    setPinned("b");
    setUnitsB(v);
    if (totalUnits.trim() !== "") setUnitsA(otherHouseUnits(totalUnits, v));
  };
  const overTotal = totalUnits.trim() !== "" && Number(unitsA) + Number(unitsB) > Number(totalUnits);

  const notify = (msg: string) => {
    setFlash(msg);
    window.setTimeout(() => setFlash(null), 2200);
  };

  return (
    <div className="mx-auto max-w-xl space-y-4">
      <section className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="grid grid-cols-2 gap-3">
          <BillField id="bill" label="Total bill amount" prefix="₹" value={bill} onChange={changeBill} />
          <BillField
            id="total-units"
            label="Total units"
            suffix="units"
            placeholder="From bill"
            value={totalUnits}
            onChange={changeTotal}
          />
        </div>

        <p className="-mt-2 text-xs text-slate-500 dark:text-slate-400">
          {totalAuto ? (
            totalUnits !== "" ? (
              <>
                Total units estimated from the bill. Type the real &quot;Total Units&quot; from the bill for an exact split.
              </>
            ) : Number(bill) > 0 ? (
              <>Can&apos;t estimate units from this amount — type &quot;Total Units&quot; from the bill.</>
            ) : (
              <>Enter the bill amount, or type &quot;Total Units&quot; from the bill.</>
            )
          ) : (
            <>
              {totalUnits === "" ? <>Type &quot;Total Units&quot; from the bill, or</> : <>Using the units you typed.</>}{" "}
              <button
                type="button"
                onClick={useEstimate}
                className="font-medium text-emerald-700 underline-offset-2 hover:underline dark:text-emerald-400"
              >
                estimate from bill
              </button>
            </>
          )}
        </p>

        <HouseRow dot="bg-emerald-500" index={1} name={nameA} onName={setNameA} units={unitsA} onUnits={changeUnitsA} />
        <HouseRow dot="bg-blue-500" index={2} name={nameB} onName={setNameB} units={unitsB} onUnits={changeUnitsB} />
        {pinned === null && totalUnits !== "" && (
          <p className="-mt-2 text-xs text-slate-500 dark:text-slate-400">
            Split equally for now — enter either submeter reading and the other house updates.
          </p>
        )}
        {overTotal && (
          <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
            The two readings are more than the total units. Check the numbers.
          </p>
        )}
      </section>

      <div className="grid grid-cols-2 gap-3">
        <AmountCard
          card="border-emerald-200 bg-emerald-50 dark:border-emerald-900/60 dark:bg-emerald-950/40"
          amountColor="text-emerald-700 dark:text-emerald-300"
          name={labelA}
          share={result.a}
          showCharged={result.case === "quota"}
        />
        <AmountCard
          card="border-blue-200 bg-blue-50 dark:border-blue-900/60 dark:bg-blue-950/40"
          amountColor="text-blue-700 dark:text-blue-300"
          name={labelB}
          share={result.b}
          showCharged={result.case === "quota"}
        />
      </div>

      <p className="px-1 text-sm text-slate-600 dark:text-slate-400">
        {explainSplit(result)} Total {result.totalUnits} units.
      </p>

      <section className="space-y-2">
        <a
          href={`https://wa.me/?text=${encodeURIComponent(shareText)}`}
          target="_blank"
          rel="noopener noreferrer"
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#25D366] px-4 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-[#1ebe5a]"
        >
          <MessageCircle className="h-4 w-4" aria-hidden /> Share on WhatsApp
        </a>
        <div className="grid grid-cols-3 gap-2">
          <ActionButton
            icon={<Copy className="h-4 w-4" aria-hidden />}
            label="Copy"
            onClick={() =>
              navigator.clipboard
                .writeText(shareText)
                .then(() => notify("Copied"))
                .catch(() => notify("Couldn't copy"))
            }
          />
          <ActionButton
            icon={<ImageDown className="h-4 w-4" aria-hidden />}
            label="Image"
            onClick={() =>
              shareOrDownloadImage(exportInput)
                .then((how) => how === "downloaded" && notify("Image saved"))
                .catch(() => notify("Couldn't create the image"))
            }
          />
          <ActionButton
            icon={<FileDown className="h-4 w-4" aria-hidden />}
            label="PDF"
            onClick={() =>
              downloadPdf(exportInput)
                .then(() => notify("PDF saved"))
                .catch(() => notify("Couldn't create the PDF"))
            }
          />
        </div>
      </section>

      <div
        role="status"
        aria-live="polite"
        className={`pointer-events-none fixed inset-x-0 bottom-20 z-50 flex justify-center px-4 transition lg:bottom-8 ${
          flash ? "opacity-100" : "opacity-0"
        }`}
      >
        {flash && (
          <span className="inline-flex items-center gap-2 rounded-full bg-slate-900 px-4 py-2 text-sm text-white shadow-lg dark:bg-white dark:text-slate-900">
            <Check className="h-4 w-4" aria-hidden /> {flash}
          </span>
        )}
      </div>
    </div>
  );
}

function BillField({
  id,
  label,
  value,
  onChange,
  prefix,
  suffix,
  placeholder,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (s: string) => void;
  prefix?: string;
  suffix?: string;
  placeholder?: string;
}) {
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="block text-sm font-medium">
        {label}
      </label>
      <div className="mt-2 flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2.5 focus-within:border-emerald-500 dark:border-slate-700 dark:bg-slate-900">
        {prefix && <span className="text-slate-500 dark:text-slate-400">{prefix}</span>}
        <input
          id={id}
          type="number"
          inputMode="decimal"
          min={0}
          value={value}
          placeholder={placeholder}
          onChange={(e) => onChange(e.target.value)}
          className="w-full min-w-0 bg-transparent text-lg font-medium outline-none tabular-nums placeholder:text-sm placeholder:font-normal"
        />
        {suffix && <span className="text-xs text-slate-500 dark:text-slate-400">{suffix}</span>}
      </div>
    </div>
  );
}

function HouseRow({
  dot,
  index,
  name,
  onName,
  units,
  onUnits,
}: {
  dot: string;
  index: number;
  name: string;
  onName: (s: string) => void;
  units: string;
  onUnits: (s: string) => void;
}) {
  return (
    <fieldset>
      <legend className="flex items-center gap-2 text-sm font-medium">
        <span className={`h-2 w-2 rounded-full ${dot}`} aria-hidden />
        House {index}
      </legend>
      <div className="mt-2 grid grid-cols-[1fr_8.5rem] gap-2">
        <label htmlFor={`name-${index}`} className="sr-only">
          House {index} owner name
        </label>
        <input
          id={`name-${index}`}
          value={name}
          maxLength={30}
          placeholder="Owner name"
          onChange={(e) => onName(e.target.value)}
          className="min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-2 text-base outline-none focus:border-emerald-500 dark:border-slate-700 dark:bg-slate-900"
        />
        <label htmlFor={`units-${index}`} className="sr-only">
          House {index} submeter reading (units)
        </label>
        <div className="flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 focus-within:border-emerald-500 dark:border-slate-700 dark:bg-slate-900">
          <input
            id={`units-${index}`}
            type="number"
            inputMode="decimal"
            min={0}
            value={units}
            onChange={(e) => onUnits(e.target.value)}
            className="w-full min-w-0 bg-transparent text-right text-base outline-none tabular-nums"
          />
          <span className="text-xs text-slate-500 dark:text-slate-400">units</span>
        </div>
      </div>
    </fieldset>
  );
}

function AmountCard({
  card,
  amountColor,
  name,
  share,
  showCharged,
}: {
  card: string;
  amountColor: string;
  name: string;
  share: PartyShare;
  showCharged: boolean;
}) {
  return (
    <div className={`min-w-0 rounded-2xl border p-4 sm:p-5 ${card}`}>
      <p className="truncate text-sm font-medium text-slate-700 dark:text-slate-300">{name}</p>
      <p className={`mt-1 truncate text-3xl font-semibold tracking-tight tabular-nums sm:text-4xl ${amountColor}`}>
        {formatINR(share.total, 0)}
      </p>
      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
        {share.units} units{showCharged && ` · ${share.chargedUnits} charged`}
      </p>
    </div>
  );
}

function ActionButton({ icon, label, onClick }: { icon: ReactNode; label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
    >
      {icon}
      {label}
    </button>
  );
}
