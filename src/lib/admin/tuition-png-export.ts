import type { Locale, Messages } from "@/lib/i18n/types";
import { pickCountUnit } from "@/lib/i18n/helpers";
import {
  buildTuitionSlipFilename,
  computeSlipCssVariables,
  formatHours,
  formatIsoToDisplayDate,
  formatTuitionDateKey,
  formatTuitionPeriodLabel,
  formatVndCurrency,
  getDaysInMonth,
  getRelativeLuminance,
  numberToEnglishWords,
  numberToVietnameseWords,
  rgbaFromHex,
  type DiscountType,
  type SlipColors,
  type TuitionSessionItem,
  type TuitionSlipSummary,
  type TuitionTbdSessionItem,
} from "./tuition-calc";

export interface TuitionPngExportInput {
  locale: Locale;
  t: Messages["tuition"];
  studentName: string;
  curriculum: string;
  createdDateIso: string;
  month: number;
  year: number;
  hourlyRate: number;
  discountType: DiscountType;
  discountValue: number;
  discountNote: string;
  bankName: string;
  accountNo: string;
  accountName: string;
  transferContent: string;
  vietQrPayload: string;
  sessions: ReadonlyMap<string, TuitionSessionItem>;
  tbdSessions: ReadonlyArray<TuitionTbdSessionItem>;
  summary: TuitionSlipSummary;
  colors: SlipColors;
}

const SANS_FONT = '"Be Vietnam Pro", system-ui, -apple-system, BlinkMacSystemFont, sans-serif';
const MONO_FONT = '"JetBrains Mono", ui-monospace, SFMono-Regular, monospace';

function fontSpec(weight: number, sizePx: number, family: string = SANS_FONT, italic = false): string {
  return `${italic ? "italic " : ""}${weight} ${sizePx}px ${family}`;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function fillRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  fill: string,
  stroke?: string,
  lineWidth = 1,
) {
  drawRoundedRect(ctx, x, y, w, h, r);
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string[] {
  const trimmed = text.trim();
  if (!trimmed) return [""];
  const words = trimmed.split(/\s+/);
  const lines: string[] = [];
  let current = "";

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      if (ctx.measureText(word).width <= maxWidth) {
        current = word;
      } else {
        // Hard-break ultra-long token
        let chunk = "";
        for (const ch of word) {
          if (ctx.measureText(chunk + ch).width > maxWidth && chunk) {
            lines.push(chunk);
            chunk = ch;
          } else {
            chunk += ch;
          }
        }
        current = chunk;
      }
    }
  }
  if (current) lines.push(current);
  return lines.length > 0 ? lines : [""];
}

function loadImageFromDataUrl(dataUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = (err) => reject(err);
    img.src = dataUrl;
  });
}

export async function renderTuitionSlipPngDataUrl(
  input: TuitionPngExportInput,
): Promise<string> {
  if (typeof document !== "undefined" && document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // Ignore font-loading edge cases
    }
  }

  const vars = computeSlipCssVariables(input.colors);
  const primary = vars["--slip-primary"];
  const primaryText = vars["--slip-primary-text"];
  const primaryMuted = vars["--slip-primary-muted"];
  const primaryBorder = vars["--slip-primary-border"];
  const primaryChip = vars["--slip-primary-chip"];
  const sheetBg = vars["--slip-bg"];
  const cardBg = vars["--slip-card-bg"];
  const sheetBorder = vars["--slip-border"];
  const sheetIsDark = getRelativeLuminance(input.colors.sheetBg) < 0.3;
  const surface = vars["--slip-surface"];
  const textMain = vars["--slip-text-main"];
  const textMuted = vars["--slip-text-muted"];
  const highlight = vars["--slip-highlight"];
  const freeColor = vars["--slip-free"];
  const freeText = vars["--slip-free-text"];
  const freeChip = vars["--slip-free-chip"];
  const freeTint = vars["--slip-free-tint"];
  const freeBorder = vars["--slip-free-border"];
  const freeBadge = vars["--slip-free-badge"];
  const flexColor = vars["--slip-flex"];
  const flexTint = vars["--slip-flex-tint"];
  const flexBorder = vars["--slip-flex-border"];
  const flexBadge = vars["--slip-flex-badge"];
  const discountColor = vars["--slip-discount-text"];
  const discountTint = vars["--slip-discount-tint"];
  const discountBorder = vars["--slip-discount-border"];

  const qrDarkColor =
    getRelativeLuminance(input.colors.primary) < 0.35 ? input.colors.primary : "#0f172a";

  const QRCode = (await import("qrcode")).default;
  const qrDataUrl = await QRCode.toDataURL(input.vietQrPayload, {
    width: 256,
    margin: 1,
    color: { dark: qrDarkColor, light: "#ffffff" },
    errorCorrectionLevel: "M",
  });
  const qrImage = await loadImageFromDataUrl(qrDataUrl);

  const width = 800;
  const scale = 2; // 1600px wide PNG
  const pad = 32;
  const innerW = width - pad * 2; // 736

  const measureCanvas = document.createElement("canvas");
  measureCanvas.width = 10;
  measureCanvas.height = 10;
  const mctx = measureCanvas.getContext("2d");
  if (!mctx) {
    throw new Error("Canvas 2D context unavailable");
  }

  const mmStr = String(input.month).padStart(2, "0");
  const totalDays = getDaysInMonth(input.year, input.month);
  const periodLabel = formatTuitionPeriodLabel(input.month, input.year, input.locale);
  const periodHeader = `${input.t.periodPrefix}: ${periodLabel}`;
  const periodRange = `01/${mmStr}/${input.year} — ${String(totalDays).padStart(2, "0")}/${mmStr}/${input.year}`;
  const displayCreatedDate = formatIsoToDisplayDate(input.createdDateIso);

  const displayStudentName = input.studentName.trim() || input.t.studentNameFallback;
  const displayCurriculum = input.curriculum.trim() || input.t.curriculumFallback;
  const displayAccountNo = input.accountNo.trim() || "0000000000";
  const displayAccountName = input.accountName.trim().toUpperCase() || input.t.accountNameFallback;
  const displayTransfer = input.transferContent.trim() || "—";

  const currencyUnit = input.t.currencyShortUnit;
  const inWordsText =
    input.locale === "vi"
      ? numberToVietnameseWords(input.summary.finalAmount)
      : numberToEnglishWords(input.summary.finalAmount);

  // Measure dynamic blocks
  mctx.font = fontSpec(800, 16);
  const studentNameLines = wrapTextLines(mctx, displayStudentName, innerW / 2 - 44);
  mctx.font = fontSpec(700, 12.5);
  const curriculumLines = wrapTextLines(mctx, displayCurriculum, innerW / 2 - 44);
  const studentCardH = Math.max(
    74,
    38 + Math.max(studentNameLines.length * 21, curriculumLines.length * 18) + 14,
  );

  mctx.font = fontSpec(600, 12, SANS_FONT, true);
  const inWordsLines = wrapTextLines(mctx, inWordsText, innerW - 120);
  const inWordsBoxH = Math.max(44, inWordsLines.length * 18 + 24);

  const hasDiscount = input.summary.discountAmount > 0;
  const discountBoxH = hasDiscount ? 42 : 0;

  const firstDate = new Date(input.year, input.month - 1, 1);
  const offset = (firstDate.getDay() + 6) % 7;
  const numCalRows = Math.ceil((offset + totalDays) / 7);
  const calCellH = 68;
  const calGap = 6;
  const calGridH = numCalRows * calCellH + Math.max(0, numCalRows - 1) * calGap;
  const calFrameH = 36 + calGridH + 24;

  const hasTbd = input.tbdSessions.length > 0;
  const tbdPanelH = hasTbd ? 58 + input.tbdSessions.length * 44 : 0;

  const hasMakeupDetail =
    input.summary.totalFreeHours > 0 && input.summary.makeupEntries.length > 0;
  const makeupPanelH = hasMakeupDetail ? 58 + input.summary.makeupEntries.length * 44 : 0;

  const summarySubLinesCount = Math.max(
    (input.summary.paidFlexCount > 0 ? 1 : 0) + (input.summary.fullFreeCount > 0 ? 1 : 0),
    input.summary.totalFreeHours > 0 ? 1 : 0,
  );
  const stripCardH = summarySubLinesCount > 1 ? 106 : summarySubLinesCount === 1 ? 94 : 84;

  const paymentPanelH = 266;

  // Compute total height
  let totalH = pad;
  totalH += 102; // Header
  totalH += 18;
  totalH += studentCardH;
  totalH += 16;
  totalH += stripCardH;
  if (hasDiscount) totalH += 12 + discountBoxH;
  totalH += 14 + inWordsBoxH;
  totalH += 20 + 28 + calFrameH;
  if (hasTbd) totalH += 18 + tbdPanelH;
  if (hasMakeupDetail) totalH += 18 + makeupPanelH;
  totalH += 20 + paymentPanelH;
  totalH += pad;

  const canvas = document.createElement("canvas");
  canvas.width = width * scale;
  canvas.height = totalH * scale;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Canvas 2D context unavailable");
  }
  ctx.scale(scale, scale);

  // Sheet background
  ctx.fillStyle = sheetBg;
  ctx.fillRect(0, 0, width, totalH);
  fillRoundedRect(ctx, 0.5, 0.5, width - 1, totalH - 1, 24, sheetBg, sheetBorder, 1);

  let y = pad;

  // 1. Header Pill
  ctx.font = fontSpec(700, 10.5);
  const pillText = input.t.invoicePill.toUpperCase();
  const pillW = Math.max(132, ctx.measureText(pillText).width + 32);
  fillRoundedRect(ctx, (width - pillW) / 2, y, pillW, 24, 12, primary);
  ctx.fillStyle = primaryText;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(pillText, width / 2, y + 12.5);
  y += 34;

  // Header Period Title
  ctx.font = fontSpec(800, 24);
  ctx.fillStyle = textMain;
  ctx.fillText(periodHeader, width / 2, y + 14);
  y += 34;

  // Period Range + Issue Date
  ctx.font = fontSpec(500, 12, MONO_FONT);
  const metaLeft = periodRange;
  const metaSep = "  •  ";
  const metaRightLabel = `${input.t.outIssueDate} `;
  const metaRightDate = displayCreatedDate;
  const totalMetaW =
    ctx.measureText(metaLeft + metaSep + metaRightLabel).width +
    ctx.measureText(metaRightDate).width;
  let mx = (width - totalMetaW) / 2;
  ctx.textAlign = "left";
  ctx.fillStyle = textMuted;
  ctx.fillText(metaLeft + metaSep + metaRightLabel, mx, y + 8);
  mx += ctx.measureText(metaLeft + metaSep + metaRightLabel).width;
  ctx.font = fontSpec(700, 12, MONO_FONT);
  ctx.fillStyle = textMain;
  ctx.fillText(metaRightDate, mx, y + 8);
  y += 22;

  // Divider line
  ctx.strokeStyle = rgbaFromHex(textMuted, 0.18);
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(pad, y + 8);
  ctx.lineTo(width - pad, y + 8);
  ctx.stroke();
  y += 20;

  // 2. Student & Curriculum Card
  const cardStroke = sheetIsDark ? sheetBorder : rgbaFromHex(textMuted, 0.22);
  fillRoundedRect(ctx, pad, y, innerW, studentCardH, 16, surface, cardStroke, 1);

  const leftColCenter = pad + innerW * 0.25;
  const rightColCenter = pad + innerW * 0.75;
  ctx.textAlign = "center";

  ctx.font = fontSpec(700, 10);
  ctx.fillStyle = textMuted;
  ctx.fillText(input.t.outStudent.toUpperCase(), leftColCenter, y + 20);
  ctx.fillText(input.t.outCurriculum.toUpperCase(), rightColCenter, y + 20);

  ctx.font = fontSpec(800, 16);
  ctx.fillStyle = textMain;
  studentNameLines.forEach((line, idx) => {
    ctx.fillText(line, leftColCenter, y + 44 + idx * 21);
  });

  ctx.font = fontSpec(700, 12.5);
  ctx.fillStyle = textMain;
  curriculumLines.forEach((line, idx) => {
    ctx.fillText(line, rightColCenter, y + 42 + idx * 18);
  });

  y += studentCardH + 16;

  // 3. 4-Card Summary Strip
  const stripGap = 10;
  const cardW = (innerW - stripGap * 3) / 4;
  const cards = [
    {
      label: input.t.outSessions,
      value: `${input.summary.paidRegularCount} ${pickCountUnit(
        input.summary.paidRegularCount,
        input.t.sessionSingular,
        input.t.sessionsUnit,
        input.locale,
      )}`,
      isPrimary: false,
      subLines: [
        ...(input.summary.paidFlexCount > 0
          ? [
              {
                text: input.t.outFlexSub.replace("{count}", String(input.summary.paidFlexCount)),
                color: flexColor,
              },
            ]
          : []),
        ...(input.summary.fullFreeCount > 0
          ? [
              {
                text: input.t.outFreeSub.replace("{count}", String(input.summary.fullFreeCount)),
                color: freeColor,
              },
            ]
          : []),
      ],
    },
    {
      label: input.t.outTotalHours,
      value: `${formatHours(input.summary.totalPaidHours)} ${pickCountUnit(
        input.summary.totalPaidHours,
        input.t.hourSingular,
        input.t.hoursUnit,
        input.locale,
      )}`,
      isPrimary: false,
      subLines:
        input.summary.totalFreeHours > 0
          ? [
              {
                text: input.t.outFreeHoursSub.replace(
                  "{hours}",
                  formatHours(input.summary.totalFreeHours),
                ),
                color: freeColor,
              },
            ]
          : [],
    },
    {
      label: input.t.outHourlyRate,
      value: formatVndCurrency(input.hourlyRate, currencyUnit, input.locale),
      isPrimary: false,
      subLines: [],
    },
    {
      label: input.t.outTotalTuition,
      value: formatVndCurrency(input.summary.finalAmount, currencyUnit, input.locale),
      isPrimary: true,
      subLines: [],
    },
  ];

  cards.forEach((c, idx) => {
    const cx = pad + idx * (cardW + stripGap);
    const center = cx + cardW / 2;
    fillRoundedRect(
      ctx,
      cx,
      y,
      cardW,
      stripCardH,
      16,
      c.isPrimary ? primary : surface,
      c.isPrimary ? undefined : cardStroke,
      1,
    );

    const hasSubs = c.subLines.length > 0;
    const labelY = hasSubs ? y + 20 : y + 26;
    const valY = hasSubs ? y + 43 : y + 52;

    ctx.textAlign = "center";
    ctx.font = fontSpec(600, 10);
    ctx.fillStyle = c.isPrimary ? primaryMuted : textMuted;
    ctx.fillText(c.label.toUpperCase(), center, labelY);

    ctx.font = fontSpec(800, 15, MONO_FONT);
    ctx.fillStyle = c.isPrimary ? highlight : textMain;
    ctx.fillText(c.value, center, valY, cardW - 14);

    c.subLines.forEach((sub, sIdx) => {
      ctx.font = fontSpec(700, 10);
      ctx.fillStyle = sub.color;
      ctx.fillText(sub.text, center, y + 66 + sIdx * 15, cardW - 12);
    });
  });

  y += stripCardH;

  // 4. Discount Breakdown Bar
  if (hasDiscount) {
    y += 12;
    fillRoundedRect(ctx, pad, y, innerW, discountBoxH, 12, discountTint, discountBorder, 1);

    ctx.textAlign = "left";
    ctx.font = fontSpec(600, 12);
    ctx.fillStyle = discountColor;
    ctx.fillText(input.t.outSubtotal, pad + 16, y + discountBoxH / 2);
    const subLabelW = ctx.measureText(input.t.outSubtotal + " ").width;
    ctx.font = fontSpec(700, 12, MONO_FONT);
    ctx.fillText(
      formatVndCurrency(input.summary.subtotalAmount, currencyUnit, input.locale),
      pad + 16 + subLabelW,
      y + discountBoxH / 2,
    );

    const pctStr =
      input.discountType === "percent" ? ` ${Math.min(100, input.discountValue)}%` : "";
    const trimmedNote = input.discountNote.trim();
    const notePart = trimmedNote ? ` (${trimmedNote})` : "";
    const discLabel = `${input.t.outDiscount}${pctStr}${notePart}: `;
    const discAmount = `-${formatVndCurrency(input.summary.discountAmount, currencyUnit, input.locale)}`;

    ctx.textAlign = "right";
    ctx.font = fontSpec(700, 12, MONO_FONT);
    const amountW = ctx.measureText(discAmount).width;
    ctx.fillText(discAmount, width - pad - 16, y + discountBoxH / 2);

    ctx.font = fontSpec(700, 12);
    ctx.fillText(discLabel, width - pad - 16 - amountW - 4, y + discountBoxH / 2);

    y += discountBoxH;
  }

  // 5. Amount in Words Bar
  y += 14;
  fillRoundedRect(ctx, pad, y, innerW, inWordsBoxH, 12, surface, cardStroke, 1);
  ctx.textAlign = "center";
  const prefixLabel = `${input.t.outInWords.toUpperCase()}  `;
  if (inWordsLines.length === 1) {
    ctx.font = fontSpec(700, 10);
    const pw = ctx.measureText(prefixLabel).width;
    ctx.font = fontSpec(600, 12, SANS_FONT, true);
    const vw = ctx.measureText(inWordsLines[0]).width;
    const startX = (width - (pw + vw)) / 2;
    ctx.textAlign = "left";
    ctx.font = fontSpec(700, 10);
    ctx.fillStyle = textMuted;
    ctx.fillText(prefixLabel, startX, y + inWordsBoxH / 2);
    ctx.font = fontSpec(600, 12, SANS_FONT, true);
    ctx.fillStyle = textMain;
    ctx.fillText(inWordsLines[0], startX + pw, y + inWordsBoxH / 2);
  } else {
    ctx.font = fontSpec(600, 12, SANS_FONT, true);
    ctx.fillStyle = textMain;
    inWordsLines.forEach((line, idx) => {
      ctx.fillText(
        idx === 0 ? `${input.t.outInWords} ${line}` : line,
        width / 2,
        y + 18 + idx * 18,
      );
    });
  }
  y += inWordsBoxH + 20;

  // 6. Visual Calendar Heading + Legend
  ctx.textAlign = "left";
  ctx.font = fontSpec(700, 12);
  ctx.fillStyle = textMain;
  ctx.fillText(input.t.outMonthlySchedule.toUpperCase(), pad, y + 10);

  // Legend items right-aligned
  const legendItems: Array<{ label: string; kind: "paid" | "mixed" | "free" | "none" }> = [
    { label: input.t.legendClassDay, kind: "paid" },
    ...(input.summary.hasExtraMakeupOnCalendar
      ? [{ label: input.t.legendExtraMakeup, kind: "mixed" as const }]
      : []),
    ...(input.summary.hasFullFreeOnCalendar
      ? [{ label: input.t.legendFullFree, kind: "free" as const }]
      : []),
    { label: input.t.legendNoClass, kind: "none" },
  ];

  ctx.font = fontSpec(500, 11);
  let lx = width - pad;
  for (let i = legendItems.length - 1; i >= 0; i--) {
    const item = legendItems[i];
    const tw = ctx.measureText(item.label).width;
    lx -= tw;
    ctx.textAlign = "left";
    ctx.fillStyle = item.kind === "free" ? freeColor : item.kind === "none" ? textMuted : textMain;
    ctx.fillText(item.label, lx, y + 10);

    const boxSize = 13;
    const bx = lx - boxSize - 6;
    const by = y + 3.5;
    if (item.kind === "paid") {
      fillRoundedRect(ctx, bx, by, boxSize, boxSize, 3.5, primary);
    } else if (item.kind === "free") {
      fillRoundedRect(ctx, bx, by, boxSize, boxSize, 3.5, freeColor);
    } else if (item.kind === "mixed") {
      fillRoundedRect(ctx, bx, by, boxSize, boxSize, 3.5, primary, freeColor, 1.5);
      fillRoundedRect(ctx, bx + 1, by + boxSize - 4.5, boxSize - 2, 3.5, 1.5, freeColor);
    } else {
      fillRoundedRect(ctx, bx, by, boxSize, boxSize, 3.5, cardBg, sheetIsDark ? sheetBorder : "#cbd5e1", 1);
    }
    lx = bx - 14;
  }

  y += 26;

  // Calendar Frame
  fillRoundedRect(ctx, pad, y, innerW, calFrameH, 16, surface, cardStroke, 1);
  const calInnerPad = 12;
  const calGridW = innerW - calInnerPad * 2;
  const colW = (calGridW - calGap * 6) / 7;
  const weekdays = input.t.weekdaysShortCsv.split(",").map((s) => s.trim());

  ctx.textAlign = "center";
  ctx.font = fontSpec(700, 10.5);
  weekdays.forEach((wd, colIdx) => {
    const cx = pad + calInnerPad + colIdx * (colW + calGap) + colW / 2;
    ctx.fillStyle = colIdx === 5 ? "#4f46e5" : colIdx === 6 ? "#f43f5e" : textMuted;
    ctx.fillText(wd.toUpperCase(), cx, y + 20);
  });

  ctx.strokeStyle = rgbaFromHex(textMuted, 0.16);
  ctx.beginPath();
  ctx.moveTo(pad + calInnerPad, y + 32);
  ctx.lineTo(width - pad - calInnerPad, y + 32);
  ctx.stroke();

  const calStartY = y + 40;
  for (let slot = 0; slot < numCalRows * 7; slot++) {
    const row = Math.floor(slot / 7);
    const col = slot % 7;
    const cx = pad + calInnerPad + col * (colW + calGap);
    const cy = calStartY + row * (calCellH + calGap);
    const day = slot - offset + 1;

    if (day < 1 || day > totalDays) {
      fillRoundedRect(ctx, cx, cy, colW, calCellH, 12, rgbaFromHex(textMuted, 0.08));
      continue;
    }

    const key = formatTuitionDateKey(input.year, input.month, day);
    const sess = input.sessions.get(key);
    const center = cx + colW / 2;

    if (!sess) {
      fillRoundedRect(ctx, cx, cy, colW, calCellH, 12, cardBg, cardStroke, 1);
      ctx.font = fontSpec(600, 12);
      ctx.fillStyle = textMuted;
      ctx.fillText(String(day), center, cy + calCellH / 2);
    } else if (sess.free) {
      fillRoundedRect(ctx, cx, cy, colW, calCellH, 12, freeColor);
      ctx.font = fontSpec(800, 13);
      ctx.fillStyle = freeText;
      ctx.fillText(String(day), center, cy + 19);

      ctx.font = fontSpec(700, 11, MONO_FONT);
      ctx.fillText(`${formatHours(sess.duration)}${input.t.hoursShort}`, center, cy + 36);

      const chipText = input.t.makeupBadgeShort.toUpperCase();
      ctx.font = fontSpec(800, 8.5);
      const chipW = Math.min(colW - 10, ctx.measureText(chipText).width + 14);
      fillRoundedRect(ctx, center - chipW / 2, cy + 45, chipW, 15, 7.5, freeChip);
      ctx.fillStyle = freeText;
      ctx.fillText(chipText, center, cy + 53);
    } else if (sess.extraFreeHours > 0) {
      fillRoundedRect(ctx, cx, cy, colW, calCellH, 12, primary, freeColor, 2);
      ctx.font = fontSpec(800, 13);
      ctx.fillStyle = primaryText;
      ctx.fillText(String(day), center, cy + 18);

      ctx.font = fontSpec(700, 11, MONO_FONT);
      ctx.fillStyle = highlight;
      ctx.fillText(`${formatHours(sess.duration)}${input.t.hoursShort}`, center, cy + 34);

      // Bottom makeup strip inside cell
      ctx.save();
      drawRoundedRect(ctx, cx + 1, cy + 1, colW - 2, calCellH - 2, 10.5);
      ctx.clip();
      ctx.fillStyle = freeColor;
      ctx.fillRect(cx, cy + calCellH - 20, colW, 20);
      ctx.restore();

      ctx.font = fontSpec(800, 9.5, MONO_FONT);
      ctx.fillStyle = freeText;
      ctx.fillText(
        input.t.extraMakeupCellSuffix.replace("{hours}", formatHours(sess.extraFreeHours)),
        center,
        cy + calCellH - 10,
      );
    } else {
      fillRoundedRect(ctx, cx, cy, colW, calCellH, 12, primary);
      ctx.font = fontSpec(800, 13);
      ctx.fillStyle = primaryText;
      ctx.fillText(String(day), center, cy + 25);

      ctx.font = fontSpec(700, 11, MONO_FONT);
      ctx.fillStyle = highlight;
      ctx.fillText(`${formatHours(sess.duration)}${input.t.hoursShort}`, center, cy + 44);
    }
  }

  y += calFrameH;

  // 7. Flexible (TBD) Sessions Panel
  if (hasTbd) {
    y += 18;
    fillRoundedRect(ctx, pad, y, innerW, tbdPanelH, 16, flexTint, flexBorder, 1);

    ctx.textAlign = "left";
    ctx.font = fontSpec(700, 12);
    ctx.fillStyle = flexColor;
    ctx.fillText(input.t.tbdPreviewHeading.toUpperCase(), pad + 16, y + 24);

    const tbdBadgeText = `${input.tbdSessions.length} ${pickCountUnit(
      input.tbdSessions.length,
      input.t.sessionSingular,
      input.t.sessionsUnit,
      input.locale,
    )}`;
    ctx.font = fontSpec(700, 11, MONO_FONT);
    const badgeW = ctx.measureText(tbdBadgeText).width + 20;
    fillRoundedRect(ctx, width - pad - 16 - badgeW, y + 13, badgeW, 22, 11, flexBadge);
    ctx.textAlign = "center";
    ctx.fillStyle = flexColor;
    ctx.fillText(tbdBadgeText, width - pad - 16 - badgeW / 2, y + 24);

    let ry = y + 50;
    input.tbdSessions.forEach((item, idx) => {
      const label =
        (item.label || "").trim() ||
        input.t.tbdDefaultName.replace("{index}", String(idx + 1));
      const rowFill = item.free ? freeTint : cardBg;
      const rowStroke = item.free ? freeBorder : cardStroke;
      fillRoundedRect(ctx, pad + 16, ry, innerW - 32, 36, 10, rowFill, rowStroke, 1);

      ctx.textAlign = "left";
      ctx.font = fontSpec(600, 12);
      ctx.fillStyle = textMain;
      ctx.fillText(label, pad + 28, ry + 18, innerW - 220);

      const pillLabel = item.free
        ? input.t.tbdFreePill.replace("{hours}", formatHours(item.duration))
        : item.extraFreeHours > 0
          ? input.t.tbdPaidMixPill
              .replace("{hours}", formatHours(item.duration))
              .replace("{extra}", formatHours(item.extraFreeHours))
          : `${formatHours(item.duration)} ${pickCountUnit(
              item.duration,
              input.t.hourSingular,
              input.t.hoursUnit,
              input.locale,
            )}`;

      ctx.font = fontSpec(700, 10.5);
      const pw = ctx.measureText(pillLabel).width + 20;
      fillRoundedRect(
        ctx,
        width - pad - 28 - pw,
        ry + 7,
        pw,
        22,
        11,
        item.free ? freeColor : flexBadge,
      );
      ctx.textAlign = "center";
      ctx.fillStyle = item.free ? freeText : flexColor;
      ctx.fillText(pillLabel, width - pad - 28 - pw / 2, ry + 18);

      ry += 44;
    });

    y += tbdPanelH;
  }

  // 8. Free Makeup Detail Panel
  if (hasMakeupDetail) {
    y += 18;
    fillRoundedRect(ctx, pad, y, innerW, makeupPanelH, 16, freeTint, freeBorder, 1);

    ctx.textAlign = "left";
    ctx.font = fontSpec(700, 12);
    ctx.fillStyle = freeColor;
    ctx.fillText(input.t.outMakeupDetailHeading.toUpperCase(), pad + 16, y + 24);

    const makeupBadgeText = input.t.outMakeupTotal.replace(
      "{hours}",
      formatHours(input.summary.totalFreeHours),
    );
    ctx.font = fontSpec(700, 11);
    const badgeW = ctx.measureText(makeupBadgeText).width + 20;
    fillRoundedRect(ctx, width - pad - 16 - badgeW, y + 13, badgeW, 22, 11, freeBadge);
    ctx.textAlign = "center";
    ctx.fillStyle = freeColor;
    ctx.fillText(makeupBadgeText, width - pad - 16 - badgeW / 2, y + 24);

    const weekdaysFull = input.t.weekdaysFullCsv.split(",").map((s) => s.trim());
    let ry = y + 50;
    for (const entry of input.summary.makeupEntries) {
      let rowLabel = entry.label ?? "";
      if (entry.kind === "dated" && entry.dateKey) {
        const [ey, em, ed] = entry.dateKey.split("-");
        const dateObj = new Date(parseInt(ey, 10), parseInt(em, 10) - 1, parseInt(ed, 10));
        rowLabel = `${weekdaysFull[dateObj.getDay()] ?? ""}, ${ed}/${em}`;
      } else if (entry.kind === "tbd") {
        rowLabel = `${entry.label || ""} (${input.t.tbdPreviewTag})`;
      }

      const detailText = entry.isFullSession
        ? input.t.outMakeupFullSession.replace("{hours}", formatHours(entry.hours))
        : input.t.outMakeupExtraHours.replace("{hours}", formatHours(entry.hours));

      fillRoundedRect(ctx, pad + 16, ry, innerW - 32, 36, 10, cardBg, cardStroke, 1);
      ctx.textAlign = "left";
      ctx.font = fontSpec(600, 12);
      ctx.fillStyle = textMain;
      ctx.fillText(rowLabel, pad + 28, ry + 18, innerW - 220);

      ctx.font = fontSpec(700, 10.5);
      const pw = ctx.measureText(detailText).width + 20;
      fillRoundedRect(ctx, width - pad - 28 - pw, ry + 7, pw, 22, 11, freeBadge);
      ctx.textAlign = "center";
      ctx.fillStyle = freeColor;
      ctx.fillText(detailText, width - pad - 28 - pw / 2, ry + 18);

      ry += 44;
    }

    y += makeupPanelH;
  }

  // 9. Payment Block
  y += 20;
  fillRoundedRect(ctx, pad, y, innerW, paymentPanelH, 16, primary);

  ctx.textAlign = "left";
  ctx.font = fontSpec(700, 12);
  ctx.fillStyle = primaryText;
  ctx.fillText(input.t.outPaymentHeading.toUpperCase(), pad + 20, y + 24);

  ctx.textAlign = "right";
  ctx.font = fontSpec(500, 10.5);
  ctx.fillStyle = primaryMuted;
  ctx.fillText(input.t.outScanQrHint, width - pad - 20, y + 24);

  ctx.strokeStyle = primaryBorder;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(pad + 20, y + 40);
  ctx.lineTo(width - pad - 20, y + 40);
  ctx.stroke();

  // QR Plaque
  const qrPlaqueX = pad + 20;
  const qrPlaqueY = y + 66;
  const qrPlaqueSize = 152;
  fillRoundedRect(ctx, qrPlaqueX, qrPlaqueY, qrPlaqueSize, qrPlaqueSize, 16, "#ffffff");
  ctx.drawImage(qrImage, qrPlaqueX + 12, qrPlaqueY + 12, 128, 128);

  // Payment Rows
  const infoX = qrPlaqueX + qrPlaqueSize + 24;
  const infoRightX = width - pad - 20;
  const paymentRows = [
    { label: input.t.outBank, value: input.bankName, highlight: false, chip: false, mono: false },
    { label: input.t.outAccountNo, value: displayAccountNo, highlight: true, chip: false, mono: true },
    { label: input.t.outAccountHolder, value: displayAccountName, highlight: false, chip: false, mono: false },
    {
      label: input.t.outAmount,
      value: formatVndCurrency(input.summary.finalAmount, currencyUnit, input.locale),
      highlight: true,
      chip: false,
      mono: true,
    },
    { label: input.t.outTransferContent, value: displayTransfer, highlight: false, chip: true, mono: true },
  ];

  let py = y + 44;
  paymentRows.forEach((row, idx) => {
    const rowH = 42;
    const midY = py + rowH / 2;

    ctx.textAlign = "left";
    ctx.font = fontSpec(500, 12);
    ctx.fillStyle = primaryMuted;
    ctx.fillText(row.label, infoX, midY);

    if (row.chip) {
      ctx.font = fontSpec(700, 12, MONO_FONT);
      const chipW = Math.min(infoRightX - infoX - 110, ctx.measureText(row.value).width + 24);
      fillRoundedRect(ctx, infoRightX - chipW, midY - 14, chipW, 28, 8, primaryChip);
      ctx.textAlign = "center";
      ctx.fillStyle = primaryText;
      ctx.fillText(row.value, infoRightX - chipW / 2, midY, chipW - 12);
    } else {
      ctx.textAlign = "right";
      ctx.font = fontSpec(
        700,
        row.highlight ? 14 : 13,
        row.mono ? MONO_FONT : SANS_FONT,
      );
      ctx.fillStyle = row.highlight ? highlight : primaryText;
      ctx.fillText(row.value, infoRightX, midY, infoRightX - infoX - 110);
    }

    if (idx < paymentRows.length - 1) {
      ctx.strokeStyle = primaryBorder;
      ctx.beginPath();
      ctx.moveTo(infoX, py + rowH);
      ctx.lineTo(infoRightX, py + rowH);
      ctx.stroke();
    }
    py += rowH;
  });

  return canvas.toDataURL("image/png");
}

export async function downloadTuitionSlipPng(input: TuitionPngExportInput): Promise<void> {
  const dataUrl = await renderTuitionSlipPngDataUrl(input);
  const link = document.createElement("a");
  link.download = buildTuitionSlipFilename(
    input.studentName,
    input.month,
    input.year,
    input.locale,
  );
  link.href = dataUrl;
  link.click();
}
