/**
 * Browser-only exports for the BSES splitter: a PNG summary card (shareable
 * straight to WhatsApp on phones via the Web Share API) and a one-page PDF.
 */

import { explainSplit, rupees, type BsesSplitResult } from "@/lib/calculators/bses-split";

export type ExportInput = {
  result: BsesSplitResult;
  nameA: string;
  nameB: string;
};

const FILE_BASE = "bses-bill-split";

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Revoke on next tick — Safari needs the URL to still be live when click() fires.
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

function chargedNote(r: BsesSplitResult, units: number, charged: number): string {
  return r.case === "quota" ? `${units} units · ${charged} charged` : `${units} units`;
}

/* ---------------------------------- PNG ---------------------------------- */

const W = 1080;
const PAD = 72;
const FONT = `system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;

function wrap(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const w of text.split(" ")) {
    const next = line ? `${line} ${w}` : w;
    if (ctx.measureText(next).width > maxWidth && line) {
      lines.push(line);
      line = w;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Draws the summary card. Two passes: measure height, then paint. */
function drawCard({ result: r, nameA, nameB }: ExportInput, canvas: HTMLCanvasElement): void {
  const inner = W - PAD * 2;

  const paint = (ctx: CanvasRenderingContext2D, draw: boolean): number => {
    let y = PAD;
    const text = (s: string, size: number, weight: number, color: string, x = PAD) => {
      ctx.font = `${weight} ${size}px ${FONT}`;
      ctx.fillStyle = color;
      if (draw) ctx.fillText(s, x, y);
    };

    ctx.textBaseline = "top";
    text("⚡ BSES bill split", 30, 600, "#059669");
    y += 52;
    text(`${rupees(r.billAmount)} · ${r.totalUnits} units`, 52, 700, "#0f172a");
    y += 100;

    const gap = 24;
    const tileW = (inner - gap) / 2;
    const tileH = 190;
    const tiles: [string, number, string, string, string][] = [
      [nameA, r.a.total, chargedNote(r, r.a.units, r.a.chargedUnits), "#ecfdf5", "#047857"],
      [nameB, r.b.total, chargedNote(r, r.b.units, r.b.chargedUnits), "#eff6ff", "#1d4ed8"],
    ];
    tiles.forEach(([name, amount, note, bg, fg], i) => {
      const x = PAD + i * (tileW + gap);
      if (draw) {
        ctx.fillStyle = bg;
        roundRect(ctx, x, y, tileW, tileH, 28);
        ctx.fill();
      }
      const saveY = y;
      y += 28;
      ctx.font = `600 28px ${FONT}`;
      text(wrap(ctx, name, tileW - 56)[0] ?? name, 28, 600, "#334155", x + 28);
      y += 46;
      text(rupees(amount), 64, 700, fg, x + 28);
      y += 82;
      text(note, 24, 500, "#64748b", x + 28);
      y = saveY;
    });
    y += tileH + 44;

    ctx.font = `400 28px ${FONT}`;
    for (const line of wrap(ctx, explainSplit(r), inner)) {
      text(line, 28, 400, "#334155");
      y += 40;
    }

    y += 36;
    text("Made with EasySplits · easysplits.in/calculators/bses-bill-split", 22, 500, "#94a3b8");
    return y + 22 + PAD;
  };

  const measureCtx = canvas.getContext("2d");
  if (!measureCtx) throw new Error("Canvas not supported");
  canvas.width = W;
  const height = Math.ceil(paint(measureCtx, false));
  canvas.height = height; // resets the context
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas not supported");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, W, height);
  paint(ctx, true);
}

async function renderPng(input: ExportInput): Promise<Blob> {
  const canvas = document.createElement("canvas");
  drawCard(input, canvas);
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("PNG export failed"))), "image/png"),
  );
}

/**
 * Shares the PNG through the OS share sheet (WhatsApp shows up there on
 * phones). Falls back to a download where file sharing isn't supported.
 */
export async function shareOrDownloadImage(input: ExportInput): Promise<"shared" | "downloaded"> {
  const blob = await renderPng(input);
  const file = new File([blob], `${FILE_BASE}.png`, { type: "image/png" });
  if (typeof navigator !== "undefined" && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: "BSES bill split" });
      return "shared";
    } catch (e) {
      // User closed the sheet — that's not a failure, and not a reason to download.
      if (e instanceof DOMException && e.name === "AbortError") return "shared";
    }
  }
  downloadBlob(blob, `${FILE_BASE}.png`);
  return "downloaded";
}

/* ---------------------------------- PDF ---------------------------------- */

/** jsPDF's built-in Helvetica has no ₹ / − / emoji glyphs. */
function pdfSafe(s: string): string {
  return s.replace(/₹/g, "Rs. ").replace(/[−—]/g, "-").trim();
}

export async function downloadPdf({ result: r, nameA, nameB }: ExportInput): Promise<void> {
  const [{ jsPDF }, autoTableModule] = await Promise.all([import("jspdf"), import("jspdf-autotable")]);
  const autoTable = (autoTableModule.default ?? autoTableModule) as unknown as (
    doc: InstanceType<typeof jsPDF>,
    opts: Record<string, unknown>,
  ) => void;

  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const left = 48;
  const width = doc.internal.pageSize.getWidth() - left * 2;

  doc.setFont("helvetica", "bold");
  doc.setFontSize(20);
  doc.text("BSES bill split", left, 60);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.setTextColor(100);
  doc.text(`Prepared with EasySplits on ${new Date().toLocaleDateString("en-IN")}`, left, 78);
  doc.setTextColor(0);

  autoTable(doc, {
    startY: 100,
    head: [["Owner", "Units", "To pay"]],
    body: [
      [nameA, String(r.a.units), pdfSafe(rupees(r.a.total))],
      [nameB, String(r.b.units), pdfSafe(rupees(r.b.total))],
      ["Total bill", String(r.totalUnits), pdfSafe(rupees(r.billAmount))],
    ],
    theme: "grid",
    headStyles: { fillColor: [5, 150, 105] },
    margin: { left, right: left },
  });

  const y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 28;
  doc.setFontSize(10.5);
  doc.text(doc.splitTextToSize(pdfSafe(explainSplit(r)), width) as string[], left, y);

  doc.save(`${FILE_BASE}.pdf`);
}
