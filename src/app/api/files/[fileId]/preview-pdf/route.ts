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
    const etag = `"preview-${asset.checksum ?? asset.id}-${stat.size}"`;

    const headers: Record<string, string> = {
      "Content-Type": "application/pdf",
      "Content-Length": String(stat.size),
      ETag: etag,
      "Cache-Control": "private, max-age=3600",
      "X-Content-Type-Options": "nosniff",
      "Content-Disposition": "inline",
    };

    if (request.headers.get("if-none-match") === etag) {
      return new NextResponse(null, { status: 304, headers });
    }

    const nodeStream = fs.createReadStream(pdfPath);
    const webStream = Readable.toWeb(nodeStream) as ReadableStream<Uint8Array>;
    return new NextResponse(webStream, { status: 200, headers });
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
