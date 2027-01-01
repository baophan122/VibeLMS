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
});
