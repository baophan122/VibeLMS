import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import {
  extractDriveFolderId,
  isValidDriveFolderInput,
  resolveUploadDestination,
} from "@/lib/storage/gdrive-config";
import { encryptSecret, decryptSecret } from "@/lib/security/secret-box";
import { makeDriveStorageKey, parseDriveStorageKey } from "@/lib/storage/gdrive";
import { validateUploadHeader } from "@/lib/storage/validation";

const MB = 1024 * 1024;

describe("Google Drive folder ID parsing", () => {
  it("extracts folder IDs from raw IDs and Drive URLs", () => {
    expect(extractDriveFolderId("1AbCdEfGhIjKlMnOpQrStUvWxYz")).toBe(
      "1AbCdEfGhIjKlMnOpQrStUvWxYz",
    );
    expect(
      extractDriveFolderId(
        "https://drive.google.com/drive/folders/1AbCdEfGhIjKlMnOpQrStUvWxYz?usp=sharing",
      ),
    ).toBe("1AbCdEfGhIjKlMnOpQrStUvWxYz");
    expect(
      extractDriveFolderId("https://drive.google.com/open?id=1XyZ_9876543210-abcd"),
    ).toBe("1XyZ_9876543210-abcd");
    expect(extractDriveFolderId("   ")).toBe("");
    expect(extractDriveFolderId("not-valid")).toBe("");
  });

  it("validates blank or valid folder inputs and rejects malformed strings", () => {
    expect(isValidDriveFolderInput("")).toBe(true);
    expect(isValidDriveFolderInput("https://drive.google.com/drive/folders/1AbCdEfGhIjKlMnOp")).toBe(true);
    expect(isValidDriveFolderInput("https://example.com/nope")).toBe(false);
    expect(isValidDriveFolderInput("short")).toBe(false);
  });
});

describe("resolveUploadDestination", () => {
  const activeDrive = {
    enabled: true,
    connected: true,
    thresholdMb: 30,
    maxUploadSizeMb: 300,
    videosFolderId: "vid_folder_1234567890",
    documentsFolderId: "doc_folder_1234567890",
  };

  it("keeps files <= 30 MB on local disk even when Drive is enabled", () => {
    expect(
      resolveUploadDestination({
        category: "VIDEO",
        sizeBytes: 30 * MB,
        localMaxMb: 30,
        drive: activeDrive,
      }),
    ).toEqual({ destination: "LOCAL", maxBytes: 30 * MB });

    expect(
      resolveUploadDestination({
        category: "DOCUMENT",
        sizeBytes: 12 * MB,
        localMaxMb: 30,
        drive: activeDrive,
      }),
    ).toEqual({ destination: "LOCAL", maxBytes: 30 * MB });
  });

  it("routes videos > 30 MB (up to 300 MB) to the designated Videos folder", () => {
    expect(
      resolveUploadDestination({
        category: "VIDEO",
        sizeBytes: 30 * MB + 1,
        localMaxMb: 30,
        drive: activeDrive,
      }),
    ).toEqual({
      destination: "GDRIVE",
      folderId: "vid_folder_1234567890",
      maxBytes: 300 * MB,
    });

    expect(
      resolveUploadDestination({
        category: "VIDEO",
        sizeBytes: 300 * MB,
        localMaxMb: 30,
        drive: activeDrive,
      }),
    ).toEqual({
      destination: "GDRIVE",
      folderId: "vid_folder_1234567890",
      maxBytes: 300 * MB,
    });
  });

  it("routes documents > 30 MB (up to 300 MB) to the designated Documents folder", () => {
    expect(
      resolveUploadDestination({
        category: "DOCUMENT",
        sizeBytes: 85 * MB,
        localMaxMb: 30,
        drive: activeDrive,
      }),
    ).toEqual({
      destination: "GDRIVE",
      folderId: "doc_folder_1234567890",
      maxBytes: 300 * MB,
    });
  });

  it("rejects files > 300 MB or non-offload categories > 30 MB", () => {
    const tooBig = resolveUploadDestination({
      category: "VIDEO",
      sizeBytes: 301 * MB,
      localMaxMb: 30,
      drive: activeDrive,
    });
    expect(tooBig.destination).toBe("REJECT");

    const bigAudio = resolveUploadDestination({
      category: "AUDIO",
      sizeBytes: 40 * MB,
      localMaxMb: 30,
      drive: activeDrive,
    });
    expect(bigAudio.destination).toBe("REJECT");
  });

  it("rejects Drive routing when designated folder is missing or Drive is disconnected", () => {
    const missingFolder = resolveUploadDestination({
      category: "DOCUMENT",
      sizeBytes: 50 * MB,
      localMaxMb: 30,
      drive: { ...activeDrive, documentsFolderId: "" },
    });
    expect(missingFolder.destination).toBe("REJECT");

    const disconnected = resolveUploadDestination({
      category: "VIDEO",
      sizeBytes: 50 * MB,
      localMaxMb: 30,
      drive: { ...activeDrive, connected: false },
    });
    expect(disconnected.destination).toBe("REJECT");
  });
});

describe("Secret encryption & storage keys", () => {
  it("encrypts and decrypts secrets round-trip with randomized IVs", () => {
    const enc1 = encryptSecret("my-refresh-token-123");
    const enc2 = encryptSecret("my-refresh-token-123");
    expect(enc1).toMatch(/^enc:v1:/);
    expect(enc1).not.toBe(enc2);
    expect(decryptSecret(enc1)).toBe("my-refresh-token-123");
    expect(decryptSecret(enc2)).toBe("my-refresh-token-123");
    expect(decryptSecret("enc:v1:tampered.payload.here")).toBe("");
    expect(encryptSecret("")).toBe("");
  });

  it("creates and parses gdrive storage keys cleanly", () => {
    const key = makeDriveStorageKey("1FileId_abc");
    expect(key).toBe("gdrive:1FileId_abc");
    expect(parseDriveStorageKey(key)).toBe("1FileId_abc");
    expect(parseDriveStorageKey("documents/local-uuid.pdf")).toBeNull();
  });
});

describe("validateUploadHeader for large chunked uploads", () => {
  it("validates 120 MB MP4 & PDF headers without buffering the full file", () => {
    const mp4Header = Buffer.from([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d]);
    const mp4Res = validateUploadHeader(
      "VIDEO",
      "lesson-recording.mp4",
      "video/mp4",
      mp4Header,
      120 * MB,
      300 * MB,
    );
    expect(mp4Res.ok).toBe(true);
    expect(mp4Res.safeExt).toBe(".mp4");

    const pdfHeader = Buffer.from("%PDF-1.7\n%sample");
    const pdfRes = validateUploadHeader(
      "DOCUMENT",
      "textbook.pdf",
      "application/pdf",
      pdfHeader,
      95 * MB,
      300 * MB,
    );
    expect(pdfRes.ok).toBe(true);
    expect(pdfRes.safeExt).toBe(".pdf");

    const spoofed = validateUploadHeader(
      "VIDEO",
      "fake.mp4",
      "video/mp4",
      Buffer.from("not a real mp4 file"),
      60 * MB,
      300 * MB,
    );
    expect(spoofed.ok).toBe(false);
  });
});
