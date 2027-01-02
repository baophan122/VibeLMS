export const DURATION_PRESETS = [1, 1.5, 2, 2.5, 3] as const;
export const DISCOUNT_NOTE_MAX_WORDS = 18;

export const SLIP_STORAGE_KEYS = {
  bankInfo: "hp_master_bank_info",
  savedStudents: "hp_master_saved_students",
  draft: "hp_master_draft",
  slipColors: "hp_master_slip_colors",
} as const;

export interface VietQrBank {
  bin: string;
  name: string;
}

export const VIETQR_BANKS: readonly VietQrBank[] = [
  { bin: "970422", name: "MBBank (Quân Đội)" },
  { bin: "970436", name: "Vietcombank" },
  { bin: "970407", name: "Techcombank" },
  { bin: "970416", name: "ACB (Á Châu)" },
  { bin: "970432", name: "VPBank" },
  { bin: "970423", name: "TPBank" },
  { bin: "970418", name: "BIDV" },
  { bin: "970415", name: "VietinBank" },
  { bin: "970405", name: "Agribank" },
  { bin: "970403", name: "Sacombank" },
  { bin: "970441", name: "VIB" },
  { bin: "970443", name: "SHB" },
  { bin: "970448", name: "OCB (Phương Đông)" },
  { bin: "970426", name: "MSB (Hàng Hải)" },
  { bin: "970437", name: "HDBank" },
  { bin: "970440", name: "SeABank" },
  { bin: "970449", name: "LPBank (Lộc Phát)" },
  { bin: "546034", name: "CAKE by VPBank" },
  { bin: "963388", name: "Timo by BVBank" },
  { bin: "970454", name: "BVBank (Bản Việt)" },
  { bin: "970412", name: "PVcomBank" },
  { bin: "970431", name: "Eximbank" },
  { bin: "970428", name: "Nam A Bank" },
  { bin: "970409", name: "Bac A Bank" },
  { bin: "970452", name: "KienlongBank" },
  { bin: "970433", name: "VietBank" },
  { bin: "970438", name: "BaoViet Bank" },
];

export interface TuitionSessionItem {
  duration: number;
  free: boolean;
  extraFreeHours: number;
  isCustomDuration: boolean;
}

export interface TuitionTbdSessionItem extends TuitionSessionItem {
  id: number;
  label: string;
}

export type DiscountType = "amount" | "percent";

export interface SlipColors {
  primary: string;
  primaryText: string;
  sheetBg: string;
  surface: string;
  textMain: string;
  textMuted: string;
  highlight: string;
  free: string;
  flex: string;
  discountText: string;
}

export type SlipColorKey = keyof SlipColors;

export const DEFAULT_SLIP_COLORS: SlipColors = {
  primary: "#0f172a",
  primaryText: "#ffffff",
  sheetBg: "#ffffff",
  surface: "#f8fafc",
  textMain: "#0f172a",
  textMuted: "#64748b",
  highlight: "#fbbf24",
  free: "#059669",
  flex: "#7c3aed",
  discountText: "#e11d48",
};

export const SLIP_COLOR_COMPONENTS: ReadonlyArray<{
  key: SlipColorKey;
  labelKey:
    | "compPrimary"
    | "compPrimaryText"
    | "compSheetBg"
    | "compSurface"
    | "compTextMain"
    | "compTextMuted"
    | "compHighlight"
    | "compDiscountText"
    | "compFree"
    | "compFlex";
}> = [
  { key: "primary", labelKey: "compPrimary" },
  { key: "primaryText", labelKey: "compPrimaryText" },
  { key: "sheetBg", labelKey: "compSheetBg" },
  { key: "surface", labelKey: "compSurface" },
  { key: "textMain", labelKey: "compTextMain" },
  { key: "textMuted", labelKey: "compTextMuted" },
  { key: "highlight", labelKey: "compHighlight" },
  { key: "discountText", labelKey: "compDiscountText" },
  { key: "free", labelKey: "compFree" },
  { key: "flex", labelKey: "compFlex" },
];

export const SLIP_THEME_PRESETS: ReadonlyArray<{
  id: string;
  labelKey: "presetDefault" | "presetNavy" | "presetForest" | "presetBurgundy" | "presetViolet";
  colors: SlipColors;
}> = [
  {
    id: "default",
    labelKey: "presetDefault",
    colors: { ...DEFAULT_SLIP_COLORS },
  },
  {
    id: "navy",
    labelKey: "presetNavy",
    colors: {
      ...DEFAULT_SLIP_COLORS,
      primary: "#1e3a8a",
      sheetBg: "#ffffff",
      surface: "#f1f5f9",
      highlight: "#fde047",
      free: "#059669",
      flex: "#7c3aed",
      discountText: "#e11d48",
    },
  },
  {
    id: "forest",
    labelKey: "presetForest",
    colors: {
      ...DEFAULT_SLIP_COLORS,
      primary: "#064e3b",
      sheetBg: "#ffffff",
      surface: "#f0fdf4",
      textMain: "#064e3b",
      textMuted: "#475569",
      highlight: "#fbbf24",
      free: "#0d9488",
      flex: "#6366f1",
      discountText: "#e11d48",
    },
  },
  {
    id: "burgundy",
    labelKey: "presetBurgundy",
    colors: {
      ...DEFAULT_SLIP_COLORS,
      primary: "#881337",
      sheetBg: "#fffdfb",
      surface: "#fff1f2",
      textMain: "#1e293b",
      highlight: "#fde047",
      free: "#059669",
      flex: "#7c3aed",
      discountText: "#be123c",
    },
  },
  {
    id: "violet",
    labelKey: "presetViolet",
    colors: {
      ...DEFAULT_SLIP_COLORS,
      primary: "#3b0764",
      sheetBg: "#ffffff",
      surface: "#faf5ff",
      textMain: "#1e1b4b",
      highlight: "#fcd34d",
      free: "#059669",
      flex: "#9333ea",
      discountText: "#e11d48",
    },
  },
];

export interface SavedBankInfo {
  bankBin: string;
  accountNo: string;
  accountName: string;
}

export interface SavedTuitionStudent {
  name: string;
  curriculum: string;
  rate: number;
  duration: number;
}

export type ActivePresetDays = number[] | "all" | null;

export interface TuitionDraftState {
  version: 3;
  studentName: string;
  curriculum: string;
  createdDate: string;
  month: number;
  year: number;
  rate: number;
  duration: number;
  isDefaultDurationCustom: boolean;
  activePresetDays: ActivePresetDays;
  sessions: Array<[string, TuitionSessionItem]>;
  tbdSessions: TuitionTbdSessionItem[];
  discountType: DiscountType;
  discountValue: number;
  discountNote: string;
  isCustomTransfer: boolean;
  transferContent: string;
}

export interface TuitionMakeupEntry {
  kind: "dated" | "tbd";
  dateKey?: string;
  label?: string;
  hours: number;
  isFullSession: boolean;
}

export interface TuitionSummaryInput {
  sessions: ReadonlyMap<string, TuitionSessionItem> | ReadonlyArray<[string, TuitionSessionItem]>;
  tbdSessions: ReadonlyArray<TuitionTbdSessionItem>;
  hourlyRate: number;
  discountType: DiscountType;
  discountValue: number;
}

export interface TuitionSlipSummary {
  paidRegularCount: number;
  paidFlexCount: number;
  fullFreeCount: number;
  totalPaidHours: number;
  totalFreeHours: number;
  hasExtraMakeupOnCalendar: boolean;
  hasFullFreeOnCalendar: boolean;
  makeupEntries: TuitionMakeupEntry[];
  subtotalAmount: number;
  discountAmount: number;
  finalAmount: number;
}

export function roundHours(val: unknown): number {
  const n = typeof val === "number" ? val : parseFloat(String(val ?? ""));
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.round(n * 100) / 100;
}

export function formatHours(val: unknown): string {
  return String(roundHours(val));
}

export function isPresetDuration(val: number): boolean {
  const r = roundHours(val);
  return (DURATION_PRESETS as readonly number[]).includes(r);
}

export function countWords(str: string): number {
  const trimmed = String(str || "").trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

export function enforceWordLimit(str: string, maxWords = DISCOUNT_NOTE_MAX_WORDS): string {
  const raw = String(str || "");
  const trimmed = raw.trim();
  if (!trimmed) return raw;
  const words = trimmed.split(/\s+/);
  if (words.length <= maxWords) return raw;
  return words.slice(0, maxWords).join(" ");
}

export function getDaysInMonth(year: number, month: number): number {
  return new Date(year, month, 0).getDate();
}

export function formatTuitionDateKey(year: number, month: number, day: number): string {
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function formatIsoToDisplayDate(isoStr: string): string {
  if (!isoStr) return "";
  const parts = isoStr.split("-");
  if (parts.length === 3) {
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }
  return isoStr;
}

export function getTodayLocalIso(now = new Date()): string {
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  const dd = String(now.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

export function sanitizeSessionObj(val: unknown, fallbackDuration = 1.5): TuitionSessionItem {
  if (typeof val === "number") {
    const dur = roundHours(val) || fallbackDuration;
    return {
      duration: dur,
      free: false,
      extraFreeHours: 0,
      isCustomDuration: !isPresetDuration(dur),
    };
  }
  if (val && typeof val === "object") {
    const obj = val as Record<string, unknown>;
    const dur = obj.duration !== undefined ? roundHours(obj.duration) : fallbackDuration;
    const free = Boolean(obj.free);
    const extraFreeHours = free ? 0 : roundHours(obj.extraFreeHours ?? 0);
    const isCustomDuration =
      typeof obj.isCustomDuration === "boolean" ? obj.isCustomDuration : !isPresetDuration(dur);
    return { duration: dur, free, extraFreeHours, isCustomDuration };
  }
  return {
    duration: fallbackDuration,
    free: false,
    extraFreeHours: 0,
    isCustomDuration: !isPresetDuration(fallbackDuration),
  };
}

export function clampByte(val: unknown): number {
  const n = typeof val === "number" ? val : parseInt(String(val ?? ""), 10);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(255, Math.round(n)));
}

export function rgbToHex(r: number, g: number, b: number): string {
  return (
    "#" +
    [clampByte(r), clampByte(g), clampByte(b)]
      .map((v) => v.toString(16).padStart(2, "0"))
      .join("")
  );
}

export function normalizeHex(val: unknown, fallback = "#0f172a"): string {
  if (typeof val !== "string") return fallback;
  let clean = val.trim().replace(/^#/, "");
  if (/^[0-9a-fA-F]{3}$/.test(clean)) {
    clean = clean
      .split("")
      .map((c) => c + c)
      .join("");
  }
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    return "#" + clean.toLowerCase();
  }
  return fallback;
}

export function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = normalizeHex(hex, "#0f172a").slice(1);
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16),
  };
}

export function rgbaFromHex(hex: string, alpha: number): string {
  const { r, g, b } = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function getRelativeLuminance(hex: string): number {
  const { r, g, b } = hexToRgb(hex);
  const toLinear = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

export function getContrastText(hex: string): string {
  return getRelativeLuminance(hex) > 0.45 ? "#0f172a" : "#ffffff";
}

export function computeSlipCssVariables(colors: SlipColors): Record<string, string> {
  const primaryIsLight = getRelativeLuminance(colors.primary) > 0.45;
  const primaryText = colors.primaryText || (primaryIsLight ? "#0f172a" : "#ffffff");
  const primaryMuted = rgbaFromHex(primaryText, 0.72);
  const primaryBorder = primaryIsLight ? "rgba(15, 23, 42, 0.14)" : "rgba(255, 255, 255, 0.12)";
  const primaryChip = primaryIsLight ? "rgba(15, 23, 42, 0.08)" : "rgba(255, 255, 255, 0.12)";
  const sheetIsDark = getRelativeLuminance(colors.sheetBg) < 0.3;
  const freeText = getContrastText(colors.free);
  const discountHex = colors.discountText || DEFAULT_SLIP_COLORS.discountText;

  return {
    "--slip-primary": colors.primary,
    "--slip-primary-text": primaryText,
    "--slip-primary-muted": primaryMuted,
    "--slip-primary-border": primaryBorder,
    "--slip-primary-chip": primaryChip,
    "--slip-bg": colors.sheetBg,
    "--slip-card-bg": sheetIsDark ? "rgba(255, 255, 255, 0.06)" : "#ffffff",
    "--slip-border": sheetIsDark ? "rgba(255, 255, 255, 0.14)" : "#e2e8f0",
    "--slip-surface": colors.surface,
    "--slip-text-main": colors.textMain || DEFAULT_SLIP_COLORS.textMain,
    "--slip-text-muted": colors.textMuted || DEFAULT_SLIP_COLORS.textMuted,
    "--slip-highlight": colors.highlight,
    "--slip-free": colors.free,
    "--slip-free-text": freeText,
    "--slip-free-chip": rgbaFromHex(freeText, 0.18),
    "--slip-free-tint": rgbaFromHex(colors.free, 0.08),
    "--slip-free-border": rgbaFromHex(colors.free, 0.28),
    "--slip-free-badge": rgbaFromHex(colors.free, 0.16),
    "--slip-flex": colors.flex,
    "--slip-flex-tint": rgbaFromHex(colors.flex, 0.08),
    "--slip-flex-border": rgbaFromHex(colors.flex, 0.28),
    "--slip-flex-badge": rgbaFromHex(colors.flex, 0.16),
    "--slip-discount-text": discountHex,
    "--slip-discount-tint": rgbaFromHex(discountHex, 0.08),
    "--slip-discount-border": rgbaFromHex(discountHex, 0.28),
  };
}

export function removeVietnameseTones(str: string): string {
  if (!str) return "";
  let s = str.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  s = s.replace(/[đĐ]/g, (m) => (m === "đ" ? "d" : "D"));
  return s.replace(/[^a-zA-Z0-9 ]/g, "").toUpperCase();
}

export function buildDefaultTransferContent(
  studentName: string,
  month: number,
  year: number,
): string {
  const cleanName = removeVietnameseTones(studentName.trim() || "HOC VIEN")
    .replace(/\s+/g, " ")
    .trim();
  return `HP ${cleanName || "HOC VIEN"} T${month} ${year}`;
}

export function tlv(tag: string, value: string | number | null | undefined): string {
  if (value === undefined || value === null) return "";
  const strVal = String(value);
  const len = String(strVal.length).padStart(2, "0");
  return `${tag}${len}${strVal}`;
}

export function crc16Ccitt(str: string): string {
  let crc = 0xffff;
  for (let i = 0; i < str.length; i++) {
    const c = str.charCodeAt(i);
    crc ^= c << 8;
    for (let j = 0; j < 8; j++) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

export function buildVietQrPayload({
  bin,
  accountNo,
  amount,
  purpose = "",
}: {
  bin: string;
  accountNo: string;
  amount: number;
  purpose?: string;
}): string {
  const cleanBin = String(bin || "").replace(/\D/g, "");
  const cleanAcc = String(accountNo || "").replace(/[^a-zA-Z0-9]/g, "");
  const roundedAmount = Number.isFinite(amount) ? Math.round(amount) : 0;

  const tag00 = tlv("00", "01");
  const tag01 = tlv("01", roundedAmount > 0 ? "12" : "11");

  const sub38_00 = tlv("00", "A000000727");
  const subConsumer00 = tlv("00", cleanBin);
  const subConsumer01 = tlv("01", cleanAcc);
  const sub38_01 = tlv("01", subConsumer00 + subConsumer01);
  const sub38_02 = tlv("02", "QRIBFTTA");
  const tag38 = tlv("38", sub38_00 + sub38_01 + sub38_02);

  const tag53 = tlv("53", "704");
  const tag54 = roundedAmount > 0 ? tlv("54", String(roundedAmount)) : "";
  const tag58 = tlv("58", "VN");

  const cleanPurpose = removeVietnameseTones(purpose)
    .replace(/\s+/g, " ")
    .trim()
    .substring(0, 30);
  const tag62 = cleanPurpose ? tlv("62", tlv("08", cleanPurpose)) : "";

  const payloadBeforeCrc = tag00 + tag01 + tag38 + tag53 + tag54 + tag58 + tag62 + "6304";
  const crcValue = crc16Ccitt(payloadBeforeCrc);
  return payloadBeforeCrc + crcValue;
}

export function formatVndCurrency(
  num: number,
  unit?: string,
  locale: "en" | "vi" = "vi",
): string {
  const resolvedUnit = unit ?? (locale === "en" ? "VND" : "đ");
  const numberLocale = locale === "en" ? "en-US" : "vi-VN";
  return `${new Intl.NumberFormat(numberLocale).format(Math.round(num || 0))} ${resolvedUnit}`;
}

export function formatTuitionMonthName(month: number, locale: "en" | "vi"): string {
  const safeMonth = Math.max(1, Math.min(12, Math.round(month) || 1));
  if (locale === "en") {
    return new Intl.DateTimeFormat("en-US", { month: "long", timeZone: "UTC" }).format(
      new Date(Date.UTC(2026, safeMonth - 1, 1)),
    );
  }
  return String(safeMonth).padStart(2, "0");
}

export function formatTuitionPeriodLabel(
  month: number,
  year: number,
  locale: "en" | "vi",
): string {
  if (locale === "en") {
    return `${formatTuitionMonthName(month, "en")} ${year}`;
  }
  return `Tháng ${String(month).padStart(2, "0")} / ${year}`;
}

export function buildTuitionSlipFilename(
  studentName: string,
  month: number,
  year: number,
  locale: "en" | "vi",
): string {
  const cleaned = removeVietnameseTones(studentName).replace(/\s+/g, "_");
  if (locale === "en") {
    const safeStudent = cleaned || "Student";
    return `Tuition_Slip_${safeStudent}_${String(month).padStart(2, "0")}_${year}.png`;
  }
  const safeStudent = cleaned || "Hoc_Vien";
  return `Phieu_Hoc_Phi_${safeStudent}_T${month}_${year}.png`;
}

export function numberToVietnameseWords(num: number): string {
  if (!num || num <= 0) return "Không đồng chẵn.";
  const n = Math.round(num);
  if (n === 0) return "Không đồng chẵn.";

  const digits = ["không", "một", "hai", "ba", "bốn", "năm", "sáu", "bảy", "tám", "chín"];
  const scales = ["", "nghìn", "triệu", "tỷ", "nghìn tỷ", "triệu tỷ"];

  function readGroup(group: number, isFirst: boolean): string {
    const h = Math.floor(group / 100);
    const t = Math.floor((group % 100) / 10);
    const o = group % 10;
    let str = "";

    if (h > 0 || !isFirst) {
      str += `${digits[h]} trăm `;
    }

    if (t === 0) {
      if (o > 0 && (h > 0 || !isFirst)) str += "linh ";
    } else if (t === 1) {
      str += "mười ";
    } else {
      str += `${digits[t]} mươi `;
    }

    if (t > 0 && o === 1) {
      str += t > 1 ? "mốt " : "một ";
    } else if (t > 0 && o === 5) {
      str += "lăm ";
    } else if (o > 0) {
      str += `${digits[o]} `;
    }

    return str;
  }

  let s = n.toString();
  const groups: number[] = [];
  while (s.length > 0) {
    groups.push(parseInt(s.slice(-3), 10));
    s = s.slice(0, -3);
  }

  let result = "";
  for (let i = groups.length - 1; i >= 0; i--) {
    const grp = groups[i];
    if (grp > 0) {
      const isFirst = i === groups.length - 1;
      result += `${readGroup(grp, isFirst)}${scales[i] ?? ""} `;
    }
  }

  result = result.trim();
  if (!result) return "Không đồng chẵn.";
  return result.charAt(0).toUpperCase() + result.slice(1) + " đồng chẵn.";
}

export function numberToEnglishWords(num: number): string {
  if (!num || num <= 0) return "Zero VND.";
  const n = Math.round(num);
  if (n === 0) return "Zero VND.";

  const ones = [
    "",
    "one",
    "two",
    "three",
    "four",
    "five",
    "six",
    "seven",
    "eight",
    "nine",
    "ten",
    "eleven",
    "twelve",
    "thirteen",
    "fourteen",
    "fifteen",
    "sixteen",
    "seventeen",
    "eighteen",
    "nineteen",
  ];
  const tens = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];
  const scales = ["", "thousand", "million", "billion", "trillion", "quadrillion"];

  function readGroup(group: number): string {
    const parts: string[] = [];
    const h = Math.floor(group / 100);
    const rem = group % 100;
    if (h > 0) {
      parts.push(`${ones[h]} hundred`);
    }
    if (rem > 0) {
      if (rem < 20) {
        parts.push(ones[rem]);
      } else {
        const t = Math.floor(rem / 10);
        const o = rem % 10;
        parts.push(o > 0 ? `${tens[t]}-${ones[o]}` : tens[t]);
      }
    }
    return parts.join(" ");
  }

  let s = n.toString();
  const groups: number[] = [];
  while (s.length > 0) {
    groups.push(parseInt(s.slice(-3), 10));
    s = s.slice(0, -3);
  }

  const chunks: string[] = [];
  for (let i = groups.length - 1; i >= 0; i--) {
    const grp = groups[i];
    if (grp > 0) {
      const words = readGroup(grp);
      chunks.push(scales[i] ? `${words} ${scales[i]}` : words);
    }
  }

  const sentence = chunks.join(" ").trim();
  if (!sentence) return "Zero VND.";
  return sentence.charAt(0).toUpperCase() + sentence.slice(1) + " VND.";
}

export function summarizeTuitionSlip({
  sessions,
  tbdSessions,
  hourlyRate,
  discountType,
  discountValue,
}: TuitionSummaryInput): TuitionSlipSummary {
  const entries: Array<[string, TuitionSessionItem]> = Array.isArray(sessions)
    ? [...sessions]
    : Array.from((sessions as ReadonlyMap<string, TuitionSessionItem>).entries());
  entries.sort(([a], [b]) => a.localeCompare(b));

  let paidRegularCount = 0;
  let paidFlexCount = 0;
  let fullFreeCount = 0;
  let totalPaidHours = 0;
  let totalFreeHours = 0;
  let hasExtraMakeupOnCalendar = false;
  let hasFullFreeOnCalendar = false;
  const makeupEntries: TuitionMakeupEntry[] = [];

  for (const [dateKey, sess] of entries) {
    if (sess.free) {
      fullFreeCount++;
      hasFullFreeOnCalendar = true;
      totalFreeHours = roundHours(totalFreeHours + sess.duration);
      if (sess.duration > 0) {
        makeupEntries.push({
          kind: "dated",
          dateKey,
          hours: sess.duration,
          isFullSession: true,
        });
      }
    } else {
      paidRegularCount++;
      totalPaidHours = roundHours(totalPaidHours + sess.duration);
      if (sess.extraFreeHours > 0) {
        hasExtraMakeupOnCalendar = true;
        totalFreeHours = roundHours(totalFreeHours + sess.extraFreeHours);
        makeupEntries.push({
          kind: "dated",
          dateKey,
          hours: sess.extraFreeHours,
          isFullSession: false,
        });
      }
    }
  }

  tbdSessions.forEach((item, idx) => {
    const label = (item.label || "").trim() || `#${idx + 1}`;
    if (item.free) {
      fullFreeCount++;
      totalFreeHours = roundHours(totalFreeHours + item.duration);
      if (item.duration > 0) {
        makeupEntries.push({
          kind: "tbd",
          label,
          hours: item.duration,
          isFullSession: true,
        });
      }
    } else {
      paidFlexCount++;
      totalPaidHours = roundHours(totalPaidHours + item.duration);
      if (item.extraFreeHours > 0) {
        totalFreeHours = roundHours(totalFreeHours + item.extraFreeHours);
        makeupEntries.push({
          kind: "tbd",
          label,
          hours: item.extraFreeHours,
          isFullSession: false,
        });
      }
    }
  });

  const safeRate = Math.max(0, Number(hourlyRate) || 0);
  const subtotalAmount = Math.round(totalPaidHours * safeRate);
  const safeDiscountVal = Math.max(0, Number(discountValue) || 0);
  let discountAmount = 0;
  if (safeDiscountVal > 0 && subtotalAmount > 0) {
    if (discountType === "percent") {
      discountAmount = Math.round(subtotalAmount * (Math.min(100, safeDiscountVal) / 100));
    } else {
      discountAmount = Math.min(subtotalAmount, Math.round(safeDiscountVal));
    }
  }
  const finalAmount = Math.max(0, subtotalAmount - discountAmount);

  return {
    paidRegularCount,
    paidFlexCount,
    fullFreeCount,
    totalPaidHours,
    totalFreeHours,
    hasExtraMakeupOnCalendar,
    hasFullFreeOnCalendar,
    makeupEntries,
    subtotalAmount,
    discountAmount,
    finalAmount,
  };
}

function getSafeStorage(): Storage | null {
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    // Ignore storage access errors in private browsing / SSR
  }
  return null;
}

export function loadBankInfo(): SavedBankInfo | null {
  const storage = getSafeStorage();
  if (!storage) return null;
  try {
    const raw = storage.getItem(SLIP_STORAGE_KEYS.bankInfo);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedBankInfo>;
    return {
      bankBin: typeof parsed.bankBin === "string" ? parsed.bankBin : "970422",
      accountNo: typeof parsed.accountNo === "string" ? parsed.accountNo : "",
      accountName: typeof parsed.accountName === "string" ? parsed.accountName : "",
    };
  } catch {
    return null;
  }
}

export function saveBankInfo(data: SavedBankInfo): void {
  const storage = getSafeStorage();
  if (!storage) return;
  try {
    storage.setItem(SLIP_STORAGE_KEYS.bankInfo, JSON.stringify(data));
  } catch {
    // Ignore quota errors
  }
}

export function loadSavedStudents(defaultList: SavedTuitionStudent[] = []): SavedTuitionStudent[] {
  const storage = getSafeStorage();
  if (!storage) return defaultList;
  try {
    const raw = storage.getItem(SLIP_STORAGE_KEYS.savedStudents);
    if (!raw) return defaultList;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return defaultList;
    return parsed
      .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object"))
      .map((item) => ({
        name: typeof item.name === "string" ? item.name : "",
        curriculum: typeof item.curriculum === "string" ? item.curriculum : "",
        rate: Math.max(0, Number(item.rate) || 0),
        duration: roundHours(item.duration) || 1.5,
      }))
      .filter((s) => s.name.trim().length > 0);
  } catch {
    return defaultList;
  }
}

export function saveSavedStudents(list: SavedTuitionStudent[]): void {
  const storage = getSafeStorage();
  if (!storage) return;
  try {
    storage.setItem(SLIP_STORAGE_KEYS.savedStudents, JSON.stringify(list));
  } catch {
    // Ignore quota errors
  }
}

export function loadSlipColors(): SlipColors {
  const storage = getSafeStorage();
  if (!storage) return { ...DEFAULT_SLIP_COLORS };
  try {
    const raw = storage.getItem(SLIP_STORAGE_KEYS.slipColors);
    if (!raw) return { ...DEFAULT_SLIP_COLORS };
    const parsed = JSON.parse(raw) as Record<string, unknown> | null;
    if (!parsed || typeof parsed !== "object") return { ...DEFAULT_SLIP_COLORS };
    const merged: SlipColors = { ...DEFAULT_SLIP_COLORS };
    if (parsed.discountNote && !parsed.discountText) {
      parsed.discountText = parsed.discountNote;
    }
    (Object.keys(DEFAULT_SLIP_COLORS) as SlipColorKey[]).forEach((key) => {
      if (parsed[key] !== undefined) {
        merged[key] = normalizeHex(parsed[key], DEFAULT_SLIP_COLORS[key]);
      }
    });
    const isUntouchedLegacyDefault =
      merged.primary === "#0f172a" &&
      merged.primaryText === "#ffffff" &&
      merged.sheetBg === "#ffffff" &&
      merged.surface === "#f8fafc" &&
      merged.highlight === "#34d399" &&
      merged.free === "#059669" &&
      merged.flex === "#7c3aed";
    if (isUntouchedLegacyDefault) {
      merged.highlight = DEFAULT_SLIP_COLORS.highlight;
    }
    return merged;
  } catch {
    return { ...DEFAULT_SLIP_COLORS };
  }
}

export function saveSlipColors(colors: SlipColors): void {
  const storage = getSafeStorage();
  if (!storage) return;
  try {
    storage.setItem(SLIP_STORAGE_KEYS.slipColors, JSON.stringify(colors));
  } catch {
    // Ignore quota errors
  }
}

export function loadTuitionDraft(): Partial<TuitionDraftState> | null {
  const storage = getSafeStorage();
  if (!storage) return null;
  try {
    const raw = storage.getItem(SLIP_STORAGE_KEYS.draft);
    if (!raw) return null;
    const d = JSON.parse(raw) as Record<string, unknown>;
    if (!d || typeof d !== "object") return null;

    const rate =
      d.rate !== undefined && d.rate !== null ? Math.max(0, Number(d.rate) || 0) : undefined;
    const duration =
      d.duration !== undefined && d.duration !== null && Number(d.duration) > 0
        ? roundHours(d.duration)
        : undefined;
    const isDefaultDurationCustom =
      typeof d.isDefaultDurationCustom === "boolean"
        ? d.isDefaultDurationCustom
        : duration !== undefined
          ? !isPresetDuration(duration)
          : undefined;

    const sessions: Array<[string, TuitionSessionItem]> = [];
    if (Array.isArray(d.sessions)) {
      for (const entry of d.sessions) {
        if (Array.isArray(entry) && typeof entry[0] === "string" && /^\d{4}-\d{2}-\d{2}$/.test(entry[0])) {
          sessions.push([entry[0], sanitizeSessionObj(entry[1], duration ?? 1.5)]);
        }
      }
    }

    const tbdSessions: TuitionTbdSessionItem[] = [];
    if (Array.isArray(d.tbdSessions)) {
      d.tbdSessions.forEach((item, idx) => {
        const obj = (item && typeof item === "object" ? item : {}) as Record<string, unknown>;
        const base = sanitizeSessionObj(item, duration ?? 1.5);
        tbdSessions.push({
          id: Number(obj.id) || idx + 1,
          label: typeof obj.label === "string" ? obj.label : "",
          ...base,
        });
      });
    }

    return {
      version: 3,
      studentName: typeof d.studentName === "string" ? d.studentName : undefined,
      curriculum: typeof d.curriculum === "string" ? d.curriculum : undefined,
      createdDate: typeof d.createdDate === "string" && d.createdDate ? d.createdDate : undefined,
      month: d.month !== undefined && d.month !== null ? parseInt(String(d.month), 10) || undefined : undefined,
      year: d.year !== undefined && d.year !== null ? parseInt(String(d.year), 10) || undefined : undefined,
      rate,
      duration,
      isDefaultDurationCustom,
      activePresetDays:
        d.activePresetDays === "all" || d.activePresetDays === null || Array.isArray(d.activePresetDays)
          ? (d.activePresetDays as ActivePresetDays)
          : undefined,
      sessions: Array.isArray(d.sessions) ? sessions : undefined,
      tbdSessions: Array.isArray(d.tbdSessions) ? tbdSessions : undefined,
      discountType:
        d.discountType === "percent" || d.discountType === "amount" ? d.discountType : undefined,
      discountValue:
        d.discountValue !== undefined && d.discountValue !== null
          ? Math.max(0, Number(d.discountValue) || 0)
          : undefined,
      discountNote:
        d.discountNote !== undefined && d.discountNote !== null
          ? enforceWordLimit(String(d.discountNote), DISCOUNT_NOTE_MAX_WORDS)
          : undefined,
      isCustomTransfer: typeof d.isCustomTransfer === "boolean" ? d.isCustomTransfer : undefined,
      transferContent: typeof d.transferContent === "string" ? d.transferContent : undefined,
    };
  } catch {
    return null;
  }
}

export function saveTuitionDraft(draft: TuitionDraftState): void {
  const storage = getSafeStorage();
  if (!storage) return;
  try {
    storage.setItem(SLIP_STORAGE_KEYS.draft, JSON.stringify(draft));
  } catch {
    // Ignore quota errors
  }
}
