import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { resolveAppOrigin } from "@/lib/security/origin";
import { encryptSecret, decryptSecret } from "@/lib/security/secret-box";
import { checkRateLimit, getClientIp, resetRateLimitBuckets } from "@/lib/security/rate-limit";
import { escapeInlineScriptJson, isValidTuitionDateKey } from "@/lib/admin/tuition-bridge";
import { resolveWritingTaskSlots } from "@/lib/ielts/writing-slots";
import { rawToListeningBand, rawToReadingBand } from "@/lib/ielts/band-conversion";
import { validateUploadFile } from "@/lib/storage/validation";
import {
  AssignIeltsSchema,
  IeltsTestInputSchema,
  LoginSchema,
  QuestionGroupInputSchema,
  QuestionInputSchema,
} from "@/lib/schemas";
import {
  createDriveUploadSession,
  deleteDriveUploadSession,
  getDriveUploadSession,
} from "@/lib/storage/drive-upload-sessions";

describe("Security, origin, and domain hardening", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    resetRateLimitBuckets();
  });

  describe("resolveAppOrigin", () => {
    it("prefers explicit APP_URL over headers and DOMAIN", () => {
      vi.stubEnv("APP_URL", "https://lms.example.org/");
      vi.stubEnv("DOMAIN", "other.example.org");
      const req = new Request("http://127.0.0.1:3000/api/auth/login", {
        headers: { "x-forwarded-host": "evil.attacker.test", "x-forwarded-proto": "https" },
      });
      expect(resolveAppOrigin(req, { strict: true })).toBe("https://lms.example.org");
    });

    it("falls back to DOMAIN with https when APP_URL is unset", () => {
      vi.stubEnv("APP_URL", "");
      vi.stubEnv("DOMAIN", "lms.school.vn");
      const req = new Request("http://127.0.0.1:3000/api/admin/gdrive/auth", {
        headers: { host: "evil.attacker.test" },
      });
      expect(resolveAppOrigin(req, { strict: true })).toBe("https://lms.school.vn");
    });

    it("rejects malformed host headers and untrusted strict hosts in production", () => {
      vi.stubEnv("APP_URL", "");
      vi.stubEnv("DOMAIN", "lms.example.com");
      vi.stubEnv("NODE_ENV", "production");
      const poisoned = new Request("http://127.0.0.1:3000/api/auth/forgot-password", {
        headers: { "x-forwarded-host": "evil.com/phish@good.com", "x-forwarded-proto": "https" },
      });
      expect(resolveAppOrigin(poisoned, { strict: true })).toBe("http://127.0.0.1:3000");

      const untrustedProd = new Request("http://127.0.0.1:3000/api/auth/forgot-password", {
        headers: { "x-forwarded-host": "evil.attacker.test", "x-forwarded-proto": "https" },
      });
      expect(resolveAppOrigin(untrustedProd, { strict: true })).toBe("http://127.0.0.1:3000");
    });

    it("uses validated forwarded proto/host for non-strict OAuth callback when APP_URL/DOMAIN unset", () => {
      vi.stubEnv("APP_URL", "");
      vi.stubEnv("DOMAIN", "");
      const req = new Request("http://127.0.0.1:3000/api/admin/gdrive/auth", {
        headers: { "x-forwarded-proto": "https", "x-forwarded-host": "lms.baophan.id.vn" },
      });
      expect(resolveAppOrigin(req)).toBe("https://lms.baophan.id.vn");
    });
  });

  describe("secret-box encryption", () => {
    it("round-trips secrets cleanly with explicit key and ignores blank values", () => {
      vi.stubEnv("DRIVE_ENCRYPTION_KEY", "test-secret-key-32-chars-minimum-12345");
      const enc = encryptSecret("my-refresh-token");
      expect(enc.startsWith("enc:v1:")).toBe(true);
      expect(decryptSecret(enc)).toBe("my-refresh-token");
      expect(encryptSecret("   ")).toBe("");
    });
  });

  describe("rate-limit & proxy IP trust", () => {
    it("honors TRUST_PROXY_HEADERS=false to ignore spoofable headers", () => {
      vi.stubEnv("TRUST_PROXY_HEADERS", "false");
      const req = new Request("http://localhost:3000/api/auth/login", {
        headers: { "x-real-ip": "1.2.3.4", "x-forwarded-for": "5.6.7.8" },
      });
      expect(getClientIp(req)).toBe("local");
    });

    it("enforces sliding window limits and returns retryAfterSec", () => {
      expect(checkRateLimit("test-k", 2, 60_000).allowed).toBe(true);
      expect(checkRateLimit("test-k", 2, 60_000).allowed).toBe(true);
      const third = checkRateLimit("test-k", 2, 60_000);
      expect(third.allowed).toBe(false);
      expect(third.retryAfterSec).toBeGreaterThan(0);
    });
  });

  describe("tuition bridge XSS & date-key escaping", () => {
    it("escapes script-breaking characters and line separators in inline JSON", () => {
      const payload = { name: "</script><script>alert(1)</script>&\u2028\u2029" };
      const encoded = escapeInlineScriptJson(payload);
      expect(encoded).not.toContain("</script>");
      expect(encoded).not.toContain("<");
      expect(encoded).not.toContain(">");
      expect(encoded).not.toContain("&");
      expect(encoded).toContain("\\u003c/script\\u003e");
      expect(encoded).toContain("\\u2028");
      expect(encoded).toContain("\\u2029");
    });

    it("validates strict YYYY-MM-DD sessionMap keys", () => {
      expect(isValidTuitionDateKey("2027-01-15")).toBe(true);
      expect(isValidTuitionDateKey("2027-1-15")).toBe(false);
      expect(isValidTuitionDateKey("2027-01-15' onclick='alert(1)")).toBe(false);
      expect(isValidTuitionDateKey(null)).toBe(false);
    });
  });

  describe("writing task slot alignment", () => {
    it("maps single Task 2 only tests to slot 2 consistently", () => {
      const res = resolveWritingTaskSlots([{ label: "Writing Task 2 — Opinion Essay" }]);
      expect(res.task1).toBeNull();
      expect(res.task2?.label).toContain("Task 2");
      expect(res.slots).toEqual([{ item: { label: "Writing Task 2 — Opinion Essay" }, slot: 2 }]);
    });

    it("preserves explicit Task 1 / Task 2 labels even if reversed in order", () => {
      const res = resolveWritingTaskSlots([
        { label: "Writing Task 2" },
        { label: "Writing Task 1" },
      ]);
      expect(res.task1?.label).toBe("Writing Task 1");
      expect(res.task2?.label).toBe("Writing Task 2");
      expect(res.slots.map((s) => s.slot)).toEqual([2, 1]);
    });
  });

  describe("scaled IELTS band conversion (maxScore !== 40)", () => {
    it("scales partial Listening and Reading tests proportionally to 40", () => {
      expect(rawToListeningBand(15, 20)).toBe(rawToListeningBand(30, 40));
      expect(rawToReadingBand(15, "ACADEMIC", 20)).toBe(rawToReadingBand(30, "ACADEMIC", 40));
      expect(rawToReadingBand(18, "GENERAL_TRAINING", 20)).toBe(rawToReadingBand(36, "GENERAL_TRAINING", 40));
    });
  });

  describe("SVG upload validation policy", () => {
    const cleanSvg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><circle r="10"/></svg>');
    const xssSvg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"></svg>');

    it("rejects SVG uploads when allowSvg is false (non-admin users)", () => {
      const res = validateUploadFile("IMAGE", "diagram.svg", "image/svg+xml", cleanSvg, undefined, {
        allowSvg: false,
      });
      expect(res.ok).toBe(false);
    });

    it("allows clean SVG for admin and rejects event-handler SVG", () => {
      expect(
        validateUploadFile("IMAGE", "logo.svg", "image/svg+xml", cleanSvg, undefined, {
          allowSvg: true,
        }).ok,
      ).toBe(true);
      expect(
        validateUploadFile("IMAGE", "bad.svg", "image/svg+xml", xssSvg, undefined, {
          allowSvg: true,
        }).ok,
      ).toBe(false);
    });

    it("rejects XML numeric entities, data:text/html, data:image/svg+xml, and <use>/<set>/<animate> href vectors", () => {
      const dangerousPayloads = [
        '<svg xmlns="http://www.w3.org/2000/svg"><a href="&#x6a;avascript:alert(1)"><rect width="5" height="5"/></a></svg>',
        '<svg xmlns="http://www.w3.org/2000/svg"><text>&#106;avascript</text></svg>',
        '<?xml version="1.0"?><!DOCTYPE svg [<!ENTITY xxe SYSTEM "file:///etc/passwd">]><svg>&xxe;</svg>',
        '<svg xmlns="http://www.w3.org/2000/svg"><a href="data:text/html,<svg/>"><rect/></a></svg>',
        '<svg xmlns="http://www.w3.org/2000/svg"><image href="data:image/svg+xml;base64,PHN2Zz4="/></svg>',
        '<svg xmlns="http://www.w3.org/2000/svg"><use href="https://evil.test/x.svg#id"/></svg>',
        '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"><use xlink:href="#icon"/></svg>',
        '<svg xmlns="http://www.w3.org/2000/svg"><set attributeName="href" to="https://evil.test"/></svg>',
        '<svg xmlns="http://www.w3.org/2000/svg"><animate attributeName="xlink:href" values="https://evil.test"/></svg>',
        '<svg xmlns="http://www.w3.org/2000/svg"><animateTransform href="#x" attributeName="transform"/></svg>',
        '<svg xmlns="http://www.w3.org/2000/svg"><animate attributeName="onbegin" values="alert(1)"/></svg>',
      ];

      for (const payload of dangerousPayloads) {
        const res = validateUploadFile(
          "IMAGE",
          "vector.svg",
          "image/svg+xml",
          Buffer.from(payload),
          undefined,
          { allowSvg: true },
        );
        expect(res.ok, `Expected rejection for: ${payload}`).toBe(false);
      }

      const richCleanSvg = Buffer.from(
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><defs><linearGradient id="g"><stop offset="0%" stop-color="#1D4E89"/></linearGradient></defs><path d="M0 0h24v24z" fill="url(#g)"/></svg>',
      );
      expect(
        validateUploadFile("IMAGE", "brand.svg", "image/svg+xml", richCleanSvg, undefined, {
          allowSvg: true,
        }).ok,
      ).toBe(true);
    });
  });

  describe("Zod schema bounds and IELTS date normalization", () => {
    it("enforces LoginSchema password max length of 128", () => {
      expect(
        LoginSchema.safeParse({ email: "user@example.com", password: "a".repeat(128) }).success,
      ).toBe(true);
      expect(
        LoginSchema.safeParse({ email: "user@example.com", password: "a".repeat(129) }).success,
      ).toBe(false);
    });

    it("normalizes bare YYYY-MM-DD dates in AssignIeltsSchema consistently with AssignExerciseSchema", () => {
      expect(
        AssignIeltsSchema.safeParse({
          classroomId: "cls_1",
          openAt: "2027-03-10T14:00:00.000Z",
          dueAt: "2027-03-10",
        }).success,
      ).toBe(true);

      expect(
        AssignIeltsSchema.safeParse({
          classroomId: "cls_1",
          openAt: "2027-03-11",
          dueAt: "2027-03-10",
        }).success,
      ).toBe(false);
    });

    it("enforces array and metadata size bounds on question/group/test schemas", () => {
      const tooManyAnswers = QuestionInputSchema.safeParse({
        type: "SHORT_ANSWER",
        prompt: "Fill blank",
        acceptedAnswers: Array.from({ length: 51 }, (_, i) => `ans_${i}`),
      });
      expect(tooManyAnswers.success).toBe(false);

      const oversizedMeta = QuestionGroupInputSchema.safeParse({
        promptMeta: { blob: "x".repeat(33_000) },
        questions: [{ type: "SHORT_ANSWER", prompt: "Q1" }],
      });
      expect(oversizedMeta.success).toBe(false);

      const tooManySections = IeltsTestInputSchema.safeParse({
        title: "Full Mock Test",
        module: "ACADEMIC",
        sections: Array.from({ length: 5 }, () => ({
          skill: "READING",
          durationSec: 3600,
          groups: [{ questions: [{ type: "SHORT_ANSWER", prompt: "Q1" }] }],
        })),
      });
      expect(tooManySections.success).toBe(false);
    });
  });

  describe("drive upload session eviction", () => {
    it("evicts oldest idle session instead of locking out a user after 5 abandoned tabs", () => {
      const createdIds: string[] = [];
      for (let i = 0; i < 6; i++) {
        const s = createDriveUploadSession({
          userId: "teacher-evict-test",
          category: "VIDEO",
          originalName: `clip-${i}.mp4`,
          safeExt: ".mp4",
          mimeType: "video/mp4",
          sizeBytes: 40 * 1024 * 1024,
          folderId: "folder-1234567890",
          uploadUri: `https://example.invalid/upload/${i}`,
          expectedHeaderBytes: Buffer.from([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70]),
          materialMeta: null,
        });
        createdIds.push(s.id);
      }
      // First session should have been evicted to make room for the 6th
      expect(getDriveUploadSession(createdIds[0])).toBeNull();
      expect(getDriveUploadSession(createdIds[5])).not.toBeNull();
      for (const id of createdIds) deleteDriveUploadSession(id);
    });
  });

  // Guard #22: API route body parsing safety guard (no bare request.json() / request.formData())
  describe("API route body parsing guard (Guard #22)", () => {
    function collectTsFiles(dir: string, out: string[] = []): string[] {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          collectTsFiles(full, out);
        } else if (entry.name.endsWith(".ts")) {
          out.push(full);
        }
      }
      return out;
    }

    function stripCommentsPreservingLines(src: string): string {
      let out = "";
      let quote: string | null = null;
      for (let i = 0; i < src.length; i++) {
        const ch = src[i];
        const next = src[i + 1];
        if (quote) {
          out += ch;
          if (ch === "\\" && i + 1 < src.length) {
            out += src[++i];
            continue;
          }
          if (ch === quote) quote = null;
          continue;
        }
        if (ch === "/" && next === "/") {
          out += "  ";
          i += 2;
          while (i < src.length && src[i] !== "\n" && src[i] !== "\r") {
            out += " ";
            i++;
          }
          if (i < src.length) out += src[i];
          continue;
        }
        if (ch === "/" && next === "*") {
          out += "  ";
          i += 2;
          while (i < src.length && !(src[i] === "*" && src[i + 1] === "/")) {
            out += src[i] === "\n" || src[i] === "\r" ? src[i] : " ";
            i++;
          }
          if (i < src.length) {
            out += "  ";
            i++;
          }
          continue;
        }
        if (ch === '"' || ch === "'" || ch === "`") {
          quote = ch;
        }
        out += ch;
      }
      return out;
    }

    it("forbids bare request.json(), req.json(), request.formData(), and req.formData() calls across src/app/api/**/*.ts", () => {
      const root = process.cwd();
      const apiFiles = collectTsFiles(path.join(root, "src/app/api")).sort();
      expect(apiFiles.length).toBeGreaterThan(0);

      const jsonViolations: string[] = [];
      const formDataViolations: string[] = [];
      const bareJsonRe = /\b(?:request|req)\s*\.\s*json\s*\(/;
      const bareFormDataRe = /\b(?:request|req)\s*\.\s*formData\s*\(/;

      for (const file of apiFiles) {
        const rel = path.relative(root, file).replace(/\\/g, "/");
        if (rel === "src/lib/auth/guards.ts") continue;
        const lines = stripCommentsPreservingLines(fs.readFileSync(file, "utf8")).split(/\r?\n/);
        for (let i = 0; i < lines.length; i++) {
          const line = lines[i];
          if (bareJsonRe.test(line)) {
            jsonViolations.push(`${rel}:${i + 1}: ${line.trim()}`);
          }
          if (bareFormDataRe.test(line)) {
            formDataViolations.push(`${rel}:${i + 1}: ${line.trim()}`);
          }
        }
      }

      expect(jsonViolations).toEqual([]);
      expect(formDataViolations).toEqual([]);
    });
  });
});
