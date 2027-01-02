import { describe, expect, it } from "vitest";
import { MESSAGES, resolveNavLabel } from "@/lib/i18n/messages";
import {
  ALL_AUTO_CAPTURE_DECK_TITLES,
  formatDuplicateTitle,
  getAutoCaptureDeckDefaults,
  localizeAutoCardDefinition,
  localizeAutoNotification,
  localizeAutoVocabDeck,
} from "@/lib/i18n/auto-content";

function flattenKeys(obj: Record<string, unknown>, prefix = ""): string[] {
  const keys: string[] = [];
  for (const [k, v] of Object.entries(obj)) {
    const next = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === "object" && !Array.isArray(v)) {
      keys.push(...flattenKeys(v as Record<string, unknown>, next));
    } else {
      keys.push(next);
    }
  }
  return keys.sort();
}

describe("EN/VI i18n messages", () => {
  it("keeps identical keys between English and Vietnamese dictionaries", () => {
    const enKeys = flattenKeys(MESSAGES.en as unknown as Record<string, unknown>);
    const viKeys = flattenKeys(MESSAGES.vi as unknown as Record<string, unknown>);
    expect(viKeys).toEqual(enKeys);
  });

  it("translates default sidebar labels to Vietnamese while preserving custom admin names", () => {
    expect(resolveNavLabel("Vocabulary", "vocab", "vi")).toBe("Từ vựng");
    expect(resolveNavLabel("IELTS Practice", "ielts", "vi")).toBe("Luyện thi IELTS");
    expect(resolveNavLabel("Word Bank", "vocab", "vi")).toBe("Word Bank");
    expect(resolveNavLabel("Vocabulary", "vocab", "en")).toBe("Vocabulary");
  });

  it("enforces AGENTS.md UI copy bans across both EN and VI dictionaries", () => {
    const forbiddenPatterns = [
      /\bFSRS-?7\b/i,
      /\bPiperTTS\b/i,
      /\bZod\b/,
      /\bSQLite\b/i,
      /\bMediaRecorder\b/,
      /\bGotenberg\b/i,
      /\bPDF\.js\b/i,
      /\bMediabunny\b/i,
      /\bWebCodecs\b/i,
      /\.onnx\b/i,
      /\bMax\s+30\s*MB\s+per\s+file\b/i,
      /Tối đa\s+30\s*MB\s+mỗi tệp/i,
    ];

    const collectEntries = (obj: Record<string, unknown>, prefix = ""): Array<[string, string]> => {
      const out: Array<[string, string]> = [];
      for (const [k, v] of Object.entries(obj)) {
        const next = prefix ? `${prefix}.${k}` : k;
        if (v && typeof v === "object" && !Array.isArray(v)) {
          out.push(...collectEntries(v as Record<string, unknown>, next));
        } else if (typeof v === "string") {
          out.push([next, v]);
        }
      }
      return out;
    };

    const violations: string[] = [];
    for (const [locale, dict] of [
      ["en", MESSAGES.en],
      ["vi", MESSAGES.vi],
    ] as const) {
      for (const [key, val] of collectEntries(dict as unknown as Record<string, unknown>)) {
        for (const re of forbiddenPatterns) {
          if (re.test(val)) {
            violations.push(`${locale}.${key}: matched ${re} in "${val}"`);
          }
        }
      }
    }
    expect(violations).toEqual([]);
  });

  it("localizes auto-created IELTS capture decks, placeholder definitions, duplicate titles, and notifications in EN and VI", () => {
    const enDeck = getAutoCaptureDeckDefaults("en");
    const viDeck = getAutoCaptureDeckDefaults("vi");
    expect(ALL_AUTO_CAPTURE_DECK_TITLES).toContain(enDeck.title);
    expect(ALL_AUTO_CAPTURE_DECK_TITLES).toContain(viDeck.title);

    // EN-created deck dynamically translates to VI and vice versa
    expect(localizeAutoVocabDeck(enDeck, "vi")).toMatchObject({
      title: viDeck.title,
      description: viDeck.description,
      levelLabel: viDeck.levelLabel,
      topicTag: viDeck.topicTag,
    });
    expect(localizeAutoVocabDeck(viDeck, "en")).toMatchObject({
      title: enDeck.title,
      description: enDeck.description,
      levelLabel: enDeck.levelLabel,
      topicTag: enDeck.topicTag,
    });
    // Custom user decks are left untouched
    expect(localizeAutoVocabDeck({ title: "My Custom Deck", topicTag: "Science" }, "vi")).toEqual({
      title: "My Custom Deck",
      topicTag: "Science",
    });

    expect(localizeAutoCardDefinition(enDeck.placeholderDefinition, "vi")).toBe(
      viDeck.placeholderDefinition,
    );
    expect(localizeAutoCardDefinition(viDeck.placeholderDefinition, "en")).toBe(
      enDeck.placeholderDefinition,
    );

    expect(formatDuplicateTitle("Reading Passage 1", "en")).toBe("Reading Passage 1 (Copy)");
    expect(formatDuplicateTitle("Reading Passage 1", "vi")).toBe("Reading Passage 1 (Bản sao)");

    const notifVi = localizeAutoNotification(
      {
        title: "Minh joined as your 1-on-1 student",
        body: "Connected using your teacher code TCH-123456.",
      },
      "vi",
    );
    expect(notifVi.title).toContain("học viên 1-1");
    expect(notifVi.body).toContain("TCH-123456");
  });

  it("localizes every live API notification title and body template accurately in VI and normalizes arrows in EN", () => {
    const cases: Array<{
      input: { title: string; body: string };
      viTitleContains: string;
      viBodyContains: string;
    }> = [
      {
        input: {
          title: "Feedback published: Essay 1",
          body: "Score: 18/20 · 3 annotations",
        },
        viTitleContains: "Đã công bố nhận xét: Essay 1",
        viBodyContains: "Điểm: 18/20 · 3 nhận xét",
      },
      {
        input: {
          title: "Band Report Ready: Academic Mock 1",
          body: "Overall Band 7.5 (L:8.0 R:7.5 W:7.0 S:7.5)",
        },
        viTitleContains: "Đã có bảng điểm Band: Academic Mock 1",
        viBodyContains: "Điểm tổng Band 7.5 (Nghe: 8.0, Đọc: 7.5, Viết: 7.0, Nói: 7.5)",
      },
      {
        input: {
          title: "Revision requested: Writing Task 2",
          body: "Your teacher requested a revised draft.",
        },
        viTitleContains: "Yêu cầu chỉnh sửa: Writing Task 2",
        viBodyContains: "Giáo viên yêu cầu bạn chỉnh sửa và nộp lại bài.",
      },
      {
        input: {
          title: "An submitted Grammar Drill",
          body: "Ready for detailed annotation and grading in IELTS 7.0.",
        },
        viTitleContains: "An đã nộp bài Grammar Drill",
        viBodyContains: "Sẵn sàng chấm điểm và nhận xét chi tiết tại lớp IELTS 7.0.",
      },
      {
        input: {
          title: "An submitted Writing Homework",
          body: "Ready for detailed annotation and grading (1-on-1).",
        },
        viTitleContains: "An đã nộp bài Writing Homework",
        viBodyContains: "Sẵn sàng chấm điểm và nhận xét chi tiết (1-1).",
      },
      {
        input: {
          title: "An submitted Academic Mock 2",
          body: "Objective bands scored (L: 7.5, R: 7.0). Writing/Speaking awaiting grading.",
        },
        viTitleContains: "An đã nộp bài Academic Mock 2",
        viBodyContains: "Đã chấm phần trắc nghiệm (Nghe: 7.5, Đọc: 7.0). Phần Viết/Nói đang chờ chấm.",
      },
      {
        input: {
          title: "Request for IELTS 7.5 was declined",
          body: "Please contact your teacher or administrator if you have questions.",
        },
        viTitleContains: "Yêu cầu tham gia IELTS 7.5 đã bị từ chối",
        viBodyContains: "Vui lòng liên hệ giáo viên hoặc quản trị viên nếu bạn có thắc mắc.",
      },
      {
        input: {
          title: "Approved: Welcome to IELTS 7.5",
          body: "Your class enrollment request has been approved.",
        },
        viTitleContains: "Đã phê duyệt: Chào mừng bạn đến với IELTS 7.5",
        viBodyContains: "Yêu cầu tham gia lớp học của bạn đã được phê duyệt.",
      },
      {
        input: {
          title: "New Exercise: Vocabulary Quiz",
          body: "Due 5/12/2026",
        },
        viTitleContains: "Bài tập mới: Vocabulary Quiz",
        viBodyContains: "Hạn nộp 12/5/2026",
      },
      {
        input: {
          title: "New Exercise: Reading Practice",
          body: "Open for submission now.",
        },
        viTitleContains: "Bài tập mới: Reading Practice",
        viBodyContains: "Đã mở để nộp bài ngay bây giờ.",
      },
      {
        input: {
          title: "New IELTS Mock Test: Cambridge 19",
          body: "Ready in Exam or Practice Mode.",
        },
        viTitleContains: "Đề thi thử IELTS mới: Cambridge 19",
        viBodyContains: "Sẵn sàng ở chế độ Thi hoặc Luyện tập.",
      },
      {
        input: {
          title: "Speaking Clinic",
          body: "4 sessions scheduled in IELTS 7.0.",
        },
        viTitleContains: "Speaking Clinic",
        viBodyContains: "Đã lên lịch 4 buổi học tại lớp IELTS 7.0.",
      },
      {
        input: {
          title: "Speaking Clinic",
          body: "New class scheduled in IELTS 7.0.",
        },
        viTitleContains: "Speaking Clinic",
        viBodyContains: "Đã lên lịch buổi học mới tại lớp IELTS 7.0.",
      },
      {
        input: {
          title: "1-on-1 Coaching",
          body: "3 1-on-1 sessions scheduled by Ms. Lan.",
        },
        viTitleContains: "1-on-1 Coaching",
        viBodyContains: "Ms. Lan đã lên lịch 3 buổi học 1-1.",
      },
      {
        input: {
          title: "1-on-1 Coaching",
          body: "New 1-on-1 session scheduled by Ms. Lan.",
        },
        viTitleContains: "1-on-1 Coaching",
        viBodyContains: "Ms. Lan đã lên lịch buổi học 1-1 mới.",
      },
      {
        input: {
          title: "Minh requested a class switch",
          body: "Foundation A2 -> IELTS 6.5",
        },
        viTitleContains: "Minh đã gửi yêu cầu chuyển lớp",
        viBodyContains: "Foundation A2 → IELTS 6.5",
      },
    ];

    for (const c of cases) {
      const vi = localizeAutoNotification(c.input, "vi");
      expect(vi.title).toContain(c.viTitleContains);
      expect(vi.body).toContain(c.viBodyContains);
    }

    // EN arrow normalization
    const enSwitch = localizeAutoNotification(
      { title: "Minh requested a class switch", body: "Foundation A2 -> IELTS 6.5" },
      "en",
    );
    expect(enSwitch.body).toBe("Foundation A2 → IELTS 6.5");
  });

  it("forbids accidental double spaces across all EN and VI MESSAGES strings", () => {
    const collectEntries = (obj: Record<string, unknown>, prefix = ""): Array<[string, string]> => {
      const out: Array<[string, string]> = [];
      for (const [k, v] of Object.entries(obj)) {
        const next = prefix ? `${prefix}.${k}` : k;
        if (v && typeof v === "object" && !Array.isArray(v)) {
          out.push(...collectEntries(v as Record<string, unknown>, next));
        } else if (typeof v === "string") {
          out.push([next, v]);
        }
      }
      return out;
    };

    const violations: string[] = [];
    for (const [locale, dict] of [
      ["en", MESSAGES.en],
      ["vi", MESSAGES.vi],
    ] as const) {
      for (const [key, val] of collectEntries(dict as unknown as Record<string, unknown>)) {
        if (val.includes("  ")) {
          violations.push(`${locale}.${key}: ${JSON.stringify(val)}`);
        }
      }
    }

    expect(violations).toEqual([]);
  });

  it("enforces standardized Vietnamese terminology ('lượt làm', never 'lần làm') in MESSAGES.vi", () => {
    const collectEntries = (obj: Record<string, unknown>, prefix = ""): Array<[string, string]> => {
      const out: Array<[string, string]> = [];
      for (const [k, v] of Object.entries(obj)) {
        const next = prefix ? `${prefix}.${k}` : k;
        if (v && typeof v === "object" && !Array.isArray(v)) {
          out.push(...collectEntries(v as Record<string, unknown>, next));
        } else if (typeof v === "string") {
          out.push([next, v]);
        }
      }
      return out;
    };

    const violations: string[] = [];
    for (const [key, val] of collectEntries(MESSAGES.vi as unknown as Record<string, unknown>)) {
      if (/lần làm/i.test(val)) {
        violations.push(`vi.${key}: ${JSON.stringify(val)}`);
      }
    }

    expect(violations).toEqual([]);
  });
});
