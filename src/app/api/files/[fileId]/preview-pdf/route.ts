import fs from "node:fs";
import fsp from "node:fs/promises";
import { Readable } from "node:stream";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireUserApi, handleApiError, AuthError } from "@/lib/auth/guards";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { canAuthenticatedUserReadFile } from "@/lib/storage/file-access";
import {
  DocumentPreviewError,
  getCachedOptimizedPdfPreviewPath,
  getOrCreateOfficePdfPreview,
  getPreviewPdfPath,
  isPdfDocument,
  prewarmOptimizedPdfPreview,
} from "@/lib/storage/document-preview";

function parseSingleByteRange(
  rangeHeader: string,
  total: number,
): { kind: "valid"; start: number; end: number } | { kind: "unsatisfiable" } | { kind: "ignore" } {
  const trimmed = rangeHeader.trim();
  const match = /^bytes=(\d*)-(\d*)$/.exec(trimmed);
  if (!match) return { kind: "ignore" };
  const [, rawStart, rawEnd] = match;
  if (!rawStart && !rawEnd) return { kind: "unsatisfiable" };
  if (total <= 0) return { kind: "unsatisfiable" };

  // RFC 9110 §14.1.2 suffix-byte-range-spec: bytes=-<suffixLength>
  if (!rawStart && rawEnd) {
    const suffixLen = Number(rawEnd);
    if (!Number.isFinite(suffixLen) || suffixLen <= 0) {
      return { kind: "unsatisfiable" };
    }
    const start = Math.max(0, total - suffixLen);
    return { kind: "valid", start, end: total - 1 };
  }

  const start = Number(rawStart);
  const end = rawEnd ? Math.min(total - 1, Number(rawEnd)) : total - 1;
  if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || start >= total || start > end) {
    return { kind: "unsatisfiable" };
  }
  return { kind: "valid", start, end };
}

type ResolvedPreview =
  | { kind: "redirect"; location: string }
  | { kind: "rate_limited"; retryAfterSec: number }
  | {
      kind: "file";
      pdfPath: string;
      total: number;
      etag: string;
      baseHeaders: Record<string, string>;
    };

async function resolvePreviewTarget(
  context: { params: Promise<{ fileId: string }> },
): Promise<ResolvedPreview> {
  const user = await requireUserApi();
  const { fileId } = await context.params;

  const asset = await prisma.fileAsset.findUnique({
    where: { id: fileId },
    select: {
      id: true,
      uploaderId: true,
      category: true,
      originalName: true,
      mimeType: true,
      sizeBytes: true,
      checksum: true,
      storageProvider: true,
      storageKey: true,
    },
  });
  if (!asset) throw new AuthError(404, "File not found");

  const allowed = await canAuthenticatedUserReadFile(user, asset);
  if (!allowed) {
    throw new AuthError(403, "Forbidden: you do not have access to this file");
  }

  // For native PDFs: serve the local web-optimized & linearized NVMe cache immediately if ready;
  // otherwise kick off non-blocking background optimization and redirect straight to the original file
  // so Range streaming starts immediately with zero wait.
  if (isPdfDocument(asset.originalName, asset.mimeType)) {
    const optimizedPath = await getCachedOptimizedPdfPreviewPath(asset);
    if (optimizedPath) {
      const stat = await fsp.stat(/*turbopackIgnore: true*/ optimizedPath);
      const total = stat.size;
      const etag = `"opt-pdf-${asset.checksum ?? asset.id}-${total}"`;
      return {
        kind: "file",
        pdfPath: optimizedPath,
        total,
        etag,
        baseHeaders: {
          "Content-Type": "application/pdf",
          "Accept-Ranges": "bytes",
          ETag: etag,
          "Cache-Control": "private, max-age=86400, no-transform",
          "X-Content-Type-Options": "nosniff",
          "Content-Disposition": "inline",
          "X-Vibe-Preview": "optimized",
        },
      };
    }

    prewarmOptimizedPdfPreview(asset);
    return {
      kind: "redirect",
      location: `/api/files/${asset.id}`,
    };
  }

  // Apply per-user conversion rate limit only on cache misses so cached PDF range requests are never throttled.
  const expectedCachePath = getPreviewPdfPath(asset.id, asset.checksum ?? String(asset.sizeBytes));
  const isCached = await fsp
    .stat(/*turbopackIgnore: true*/ expectedCachePath)
    .then((s) => s.size > 0)
    .catch(() => false);
  if (!isCached) {
    const limit = checkRateLimit(`preview-convert:${user.id}`, 10, 5 * 60_000);
    if (!limit.allowed) {
      return { kind: "rate_limited", retryAfterSec: limit.retryAfterSec };
    }
  }

  const pdfPath = await getOrCreateOfficePdfPreview(asset);
  const stat = await fsp.stat(/*turbopackIgnore: true*/ pdfPath);
  const total = stat.size;
  const etag = `"preview-${asset.checksum ?? asset.id}-${total}"`;

  return {
    kind: "file",
    pdfPath,
    total,
    etag,
    baseHeaders: {
      "Content-Type": "application/pdf",
      "Accept-Ranges": "bytes",
      ETag: etag,
      "Cache-Control": "private, max-age=86400, no-transform",
      "X-Content-Type-Options": "nosniff",
      "Content-Disposition": "inline",
      "X-Vibe-Preview": "converted",
    },
  };
}

export async function HEAD(
  request: Request,
  context: { params: Promise<{ fileId: string }> },
) {
  try {
    const resolved = await resolvePreviewTarget(context);
    if (resolved.kind === "redirect") {
      return new NextResponse(null, {
        status: 307,
        headers: {
          Location: resolved.location,
          "Cache-Control": "private, no-store",
        },
      });
    }
    if (resolved.kind === "rate_limited") {
      const msg = "Too many document preview requests. Please wait a moment and try again.";
      return new NextResponse(null, {
        status: 429,
        headers: {
          "Retry-After": String(resolved.retryAfterSec),
          "X-Vibe-Error": encodeURIComponent(msg),
        },
      });
    }

    if (request.headers.get("if-none-match") === resolved.etag) {
      return new NextResponse(null, { status: 304, headers: resolved.baseHeaders });
    }
    return new NextResponse(null, {
      status: 200,
      headers: {
        ...resolved.baseHeaders,
        "Content-Length": String(resolved.total),
      },
    });
  } catch (error) {
    if (error instanceof DocumentPreviewError) {
      return new NextResponse(null, {
        status: error.status,
        headers: { "X-Vibe-Error": encodeURIComponent(error.message) },
      });
    }
    if (error instanceof AuthError) {
      return new NextResponse(null, {
        status: error.status,
        headers: { "X-Vibe-Error": encodeURIComponent(error.message) },
      });
    }
    return new NextResponse(null, { status: 500 });
  }
}

export async function GET(
  request: Request,
  context: { params: Promise<{ fileId: string }> },
) {
  try {
    const resolved = await resolvePreviewTarget(context);
    if (resolved.kind === "redirect") {
      return new NextResponse(null, {
        status: 307,
        headers: {
          Location: resolved.location,
          "Cache-Control": "private, no-store",
        },
      });
    }
    if (resolved.kind === "rate_limited") {
      return NextResponse.json(
        { error: "Too many document preview requests. Please wait a moment and try again." },
        { status: 429, headers: { "Retry-After": String(resolved.retryAfterSec) } },
      );
    }

    const { pdfPath, total, etag, baseHeaders } = resolved;

    if (request.headers.get("if-none-match") === etag) {
      return new NextResponse(null, { status: 304, headers: baseHeaders });
    }

    const rangeHeader = request.headers.get("range");
    if (rangeHeader) {
      const parsed = parseSingleByteRange(rangeHeader, total);
      if (parsed.kind === "unsatisfiable") {
        return new NextResponse(null, {
          status: 416,
          headers: {
            ...baseHeaders,
            "Content-Range": `bytes */${total}`,
          },
        });
      }
      if (parsed.kind === "valid") {
        const { start, end } = parsed;
        const chunkLen = end - start + 1;
        const nodeStream = fs.createReadStream(/*turbopackIgnore: true*/ pdfPath, { start, end });
        const webStream = Readable.toWeb(nodeStream) as ReadableStream<Uint8Array>;
        return new NextResponse(webStream, {
          status: 206,
          headers: {
            ...baseHeaders,
            "Content-Range": `bytes ${start}-${end}/${total}`,
            "Content-Length": String(chunkLen),
          },
        });
      }
    }

    const nodeStream = fs.createReadStream(/*turbopackIgnore: true*/ pdfPath);
    const webStream = Readable.toWeb(nodeStream) as ReadableStream<Uint8Array>;
    return new NextResponse(webStream, {
      status: 200,
      headers: {
        ...baseHeaders,
        "Content-Length": String(total),
      },
    });
  } catch (error) {
    if (error instanceof DocumentPreviewError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status },
      );
    }
    return handleApiError(error);
  }
}
