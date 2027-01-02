import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  buildDefaultTransferContent,
  buildTuitionSlipFilename,
  buildVietQrPayload,
  computeSlipCssVariables,
  crc16Ccitt,
  DEFAULT_SLIP_COLORS,
  enforceWordLimit,
  formatTuitionMonthName,
  formatTuitionPeriodLabel,
  formatVndCurrency,
  numberToEnglishWords,
  numberToVietnameseWords,
  removeVietnameseTones,
  summarizeTuitionSlip,
  tlv,
  VIETQR_BANKS,
  type TuitionSessionItem,
  type TuitionTbdSessionItem,
} from "@/lib/admin/tuition-calc";

const ROOT = process.cwd();

function walkSourceFiles(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkSourceFiles(full, out);
    } else if (/\.(ts|tsx|js|jsx|html|css)$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

describe("Tuition Slip calculation & VietQR helpers", () => {
  it("normalizes Vietnamese text and builds valid EMVCo/NAPAS VietQR TLV + CRC16 payloads", () => {
    expect(removeVietnameseTones("Nguyễn Hoàng Minh - Đắk Lắk")).toBe("NGUYEN HOANG MINH  DAK LAK");
    expect(buildDefaultTransferContent("Nguyễn Hoàng Minh", 11, 2026)).toBe(
      "HP NGUYEN HOANG MINH T11 2026",
    );
    expect(tlv("00", "01")).toBe("000201");
    expect(VIETQR_BANKS.length).toBeGreaterThanOrEqual(25);

    const payload = buildVietQrPayload({
      bin: "970422",
      accountNo: "0988123456",
      amount: 3750000,
      purpose: "HP NGUYEN HOANG MINH T11 2026",
    });

    expect(payload.startsWith("000201010212")).toBe(true);
    expect(payload).toContain("A000000727");
    expect(payload).toContain("970422");
    expect(payload).toContain("0988123456");
    expect(payload).toContain("5303704");
    expect(payload).toContain("54073750000");
    expect(payload).toContain("5802VN");
    expect(payload).toContain("62330829HP NGUYEN HOANG MINH T11 2026");

    const beforeCrc = payload.slice(0, -4);
    const crc = payload.slice(-4);
    expect(beforeCrc.endsWith("6304")).toBe(true);
    expect(crc).toBe(crc16Ccitt(beforeCrc));

    // Zero-amount and sub-0.5 fractional payload use static QR tag 01=11 and omit tag 54
    const staticPayload = buildVietQrPayload({
      bin: "970436",
      accountNo: "12345678",
      amount: 0,
    });
    expect(staticPayload.startsWith("000201010211")).toBe(true);
    expect(staticPayload).toContain("53037045802VN");

    const subOneHalfPayload = buildVietQrPayload({
      bin: "970418",
      accountNo: "12345",
      amount: 0.4,
      purpose: "Test",
    });
    expect(subOneHalfPayload.startsWith("000201010211")).toBe(true);
    expect(subOneHalfPayload).toContain("53037045802VN");
    expect(subOneHalfPayload).not.toContain("54010");
  });

  it("formats VND currency, period labels, and PNG filenames for both VI and EN locales", () => {
    expect(formatVndCurrency(250000)).toBe("250.000 đ");
    expect(formatVndCurrency(1500000, "VND")).toBe("1.500.000 VND");
    expect(formatVndCurrency(250000, "VND", "en")).toBe("250,000 VND");
    expect(formatVndCurrency(1500000, undefined, "en")).toBe("1,500,000 VND");
    expect(formatVndCurrency(250000, "đ", "vi")).toBe("250.000 đ");

    expect(formatTuitionMonthName(11, "en")).toBe("November");
    expect(formatTuitionMonthName(11, "vi")).toBe("11");
    expect(formatTuitionPeriodLabel(11, 2026, "en")).toBe("November 2026");
    expect(formatTuitionPeriodLabel(11, 2026, "vi")).toBe("Tháng 11 / 2026");

    expect(buildTuitionSlipFilename("Nguyễn Hoàng Minh", 11, 2026, "en")).toBe(
      "Tuition_Slip_NGUYEN_HOANG_MINH_11_2026.png",
    );
    expect(buildTuitionSlipFilename("Nguyễn Hoàng Minh", 11, 2026, "vi")).toBe(
      "Phieu_Hoc_Phi_NGUYEN_HOANG_MINH_T11_2026.png",
    );
    expect(buildTuitionSlipFilename("", 3, 2026, "en")).toBe("Tuition_Slip_Student_03_2026.png");
    expect(buildTuitionSlipFilename("", 3, 2026, "vi")).toBe("Phieu_Hoc_Phi_Hoc_Vien_T3_2026.png");

    expect(numberToVietnameseWords(0)).toBe("Không đồng chẵn.");
    expect(numberToVietnameseWords(250000)).toBe("Hai trăm năm mươi nghìn đồng chẵn.");
    expect(numberToVietnameseWords(3750000)).toBe("Ba triệu bảy trăm năm mươi nghìn đồng chẵn.");
    expect(numberToVietnameseWords(1005000)).toBe("Một triệu không trăm linh năm nghìn đồng chẵn.");

    expect(numberToEnglishWords(0)).toBe("Zero VND.");
    expect(numberToEnglishWords(250000)).toBe("Two hundred fifty thousand VND.");
    expect(numberToEnglishWords(3750000)).toBe("Three million seven hundred fifty thousand VND.");
  });

  it("aggregates regular, flexible TBD, full-free, mixed makeup sessions, and fixed/percent discounts", () => {
    const sessions = new Map<string, TuitionSessionItem>([
      ["2026-11-02", { duration: 1.5, free: false, extraFreeHours: 0, isCustomDuration: false }],
      ["2026-11-04", { duration: 2, free: false, extraFreeHours: 0.5, isCustomDuration: false }],
      ["2026-11-06", { duration: 1.5, free: true, extraFreeHours: 0, isCustomDuration: false }],
    ]);
    const tbdSessions: TuitionTbdSessionItem[] = [
      { id: 1, label: "Extra Coaching", duration: 2, free: false, extraFreeHours: 1, isCustomDuration: false },
      { id: 2, label: "Bonus Workshop", duration: 1, free: true, extraFreeHours: 0, isCustomDuration: false },
    ];

    const percentSummary = summarizeTuitionSlip({
      sessions,
      tbdSessions,
      hourlyRate: 200000,
      discountType: "percent",
      discountValue: 10,
    });

    expect(percentSummary.paidRegularCount).toBe(2);
    expect(percentSummary.paidFlexCount).toBe(1);
    expect(percentSummary.fullFreeCount).toBe(2);
    expect(percentSummary.totalPaidHours).toBe(5.5); // 1.5 + 2 + 2
    expect(percentSummary.totalFreeHours).toBe(4); // 0.5 + 1.5 + 1 + 1
    expect(percentSummary.hasExtraMakeupOnCalendar).toBe(true);
    expect(percentSummary.hasFullFreeOnCalendar).toBe(true);
    expect(percentSummary.subtotalAmount).toBe(1_100_000);
    expect(percentSummary.discountAmount).toBe(110_000);
    expect(percentSummary.finalAmount).toBe(990_000);
    expect(percentSummary.makeupEntries).toHaveLength(4);

    // Fixed amount discount clamped to subtotal
    const fixedSummary = summarizeTuitionSlip({
      sessions,
      tbdSessions: [],
      hourlyRate: 100000,
      discountType: "amount",
      discountValue: 999_999_999,
    });
    expect(fixedSummary.subtotalAmount).toBe(350_000);
    expect(fixedSummary.discountAmount).toBe(350_000);
    expect(fixedSummary.finalAmount).toBe(0);
  });

  it("enforces discount note word limit and computes slip CSS theme variables", () => {
    const twentyWords = Array.from({ length: 20 }, (_, i) => `w${i + 1}`).join(" ");
    const capped = enforceWordLimit(twentyWords, 18);
    expect(capped.split(/\s+/)).toHaveLength(18);

    const vars = computeSlipCssVariables(DEFAULT_SLIP_COLORS);
    expect(vars["--slip-primary"]).toBe("#0f172a");
    expect(vars["--slip-highlight"]).toBe("#fbbf24");
  });

  it("contains zero legacy tuition-slip.html or external CDN script/style URLs across src/", () => {
    expect(fs.existsSync(path.join(ROOT, "src/lib/admin/tuition-slip.html"))).toBe(false);

    const forbiddenCdns = [
      "cdn.tailwindcss.com",
      "unpkg.com/@phosphor-icons",
      "cdnjs.cloudflare.com/ajax/libs/qrcodejs",
      "cdn.jsdelivr.net/npm/modern-screenshot",
      "fonts.googleapis.com",
      "fonts.gstatic.com",
      "img.vietqr.io",
    ];

    const violations: string[] = [];
    for (const dirName of ["src", "public"]) {
      const targetDir = path.join(ROOT, dirName);
      if (!fs.existsSync(targetDir)) continue;
      for (const file of walkSourceFiles(targetDir)) {
        const content = fs.readFileSync(file, "utf8");
        for (const cdn of forbiddenCdns) {
          if (content.includes(cdn)) {
            violations.push(`${path.relative(ROOT, file)}: ${cdn}`);
          }
        }
      }
    }
    expect(violations).toEqual([]);
  });

  it("matches EMVCo CRC-16/CCITT-FALSE reference vector and handles large/100%-discount tuition calculations", () => {
    expect(crc16Ccitt("123456789")).toBe("29B1");

    const payload = buildVietQrPayload({
      bin: "970407",
      accountNo: "1903-1234-5678",
      amount: 15_000_000,
      purpose: "Đóng học phí tháng 12 - Lớp IELTS 7.5+ (rất dài hơn 30 ký tự)",
    });

    const parsed: Record<string, string> = {};
    let idx = 0;
    while (idx < payload.length) {
      const tag = payload.slice(idx, idx + 2);
      const len = parseInt(payload.slice(idx + 2, idx + 4), 10);
      const val = payload.slice(idx + 4, idx + 4 + len);
      expect(val.length).toBe(len);
      parsed[tag] = val;
      idx += 4 + len;
    }
    expect(parsed["00"]).toBe("01");
    expect(parsed["01"]).toBe("12");
    expect(parsed["53"]).toBe("704");
    expect(parsed["54"]).toBe("15000000");
    expect(parsed["58"]).toBe("VN");
    expect(parsed["63"]).toBe(crc16Ccitt(payload.slice(0, -4)));

    const largeSessions = new Map<string, TuitionSessionItem>([
      ["2026-11-01", { duration: 100, free: false, extraFreeHours: 0, isCustomDuration: true }],
    ]);
    const fullDiscount = summarizeTuitionSlip({
      sessions: largeSessions,
      tbdSessions: [],
      hourlyRate: 1_000_000,
      discountType: "percent",
      discountValue: 150,
    });
    expect(fullDiscount.subtotalAmount).toBe(100_000_000);
    expect(fullDiscount.discountAmount).toBe(100_000_000);
    expect(fullDiscount.finalAmount).toBe(0);

    expect(numberToVietnameseWords(1_000_000_000)).toBe("Một tỷ đồng chẵn.");
    expect(numberToEnglishWords(1_000_000_000)).toBe("One billion VND.");
    expect(numberToVietnameseWords(1_000_000_000_000_000_000)).not.toContain("undefined");
  });

  it("supports dark custom slip themes via --slip-card-bg and keeps mobile payment rows non-overflowing", () => {
    const lightVars = computeSlipCssVariables(DEFAULT_SLIP_COLORS);
    expect(lightVars["--slip-card-bg"]).toBe("#ffffff");

    const darkVars = computeSlipCssVariables({
      ...DEFAULT_SLIP_COLORS,
      sheetBg: "#0f172a",
      surface: "#1e293b",
      textMain: "#f8fafc",
      textMuted: "#94a3b8",
    });
    expect(darkVars["--slip-card-bg"]).toBe("rgba(255, 255, 255, 0.06)");
    expect(darkVars["--slip-border"]).toBe("rgba(255, 255, 255, 0.14)");

    const slipClientSrc = fs.readFileSync(
      path.join(ROOT, "src/components/admin/TuitionSlipClient.tsx"),
      "utf8",
    );
    expect(slipClientSrc).toContain(".slip-card-bg");
    // Only the white QR plaque (around 148px) may hardcode solid bg-white inside #invoiceSheet
    const bgWhiteLines = slipClientSrc
      .split(/\r?\n/)
      .filter((line) => /\bbg-white(?![\w/-])/.test(line));
    expect(bgWhiteLines).toHaveLength(1);
    expect(bgWhiteLines[0]).toContain("w-[148px]");

    // Bank & account holder values must use min-w-0 truncate to prevent narrow mobile overflow
    expect(slipClientSrc).toMatch(/min-w-0 truncate text-right[\s\S]*?\{bankName\}/);
    expect(slipClientSrc).toMatch(/min-w-0 truncate text-right[\s\S]*?accountName/);

    const pngExportSrc = fs.readFileSync(
      path.join(ROOT, "src/lib/admin/tuition-png-export.ts"),
      "utf8",
    );
    expect(pngExportSrc).toContain('const cardBg = vars["--slip-card-bg"]');
    // Only QR code light color and QR plaque may hardcode #ffffff
    const hexWhiteLines = pngExportSrc
      .split(/\r?\n/)
      .filter((line) => line.includes('"#ffffff"'));
    expect(hexWhiteLines.every((l) => /qr/i.test(l))).toBe(true);
  });
});
