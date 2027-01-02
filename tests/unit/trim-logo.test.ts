import { describe, expect, it } from "vitest";
import { computeOpaqueTrimBounds } from "@/lib/media/trim-logo";

function createCanvasRgba(
  width: number,
  height: number,
  fill: readonly [number, number, number, number],
): Uint8ClampedArray {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = fill[0];
    data[i + 1] = fill[1];
    data[i + 2] = fill[2];
    data[i + 3] = fill[3];
  }
  return data;
}

function fillRect(
  data: Uint8ClampedArray,
  canvasWidth: number,
  x: number,
  y: number,
  w: number,
  h: number,
  color: readonly [number, number, number, number],
): void {
  for (let row = y; row < y + h; row++) {
    for (let col = x; col < x + w; col++) {
      const idx = (row * canvasWidth + col) * 4;
      data[idx] = color[0];
      data[idx + 1] = color[1];
      data[idx + 2] = color[2];
      data[idx + 3] = color[3];
    }
  }
}

describe("computeOpaqueTrimBounds", () => {
  it("trims generous white margins around a centered wide wordmark and applies ~6% padding", () => {
    // 200x200 near-white canvas with a 120x40 navy wordmark centered at (40, 80)
    const rgba = createCanvasRgba(200, 200, [252, 252, 252, 255]);
    fillRect(rgba, 200, 40, 80, 120, 40, [29, 78, 137, 255]);

    const bounds = computeOpaqueTrimBounds(rgba, 200, 200);
    expect(bounds).not.toBeNull();
    expect(bounds?.transparentBackground).toBe(false);
    // padX = round(120 * 0.06) = 7 -> x = 33, width = 134
    // padY = round(40 * 0.06) = 2 -> y = 78, height = 44
    expect(bounds).toEqual({
      x: 33,
      y: 78,
      width: 134,
      height: 44,
      transparentBackground: false,
    });
  });

  it("trims transparent margins while preserving white foreground logos on transparent canvases", () => {
    // 200x100 transparent canvas with a pure-white 100x40 wordmark at (50, 30)
    const rgba = createCanvasRgba(200, 100, [0, 0, 0, 0]);
    fillRect(rgba, 200, 50, 30, 100, 40, [255, 255, 255, 255]);

    const bounds = computeOpaqueTrimBounds(rgba, 200, 100);
    expect(bounds).not.toBeNull();
    expect(bounds?.transparentBackground).toBe(true);
    // padX = round(100 * 0.06) = 6 -> x = 44, width = 112
    // padY = round(40 * 0.06) = 2 -> y = 28, height = 44
    expect(bounds).toEqual({
      x: 44,
      y: 28,
      width: 112,
      height: 44,
      transparentBackground: true,
    });
  });

  it("returns null when the image is already tight (< 8% width and height savings)", () => {
    // 200x100 transparent canvas with content occupying 186x92 (only ~7px/4px margins)
    const rgba = createCanvasRgba(200, 100, [0, 0, 0, 0]);
    fillRect(rgba, 200, 7, 4, 186, 92, [14, 116, 144, 255]);

    expect(computeOpaqueTrimBounds(rgba, 200, 100)).toBeNull();
  });

  it("returns null for completely blank transparent or solid-white images", () => {
    const allTransparent = createCanvasRgba(120, 80, [0, 0, 0, 0]);
    const allWhite = createCanvasRgba(120, 80, [255, 255, 255, 255]);
    const nearWhite = createCanvasRgba(120, 80, [246, 245, 244, 255]);

    expect(computeOpaqueTrimBounds(allTransparent, 120, 80)).toBeNull();
    expect(computeOpaqueTrimBounds(allWhite, 120, 80)).toBeNull();
    expect(computeOpaqueTrimBounds(nearWhite, 120, 80)).toBeNull();
  });

  it("returns null for full-bleed colored backgrounds without transparent or white margins", () => {
    const coloredBadge = createCanvasRgba(120, 120, [29, 78, 137, 255]);
    fillRect(coloredBadge, 120, 30, 30, 60, 60, [255, 255, 255, 255]);

    expect(computeOpaqueTrimBounds(coloredBadge, 120, 120)).toBeNull();
  });

  it("trims when only one axis has large dead margins (>= 8% height saving even with full width)", () => {
    // 200x200 white canvas with a 196x40 banner flush horizontally
    const rgba = createCanvasRgba(200, 200, [255, 255, 255, 255]);
    fillRect(rgba, 200, 2, 80, 196, 40, [15, 23, 42, 255]);

    const bounds = computeOpaqueTrimBounds(rgba, 200, 200);
    expect(bounds).not.toBeNull();
    expect(bounds?.x).toBe(0);
    expect(bounds?.width).toBe(200);
    expect(bounds?.y).toBe(78);
    expect(bounds?.height).toBe(44);
  });

  it("returns null for invalid dimensions or truncated RGBA buffers", () => {
    expect(computeOpaqueTrimBounds(new Uint8ClampedArray(0), 0, 10)).toBeNull();
    expect(computeOpaqueTrimBounds(new Uint8ClampedArray(10), 10, 10)).toBeNull();
  });
});
