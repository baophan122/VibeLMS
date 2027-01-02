"use client";

export interface TrimBounds {
  x: number;
  y: number;
  width: number;
  height: number;
  transparentBackground: boolean;
}

export interface ComputeTrimBoundsOptions {
  /** Breathing margin ratio added around tight content bounds (default 0.06 = 6%). */
  paddingRatio?: number;
  /** Minimum RGB channel value treated as near-white background (default 244). */
  whiteThreshold?: number;
  /** Minimum alpha value treated as visible content (default 16). */
  alphaThreshold?: number;
  /** Minimum width or height saving fraction required to trigger trim (default 0.08 = 8%). */
  minSavingRatio?: number;
}

export interface TrimLogoResult {
  file: File;
  trimmed: boolean;
  width: number;
  height: number;
}

const SKIP_LOGO_EXT_RE = /\.(svg|gif)$/i;
const MAX_ANALYSIS_DIM = 2048;
const MAX_LOGO_DIM = 800;

function replaceFileExt(name: string, nextExt: string): string {
  const dot = name.lastIndexOf(".");
  const base = dot > 0 ? name.slice(0, dot) : name;
  return `${base}${nextExt}`;
}

function edgeFraction(
  width: number,
  height: number,
  edge: "top" | "bottom" | "left" | "right",
  predicate: (idx: number) => boolean,
): number {
  let matched = 0;
  if (edge === "top" || edge === "bottom") {
    const y = edge === "top" ? 0 : height - 1;
    const rowOffset = y * width * 4;
    for (let x = 0; x < width; x++) {
      if (predicate(rowOffset + x * 4)) matched++;
    }
    return matched / width;
  }
  const x = edge === "left" ? 0 : width - 1;
  for (let y = 0; y < height; y++) {
    if (predicate((y * width + x) * 4)) matched++;
  }
  return matched / height;
}

/**
 * Pure RGBA bounding-box trimmer for brand logos.
 *
 * Detects whether the canvas has transparent corners/edges or uniform near-white
 * corners/edges, finds the tight bounding box of non-background pixels, applies a
 * clamped breathing margin (default 6%), and returns `null` when the image is
 * already tight (< 8% width and height savings), has a colored full-bleed
 * background, or is completely blank.
 */
export function computeOpaqueTrimBounds(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  options?: ComputeTrimBoundsOptions,
): TrimBounds | null {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) {
    return null;
  }
  if (rgba.length < width * height * 4) {
    return null;
  }

  const paddingRatio = Math.max(0, options?.paddingRatio ?? 0.06);
  const whiteThreshold = options?.whiteThreshold ?? 244;
  const alphaThreshold = options?.alphaThreshold ?? 16;
  const minSavingRatio = Math.max(0, options?.minSavingRatio ?? 0.08);

  const isTransparent = (idx: number): boolean => rgba[idx + 3] < alphaThreshold;
  const isNearWhite = (idx: number): boolean =>
    rgba[idx + 3] >= alphaThreshold &&
    rgba[idx] >= whiteThreshold &&
    rgba[idx + 1] >= whiteThreshold &&
    rgba[idx + 2] >= whiteThreshold;
  const isWhiteOrTransparent = (idx: number): boolean => isTransparent(idx) || isNearWhite(idx);

  const cornerCoords: ReadonlyArray<readonly [number, number]> = [
    [0, 0],
    [width - 1, 0],
    [0, height - 1],
    [width - 1, height - 1],
  ];

  let transparentCorners = 0;
  let whiteCorners = 0;
  for (const [cx, cy] of cornerCoords) {
    const idx = (cy * width + cx) * 4;
    if (isTransparent(idx)) {
      transparentCorners++;
    } else if (isNearWhite(idx)) {
      whiteCorners++;
    }
  }

  const edges: ReadonlyArray<"top" | "bottom" | "left" | "right"> = [
    "top",
    "bottom",
    "left",
    "right",
  ];

  let transparentBackground = transparentCorners >= 3;
  if (!transparentBackground && transparentCorners >= 2) {
    transparentBackground = edges.some((e) => edgeFraction(width, height, e, isTransparent) >= 0.95);
  }

  let whiteBackground = false;
  if (!transparentBackground) {
    if (whiteCorners >= 3) {
      whiteBackground = true;
    } else if (whiteCorners >= 2 || (transparentCorners + whiteCorners >= 3 && whiteCorners >= 1)) {
      whiteBackground = edges.some(
        (e) =>
          edgeFraction(width, height, e, isWhiteOrTransparent) >= 0.95 &&
          edgeFraction(width, height, e, isNearWhite) > 0,
      );
    }
  }

  if (!transparentBackground && !whiteBackground) {
    return null;
  }

  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < height; y++) {
    const rowOffset = y * width * 4;
    for (let x = 0; x < width; x++) {
      const idx = rowOffset + x * 4;
      const isContent = transparentBackground
        ? rgba[idx + 3] >= alphaThreshold
        : rgba[idx + 3] >= alphaThreshold &&
          (rgba[idx] < whiteThreshold ||
            rgba[idx + 1] < whiteThreshold ||
            rgba[idx + 2] < whiteThreshold);
      if (isContent) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  // Completely blank image
  if (maxX < minX || maxY < minY) {
    return null;
  }

  const contentWidth = maxX - minX + 1;
  const contentHeight = maxY - minY + 1;
  const padX = Math.round(contentWidth * paddingRatio);
  const padY = Math.round(contentHeight * paddingRatio);

  const x = Math.max(0, minX - padX);
  const y = Math.max(0, minY - padY);
  const right = Math.min(width, maxX + 1 + padX);
  const bottom = Math.min(height, maxY + 1 + padY);
  const outWidth = right - x;
  const outHeight = bottom - y;

  const widthSaving = (width - outWidth) / width;
  const heightSaving = (height - outHeight) / height;

  if (widthSaving < minSavingRatio && heightSaving < minSavingRatio) {
    return null;
  }

  return {
    x,
    y,
    width: outWidth,
    height: outHeight,
    transparentBackground,
  };
}

interface DecodedImageSource {
  source: CanvasImageSource;
  width: number;
  height: number;
  cleanup: () => void;
}

async function decodeImageFile(file: File): Promise<DecodedImageSource> {
  if (typeof createImageBitmap === "function") {
    const bitmap = await createImageBitmap(file);
    return {
      source: bitmap,
      width: bitmap.width,
      height: bitmap.height,
      cleanup: () => {
        try {
          bitmap.close();
        } catch {
          // Ignore close errors
        }
      },
    };
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Image decode failed"));
      el.src = objectUrl;
    });
    return {
      source: img,
      width: img.naturalWidth,
      height: img.naturalHeight,
      cleanup: () => URL.revokeObjectURL(objectUrl),
    };
  } catch (err) {
    URL.revokeObjectURL(objectUrl);
    throw err;
  }
}

function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), "image/png");
  });
}

/**
 * Client-side whitespace/transparent-margin trimmer for raster logo uploads.
 * Skips SVG/GIF safely, preserves transparency when corners are transparent,
 * and emits a crisp PNG File capped at 800px max dimension.
 */
export async function trimLogoImageFile(file: File): Promise<TrimLogoResult> {
  if (
    typeof window === "undefined" ||
    typeof document === "undefined" ||
    SKIP_LOGO_EXT_RE.test(file.name) ||
    file.type === "image/svg+xml" ||
    file.type === "image/gif" ||
    (file.type && !file.type.startsWith("image/"))
  ) {
    return { file, trimmed: false, width: 0, height: 0 };
  }

  let decoded: DecodedImageSource | null = null;
  try {
    decoded = await decodeImageFile(file);
    const { source, width: naturalWidth, height: naturalHeight } = decoded;
    if (naturalWidth <= 0 || naturalHeight <= 0) {
      return { file, trimmed: false, width: 0, height: 0 };
    }

    const workScale = Math.min(1, MAX_ANALYSIS_DIM / Math.max(naturalWidth, naturalHeight, 1));
    const workWidth = Math.max(1, Math.round(naturalWidth * workScale));
    const workHeight = Math.max(1, Math.round(naturalHeight * workScale));

    const analysisCanvas = document.createElement("canvas");
    analysisCanvas.width = workWidth;
    analysisCanvas.height = workHeight;
    const analysisCtx = analysisCanvas.getContext("2d", { willReadFrequently: true });
    if (!analysisCtx) {
      return { file, trimmed: false, width: naturalWidth, height: naturalHeight };
    }

    analysisCtx.drawImage(source, 0, 0, workWidth, workHeight);
    const imageData = analysisCtx.getImageData(0, 0, workWidth, workHeight);
    const bounds = computeOpaqueTrimBounds(imageData.data, workWidth, workHeight);

    if (!bounds) {
      return { file, trimmed: false, width: naturalWidth, height: naturalHeight };
    }

    const invScale = 1 / workScale;
    const srcX = Math.max(0, Math.floor(bounds.x * invScale));
    const srcY = Math.max(0, Math.floor(bounds.y * invScale));
    const srcW = Math.min(naturalWidth - srcX, Math.max(1, Math.ceil(bounds.width * invScale)));
    const srcH = Math.min(naturalHeight - srcY, Math.max(1, Math.ceil(bounds.height * invScale)));

    const outScale = Math.min(1, MAX_LOGO_DIM / Math.max(srcW, srcH, 1));
    const outWidth = Math.max(1, Math.round(srcW * outScale));
    const outHeight = Math.max(1, Math.round(srcH * outScale));

    const outCanvas = document.createElement("canvas");
    outCanvas.width = outWidth;
    outCanvas.height = outHeight;
    const outCtx = outCanvas.getContext("2d");
    if (!outCtx) {
      return { file, trimmed: false, width: naturalWidth, height: naturalHeight };
    }

    outCtx.imageSmoothingEnabled = true;
    outCtx.imageSmoothingQuality = "high";
    if (!bounds.transparentBackground) {
      outCtx.fillStyle = "#ffffff";
      outCtx.fillRect(0, 0, outWidth, outHeight);
    }
    outCtx.drawImage(source, srcX, srcY, srcW, srcH, 0, 0, outWidth, outHeight);

    const pngBlob = await canvasToPngBlob(outCanvas);
    if (!pngBlob) {
      return { file, trimmed: false, width: naturalWidth, height: naturalHeight };
    }

    const trimmedFile = new File([pngBlob], replaceFileExt(file.name, ".png"), {
      type: "image/png",
      lastModified: Date.now(),
    });
    return {
      file: trimmedFile,
      trimmed: true,
      width: outWidth,
      height: outHeight,
    };
  } catch {
    return { file, trimmed: false, width: 0, height: 0 };
  } finally {
    decoded?.cleanup();
  }
}

/**
 * Fetches an already-uploaded logo URL (same-origin `/api/files/*` or blob URL)
 * and trims excess transparent or white whitespace margins.
 */
export async function trimLogoFromUrl(
  url: string,
  filename?: string,
): Promise<{ file: File; trimmed: boolean; width: number; height: number }> {
  const res = await fetch(url, { credentials: "same-origin", cache: "no-store" });
  if (!res.ok) {
    throw new Error(`Failed to fetch logo (${res.status})`);
  }
  const blob = await res.blob();
  const mime =
    blob.type ||
    res.headers.get("content-type")?.split(";")[0]?.trim() ||
    "image/png";
  const defaultExt =
    mime === "image/svg+xml"
      ? ".svg"
      : mime === "image/gif"
        ? ".gif"
        : mime === "image/jpeg"
          ? ".jpg"
          : mime === "image/webp"
            ? ".webp"
            : ".png";
  const resolvedName = filename?.trim() || `brand-logo${defaultExt}`;
  const inputFile = new File([blob], resolvedName, { type: mime });
  return trimLogoImageFile(inputFile);
}
