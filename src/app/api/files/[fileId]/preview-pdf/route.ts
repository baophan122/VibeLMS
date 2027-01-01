import fs from "node:fs";
import fsp from "node:fs/promises";
import { Readable } from "node:stream";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireUserApi, handleApiError, AuthError } from "@/lib/auth/guards";
import { canAuthenticatedUserReadFile } from "@/lib/storage/file-access";
import {
  DocumentPreviewError,
  getOrCreateOfficePdfPreview,
} from "@/lib/storage/document-preview";

export async function GET(
  request: Request,
  context: { params: Promise<{ fileId: string }> },
) {
  try {
    const user = await requireUserApi();
    const { fileId } = await context.params;

    const asset = await prisma.fileAsset.findUnique({
      where: { id: fileId },
      select: {
        id: true,
        uploaderId: true,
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

    if (asset.mimeType.toLowerCase() === "application/pdf") {
      return new NextResponse(null, {
        status: 307,
        headers: {
          Location: `/api/files/${asset.id}`,
          "Cache-Control": "private, no-store",
        },
      });
    }

    const pdfPath = await getOrCreateOfficePdfPreview(asset);
    const stat = await fsp.stat(pdfPath);
    const total = stat.size;
    const etag = `"preview-${asset.checksum ?? asset.id}-${total}"`;

    const baseHeaders: Record<string, string> = {
      "Content-Type": "application/pdf",
      "Accept-Ranges": "bytes",
      ETag: etag,
      "Cache-Control": "private, max-age=86400",
      "X-Content-Type-Options": "nosniff",
      "Content-Disposition": "inline",
    };

    if (request.headers.get("if-none-match") === etag) {
      return new NextResponse(null, { status: 304, headers: baseHeaders });
    }

    const rangeHeader = request.headers.get("range");
    if (rangeHeader) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
      if (match) {
        const start = match[1] ? Number(match[1]) : Math.max(0, total - Number(match[2] || 0));
        const end = match[2] ? Math.min(total - 1, Number(match[2])) : total - 1;
        if (Number.isFinite(start) && Number.isFinite(end) && start >= 0 && start <= end && start < total) {
          const chunkLen = end - start + 1;
          const nodeStream = fs.createReadStream(pdfPath, { start, end });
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
    }

    const nodeStream = fs.createReadStream(pdfPath);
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
