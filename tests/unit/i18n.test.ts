import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { MESSAGES } from "@/lib/i18n/all-messages";
import { loadLocaleMessages, resolveNavLabel } from "@/lib/i18n/messages";
import {
  ALL_AUTO_CAPTURE_DECK_TITLES,
  formatDuplicateTitle,
  getAutoCaptureDeckDefaults,
  localizeAutoCardDefinition,
  localizeAutoDeckTitle,
  localizeAutoDeckTopic,
  localizeAutoNotification,
  localizeAutoVocabDeck,
} from "@/lib/i18n/auto-content";
import {
  formatCountUnit,
  localizeAuditAction,
  localizeAuditTarget,
  pickCountUnit,
  revisionActionLabel,
} from "@/lib/i18n/helpers";
import {
  SPEAKING_RUBRIC,
  WRITING_TASK_1_RUBRIC,
  WRITING_TASK_2_RUBRIC,
} from "@/lib/ielts/rubrics";
import { formatFsrsInterval, previewFsrs7Intervals } from "@/lib/vocab/fsrs7";
import { parseQuestionsImport } from "@/lib/importers/question-importer";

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

  it("prevents client components from statically importing MESSAGES, all-messages, en, or vi", () => {
    const srcRoot = path.resolve(process.cwd(), "src");
    const clientFiles: string[] = [];

    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          walk(full);
        } else if (/\.(ts|tsx)$/.test(entry.name)) {
          clientFiles.push(full);
        }
      }
    };
    walk(srcRoot);

    const violations: string[] = [];
    const forbiddenImportRe =
      /^\s*import\s+(?!type\b)[\s\S]*?\bfrom\s+["'](?:@\/lib\/i18n\/(?:all-messages|en|vi)|[^"']*all-messages)["']/m;
    const forbiddenMessagesSymbolRe =
      /^\s*import\s+(?!type\b)\{[^}]*\bMESSAGES\b[^}]*\}\s+from\s+["'][^"']+["']/m;

    for (const filePath of clientFiles) {
      const content = fs.readFileSync(filePath, "utf8");
      const trimmed = content.trimStart();
      if (!trimmed.startsWith('"use client"') && !trimmed.startsWith("'use client'")) {
        continue;
      }
      const rel = path.relative(process.cwd(), filePath);
      if (forbiddenImportRe.test(content) || forbiddenMessagesSymbolRe.test(content)) {
        violations.push(rel);
      }
    }

    expect(violations).toEqual([]);

    const messagesEntry = fs.readFileSync(
      path.resolve(srcRoot, "lib/i18n/messages.ts"),
      "utf8",
    );
    expect(messagesEntry).not.toMatch(/^\s*import\s+[^\n]*["']\.\/(?:en|vi)["']/m);
    expect(messagesEntry).not.toMatch(/\bexport\s+(?:const|let|var|\{[^}]*\bMESSAGES\b)/);
  });

  it("prevents client components from transitively importing en, vi, all-messages, or MESSAGES", () => {
    const srcRoot = path.resolve(process.cwd(), "src");
    const allTsFiles: string[] = [];

    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          walk(full);
        } else if (/\.(ts|tsx)$/.test(entry.name)) {
          allTsFiles.push(full);
        }
      }
    };
    walk(srcRoot);

    const resolveMod = (fromFile: string, spec: string): string | null => {
      let base: string | null = null;
      if (spec.startsWith("@/")) {
        base = path.join(srcRoot, spec.slice(2));
      } else if (spec.startsWith("./") || spec.startsWith("../")) {
        base = path.resolve(path.dirname(fromFile), spec);
      } else {
        return null;
      }
      for (const c of [
        base,
        `${base}.ts`,
        `${base}.tsx`,
        `${base}.js`,
        `${base}.jsx`,
        path.join(base, "index.ts"),
        path.join(base, "index.tsx"),
      ]) {
        if (fs.existsSync(c) && fs.statSync(c).isFile()) return path.normalize(c);
      }
      return null;
    };

    const parsed = new Map<
      string,
      { isClient: boolean; specs: Array<{ spec: string; importsMessages: boolean }> }
    >();

    for (const filePath of allTsFiles) {
      const code = fs.readFileSync(filePath, "utf8");
      const sf = ts.createSourceFile(filePath, code, ts.ScriptTarget.Latest, true);
      const first = sf.statements[0];
      const isClient = Boolean(
        first &&
          ts.isExpressionStatement(first) &&
          ts.isStringLiteral(first.expression) &&
          first.expression.text === "use client",
      );
      const specs: Array<{ spec: string; importsMessages: boolean }> = [];
      const visit = (node: ts.Node) => {
        if (ts.isImportDeclaration(node) && !node.importClause?.isTypeOnly && ts.isStringLiteral(node.moduleSpecifier)) {
          let importsMessages = false;
          if (node.importClause?.namedBindings && ts.isNamedImports(node.importClause.namedBindings)) {
            importsMessages = node.importClause.namedBindings.elements.some(
              (el) => !el.isTypeOnly && (el.propertyName?.text ?? el.name.text) === "MESSAGES",
            );
          }
          specs.push({ spec: node.moduleSpecifier.text, importsMessages });
        } else if (
          ts.isExportDeclaration(node) &&
          !node.isTypeOnly &&
          node.moduleSpecifier &&
          ts.isStringLiteral(node.moduleSpecifier)
        ) {
          let importsMessages = false;
          if (node.exportClause && ts.isNamedExports(node.exportClause)) {
            importsMessages = node.exportClause.elements.some(
              (el) => !el.isTypeOnly && (el.propertyName?.text ?? el.name.text) === "MESSAGES",
            );
          }
          specs.push({ spec: node.moduleSpecifier.text, importsMessages });
        }
        ts.forEachChild(node, visit);
      };
      visit(sf);
      parsed.set(path.normalize(filePath), { isClient, specs });
    }

    const forbiddenTargets = new Set([
      path.normalize(path.join(srcRoot, "lib/i18n/en.ts")),
      path.normalize(path.join(srcRoot, "lib/i18n/vi.ts")),
      path.normalize(path.join(srcRoot, "lib/i18n/all-messages.ts")),
    ]);

    const violations: string[] = [];
    for (const [entryFile, entryInfo] of parsed.entries()) {
      if (!entryInfo.isClient) continue;
      const visited = new Set<string>();
      const queue: Array<{ file: string; chain: string[] }> = [
        { file: entryFile, chain: [path.relative(process.cwd(), entryFile)] },
      ];
      while (queue.length > 0) {
        const cur = queue.shift()!;
        if (visited.has(cur.file)) continue;
        visited.add(cur.file);
        const info = parsed.get(cur.file);
        if (!info) continue;
        for (const imp of info.specs) {
          if (imp.importsMessages) {
            violations.push(`${cur.chain.join(" -> ")} imports MESSAGES from "${imp.spec}"`);
          }
          const resolved = resolveMod(cur.file, imp.spec);
          if (!resolved) continue;
          if (forbiddenTargets.has(resolved)) {
            violations.push(
              `${cur.chain.join(" -> ")} -> ${path.relative(process.cwd(), resolved)}`,
            );
          } else if (!visited.has(resolved)) {
            queue.push({
              file: resolved,
              chain: [...cur.chain, path.relative(process.cwd(), resolved)],
            });
          }
        }
      }
    }

    expect(violations).toEqual([]);
  });

  it("dynamically loads per-locale message bundles and includes v6.2.0 keys", async () => {
    const [enDict, viDict] = await Promise.all([
      loadLocaleMessages("en"),
      loadLocaleMessages("vi"),
    ]);
    expect(enDict).toBe(MESSAGES.en);
    expect(viDict).toBe(MESSAGES.vi);
    expect(enDict.common.deletedUser).toBe("Deleted user");
    expect(viDict.common.deletedUser).toBe("Người dùng đã xóa");
    expect(enDict.builderDraft.restoreBtn).toBeTruthy();
    expect(enDict.tuition.appTitle).toBeTruthy();
  });

  it("preserves legacy auto-capture deck backward compatibility and localizes audit/count/fsrs/rubric/importer helpers", async () => {
    expect(ALL_AUTO_CAPTURE_DECK_TITLES).toContain("IELTS Practice Highlights");
    expect(ALL_AUTO_CAPTURE_DECK_TITLES).toContain("Từ vựng lưu từ Luyện thi IELTS");
    expect(localizeAutoDeckTitle("IELTS Practice Highlights", "en")).toBe("Saved Study Words");
    expect(localizeAutoDeckTitle("IELTS Practice Highlights", "vi")).toBe("Từ vựng đã lưu khi học");
    expect(localizeAutoDeckTitle("Từ vựng lưu từ Luyện thi IELTS", "en")).toBe("Saved Study Words");
    expect(
      localizeAutoVocabDeck(
        {
          title: "IELTS Practice Highlights",
          description: "Words and phrases captured directly during IELTS Practice Mode sessions.",
          topicTag: "IELTS Practice",
        },
        "vi",
      ),
    ).toEqual({
      title: "Từ vựng đã lưu khi học",
      description: "Các từ và cụm từ bạn lưu nhanh trong quá trình đọc, nghe và luyện tập.",
      topicTag: "Từ đã lưu",
    });
    // Regular non-capture decks with topicTag "IELTS Practice" remain localized as IELTS Practice
    expect(localizeAutoDeckTopic("IELTS Practice", "vi")).toBe("Luyện thi IELTS");

    // Helper coverage
    expect(revisionActionLabel("REGRADED", MESSAGES.vi)).toBe("Đã chấm lại");
    expect(revisionActionLabel("REGRADED", MESSAGES.en)).toBe("Regraded");
    expect(localizeAuditAction("SETTINGS_UPDATED", "vi")).toBe("Cập nhật cài đặt");
    expect(localizeAuditAction("OFFLOAD_FILES_TO_DRIVE", "en")).toBe("Files moved to Google Drive");
    expect(localizeAuditTarget("SiteSetting:default", "vi")).toBe("Cài đặt hệ thống");
    expect(localizeAuditTarget("SiteSetting:default", "en")).toBe("Platform Settings");
    expect(formatCountUnit(1, "student", "students", "en")).toBe("1 student");
    expect(formatCountUnit(3, "student", "students", "en")).toBe("3 students");
    expect(pickCountUnit(1, "học viên", "học viên", "vi")).toBe("học viên");

    // Rubric labelVi must not duplicate shortLabel suffixes like (TA)/(CC)/(P)
    for (const rubric of [WRITING_TASK_1_RUBRIC, WRITING_TASK_2_RUBRIC, SPEAKING_RUBRIC]) {
      for (const c of rubric) {
        expect(c.labelVi).not.toMatch(/\([A-Z]{1,3}\)$/);
      }
    }

    // FSRS interval localization (vi vs en default)
    const now = new Date("2026-12-27T05:00:00Z");
    expect(formatFsrsInterval(new Date(now.getTime() + 10 * 60_000), now, "vi")).toBe("10 phút");
    expect(formatFsrsInterval(new Date(now.getTime() + 2 * 3600_000), now, "vi")).toBe("2 giờ");
    expect(formatFsrsInterval(new Date(now.getTime() + 4 * 86400_000), now, "vi")).toBe("4 ngày");
    expect(formatFsrsInterval(new Date(now.getTime() + 45 * 86400_000), now, "vi")).toBe("1.5 tháng");
    expect(formatFsrsInterval(new Date(now.getTime() + 438 * 86400_000), now, "vi")).toBe("1.2 năm");
    const viPreviews = await previewFsrs7Intervals(null, "c_vi", now, "vi");
    expect(viPreviews[1]).toMatch(/phút|giờ|ngày/);

    // Localized question-importer diagnostics without raw enums or Zod strings
    const viImportErr = parseQuestionsImport(
      JSON.stringify([{ type: "SINGLE_CHOICE", prompt: "Pick one", options: ["Only one"] }]),
      "json",
      "vi",
    );
    expect(viImportErr.errors[0]).toContain("Dòng 1:");
    expect(viImportErr.errors[0]).toContain("Chọn một đáp án");
    expect(viImportErr.errors[0]).not.toContain("SINGLE_CHOICE");

    const enImportErr = parseQuestionsImport(
      JSON.stringify([{ type: "SINGLE_CHOICE", prompt: "   " }]),
      "json",
      "en",
    );
    expect(enImportErr.errors[0]).toBe("Row 1: missing question prompt.");
  });
});
