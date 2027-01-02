import { Readable } from "node:stream";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireUserApi, handleApiError, AuthError } from "@/lib/auth/guards";
import { canAuthenticatedUserReadFile } from "@/lib/storage/file-access";
import { fileStorage } from "@/lib/storage/local";
import { fetchDriveFileStream, parseDriveStorageKey } from "@/lib/storage/gdrive";
import { getSiteSettings } from "@/lib/settings/site-settings";

async function resolveFileMeta(
  request: Request,
  context: { params: Promise<{ fileId: string }> },
) {
  const { fileId } = await context.params;

  // Allow unauthenticated access ONLY for active public site branding assets (logo/favicon)
  const siteSettings = await getSiteSettings();
  const isPublicBrandAsset =
    fileId === siteSettings.logoFileId || fileId === siteSettings.faviconFileId;

  const user = isPublicBrandAsset ? null : await requireUserApi();

  const asset = await prisma.fileAsset.findUnique({
    where: { id: fileId },
    select: {
      id: true,
      uploaderId: true,
      category: true,
      originalName: true,
      storageProvider: true,
      storageKey: true,
      mimeType: true,
      sizeBytes: true,
      checksum: true,
    },
  });

  if (!asset) throw new AuthError(404, "File not found");

  if (!isPublicBrandAsset && user) {
    const allowed = await canAuthenticatedUserReadFile(user, asset);
    if (!allowed) {
      throw new AuthError(403, "Forbidden: you do not have access to this file");
    }
  }

  const driveFileId = parseDriveStorageKey(asset.storageKey);
  const isDriveAsset = asset.storageProvider === "GDRIVE" || Boolean(driveFileId);

  let fileSize: number;
  if (isDriveAsset) {
    fileSize = asset.sizeBytes;
  } else {
    const stats = await fileStorage.stat(asset.storageKey);
    if (!stats) throw new AuthError(404, "File missing on disk");
    fileSize = stats.sizeBytes;
  }
  const etag = `"${asset.checksum ?? asset.id}-${fileSize}"`;
  const isDownload = new URL(request.url).searchParams.get("download") === "1";
  const isSvg = asset.mimeType.toLowerCase().includes("svg");
  const disposition = isDownload || (isSvg && !isPublicBrandAsset) ? "attachment" : "inline";
  const safeName = asset.originalName.replace(/["\\\r\n]/g, "_");
  const asciiFallback = safeName.replace(/[^\x20-\x7e]/g, "_");
  const encodedName = encodeURIComponent(safeName).replace(
    /['()*]/g,
    (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  const baseHeaders: Record<string, string> = {
    "Content-Type": asset.mimeType,
    "Accept-Ranges": "bytes",
    ETag: etag,
    "Cache-Control": isPublicBrandAsset
      ? "public, max-age=604800, immutable, no-transform"
      : "private, max-age=3600, immutable, no-transform",
    "X-Content-Type-Options": "nosniff",
    "Content-Disposition": `${disposition}; filename="${asciiFallback}"; filename*=UTF-8''${encodedName}`,
    ...(asset.mimeType.toLowerCase().includes("svg")
      ? { "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox" }
      : {}),
  };

  return { asset, driveFileId, isDriveAsset, fileSize, etag, baseHeaders };
}

export async function HEAD(
  request: Request,
  context: { params: Promise<{ fileId: string }> },
) {
  try {
    const { fileSize, etag, baseHeaders } = await resolveFileMeta(request, context);
    if (request.headers.get("if-none-match") === etag) {
      return new NextResponse(null, { status: 304, headers: baseHeaders });
    }
    return new NextResponse(null, {
      status: 200,
      headers: {
        ...baseHeaders,
        "Content-Length": String(fileSize),
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function GET(
  request: Request,
  context: { params: Promise<{ fileId: string }> },
) {
  try {
    const { asset, driveFileId, isDriveAsset, fileSize, etag, baseHeaders } =
      await resolveFileMeta(request, context);

    if (request.headers.get("if-none-match") === etag) {
      return new NextResponse(null, { status: 304, headers: baseHeaders });
    }

    const rangeHeader = request.headers.get("range");
    if (rangeHeader && fileSize > 0) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
      if (!match || (match[1] === "" && match[2] === "")) {
        return new NextResponse("Invalid range header", {
          status: 416,
          headers: { "Content-Range": `bytes */${fileSize}` },
        });
      }
      let start: number;
      let end: number;
      if (match[1] === "") {
        const suffixLen = Number(match[2]);
        if (!Number.isInteger(suffixLen) || suffixLen <= 0) {
          return new NextResponse("Requested range not satisfiable", {
            status: 416,
            headers: { "Content-Range": `bytes */${fileSize}` },
          });
        }
        start = Math.max(0, fileSize - suffixLen);
        end = fileSize - 1;
      } else {
        start = Number(match[1]);
        end = match[2] ? Math.min(Number(match[2]), fileSize - 1) : fileSize - 1;
      }
      if (!Number.isInteger(start) || !Number.isInteger(end) || start > end || start >= fileSize) {
        return new NextResponse("Requested range not satisfiable", {
          status: 416,
          headers: { "Content-Range": `bytes */${fileSize}` },
        });
      }

      const chunkSize = end - start + 1;
      if (isDriveAsset && driveFileId) {
        const driveRes = await fetchDriveFileStream({
          driveFileId,
          rangeHeader: `bytes=${start}-${end}`,
          signal: request.signal,
        });
        if (!driveRes.ok && driveRes.status !== 206) {
          if (driveRes.status === 404) {
            throw new AuthError(404, "File not found in cloud storage");
          }
          return NextResponse.json(
            { error: "Cloud storage temporarily unavailable" },
            { status: 502 },
          );
        }
        if (driveRes.status === 206) {
          return new NextResponse(driveRes.body, {
            status: 206,
            headers: {
              ...baseHeaders,
              "Content-Range":
                driveRes.headers.get("content-range") ?? `bytes ${start}-${end}/${fileSize}`,
              "Content-Length": driveRes.headers.get("content-length") ?? String(chunkSize),
            },
          });
        }
        return new NextResponse(driveRes.body, {
          status: 200,
          headers: {
            ...baseHeaders,
            "Content-Length": driveRes.headers.get("content-length") ?? String(fileSize),
          },
        });
      }

      const nodeStream = fileStorage.readStream(asset.storageKey, start, end);
      const webStream = Readable.toWeb(nodeStream as Readable) as ReadableStream<Uint8Array>;

      return new NextResponse(webStream, {
        status: 206,
        headers: {
          ...baseHeaders,
          "Content-Range": `bytes ${start}-${end}/${fileSize}`,
          "Content-Length": String(chunkSize),
        },
      });
    }

    if (isDriveAsset && driveFileId) {
      const driveRes = await fetchDriveFileStream({
        driveFileId,
        signal: request.signal,
      });
      if (!driveRes.ok) {
        if (driveRes.status === 404) {
          throw new AuthError(404, "File not found in cloud storage");
        }
        return NextResponse.json(
          { error: "Cloud storage temporarily unavailable" },
          { status: 502 },
        );
      }
      return new NextResponse(driveRes.body, {
        status: 200,
        headers: {
          ...baseHeaders,
          "Content-Length": driveRes.headers.get("content-length") ?? String(fileSize),
        },
      });
    }

    const nodeStream = fileStorage.readStream(asset.storageKey);
    const webStream = Readable.toWeb(nodeStream as Readable) as ReadableStream<Uint8Array>;
    return new NextResponse(webStream, {
      status: 200,
      headers: {
        ...baseHeaders,
        "Content-Length": String(fileSize),
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
