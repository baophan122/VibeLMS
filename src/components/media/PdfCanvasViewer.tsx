"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  Maximize2,
  Minimize2,
  Presentation,
  ScrollText,
  ZoomIn,
  ZoomOut,
  Loader2,
} from "lucide-react";
import { useLocale } from "@/components/providers/LocaleProvider";
import type { PDFDocumentProxy } from "pdfjs-dist";

let pdfWorkerConfigured = false;
const PDF_BUFFER_CACHE_MAX = 4;
const pdfBufferCache = new Map<string, Uint8Array>();

function getCachedPdfBytes(url: string): Uint8Array | null {
  const hit = pdfBufferCache.get(url);
  if (!hit) return null;
  // Refresh LRU recency
  pdfBufferCache.delete(url);
  pdfBufferCache.set(url, hit);
  // Return a copy because pdf.js transfers/detaches the underlying ArrayBuffer to its worker
  return hit.slice();
}

function setCachedPdfBytes(url: string, bytes: Uint8Array): void {
  // Only cache up to 25 MB per document to keep client RAM bounded
  if (bytes.byteLength > 25 * 1024 * 1024) return;
  if (pdfBufferCache.has(url)) pdfBufferCache.delete(url);
  pdfBufferCache.set(url, bytes.slice());
  while (pdfBufferCache.size > PDF_BUFFER_CACHE_MAX) {
    const oldestKey = pdfBufferCache.keys().next().value;
    if (oldestKey) pdfBufferCache.delete(oldestKey);
    else break;
  }
}

async function loadPdfJs() {
  const pdfjs = await import("pdfjs-dist");
  if (!pdfWorkerConfigured) {
    pdfjs.GlobalWorkerOptions.workerSrc = new URL(
      "pdfjs-dist/build/pdf.worker.min.mjs",
      import.meta.url,
    ).toString();
    pdfWorkerConfigured = true;
  }
  return pdfjs;
}

function PdfPageCanvas({
  pdf,
  pageNumber,
  scale,
  containerWidth,
  estimatedRatio,
  lazy,
  scrollRoot,
}: {
  pdf: PDFDocumentProxy;
  pageNumber: number;
  scale: number | "fit";
  containerWidth: number;
  estimatedRatio: number;
  lazy: boolean;
  scrollRoot: HTMLDivElement | null;
}) {
  const holderRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const prevScaleRef = useRef<number | "fit">(scale);
  const prevWidthRef = useRef<number>(containerWidth);
  const [inView, setInView] = useState(!lazy || pageNumber <= 2);
  const [renderedSize, setRenderedSize] = useState<{ w: number; h: number } | null>(null);

  useEffect(() => {
    const prevScale = prevScaleRef.current;
    const prevWidth = prevWidthRef.current;
    prevScaleRef.current = scale;
    prevWidthRef.current = containerWidth;
    if (prevScale === scale && prevWidth === containerWidth) return;
    setRenderedSize((prev) => {
      if (!prev) return null;
      if (
        typeof prevScale === "number" &&
        typeof scale === "number" &&
        prevScale > 0 &&
        prevWidth === containerWidth
      ) {
        const ratio = scale / prevScale;
        return {
          w: Math.max(120, Math.round(prev.w * ratio)),
          h: Math.max(120, Math.round(prev.h * ratio)),
        };
      }
      return null;
    });
  }, [scale, containerWidth]);

  useEffect(() => {
    if (!lazy) {
      setInView(true);
      return;
    }
    const el = holderRef.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      setInView(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) {
          setInView(entry.isIntersecting);
        }
      },
      {
        root: scrollRoot,
        rootMargin: "500px 0px",
      },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [lazy, scrollRoot]);

  useEffect(() => {
    if (!inView) return;
    let cancelled = false;
    let renderTask: { cancel: () => void; promise: Promise<void> } | null = null;

    async function render() {
      const page = await pdf.getPage(pageNumber);
      if (cancelled || !canvasRef.current) return;

      const baseViewport = page.getViewport({ scale: 1 });
      const targetWidth = Math.max(260, containerWidth - 32);
      const effectiveScale =
        scale === "fit"
          ? Math.min(2.2, Math.max(0.5, targetWidth / baseViewport.width))
          : scale;

      const viewport = page.getViewport({ scale: effectiveScale });
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const canvas = canvasRef.current;
      const ctx = canvas.getContext("2d");
      if (!ctx || cancelled) return;

      const cssW = Math.floor(viewport.width);
      const cssH = Math.floor(viewport.height);
      canvas.width = Math.floor(viewport.width * dpr);
      canvas.height = Math.floor(viewport.height * dpr);
      canvas.style.width = `${cssW}px`;
      canvas.style.height = `${cssH}px`;
      setRenderedSize({ w: cssW, h: cssH });

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      renderTask = page.render({ canvas, canvasContext: ctx, viewport });
      try {
        await renderTask.promise;
      } catch {
        // Ignore cancellation errors on rapid zoom/page switch
      }
    }

    void render();
    return () => {
      cancelled = true;
      try {
        renderTask?.cancel();
      } catch {
        // Ignore cancel race
      }
    };
  }, [pdf, pageNumber, scale, containerWidth, inView]);

  const fallbackW = Math.max(260, containerWidth - 32);
  const placeholderW = renderedSize?.w ?? Math.floor(scale === "fit" ? fallbackW : fallbackW * scale);
  const placeholderH =
    renderedSize?.h ?? Math.max(220, Math.floor(placeholderW * estimatedRatio));

  return (
    <div ref={holderRef} className="flex justify-center">
      {inView ? (
        <canvas
          ref={canvasRef}
          className="mx-auto block rounded-lg bg-white shadow-md ring-1 ring-black/10"
          style={
            renderedSize
              ? { width: `${renderedSize.w}px`, height: `${renderedSize.h}px` }
              : { minHeight: `${placeholderH}px`, width: `${placeholderW}px` }
          }
        />
      ) : (
        <div
          className="mx-auto flex items-center justify-center rounded-lg bg-white/80 text-xs font-mono text-slate-400 shadow-sm ring-1 ring-black/5 dark:bg-slate-900/60"
          style={{ width: `${placeholderW}px`, height: `${placeholderH}px` }}
        >
          {pageNumber}
        </div>
      )}
    </div>
  );
}

export default function PdfCanvasViewer({
  pdfUrl,
  downloadUrl,
  title,
  initialMode = "scroll",
}: {
  pdfUrl: string;
  downloadUrl: string;
  title?: string;
  initialMode?: "single" | "scroll";
}) {
  const { t } = useLocale();
  const wrapperRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);

  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [numPages, setNumPages] = useState(0);
  const [estimatedRatio, setEstimatedRatio] = useState(1.414);
  const [pageNumber, setPageNumber] = useState(1);
  const [viewMode, setViewMode] = useState<"single" | "scroll">(initialMode);
  const [scale, setScale] = useState<number | "fit">("fit");
  const [stageWidth, setStageWidth] = useState(760);
  const [stageEl, setStageEl] = useState<HTMLDivElement | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Track stage container width for responsive Fit-Width rendering (debounced to avoid resize thrash)
  useEffect(() => {
    const el = stageRef.current;
    setStageEl(el);
    if (!el || typeof ResizeObserver === "undefined") return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    if (el.clientWidth > 0) setStageWidth(el.clientWidth);
    const obs = new ResizeObserver(() => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        if (el.clientWidth > 0) setStageWidth(el.clientWidth);
      }, 120);
    });
    obs.observe(el);
    return () => {
      if (timer) clearTimeout(timer);
      obs.disconnect();
    };
  }, [loading, isFullscreen]);

  // Sync fullscreen state
  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(document.fullscreenElement === wrapperRef.current);
    };
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  // Load PDF bytes via session LRU cache or authenticated fetch
  useEffect(() => {
    const controller = new AbortController();
    let loadingTaskRef: { destroy: () => Promise<void> } | null = null;
    setLoading(true);
    setErrorMsg(null);
    setPdf(null);
    setNumPages(0);
    setPageNumber(1);

    async function load() {
      try {
        let bytes = getCachedPdfBytes(pdfUrl);
        if (!bytes) {
          const res = await fetch(pdfUrl, {
            credentials: "include",
            signal: controller.signal,
          });
          if (!res.ok) {
            const errJson = await res.json().catch(() => ({}));
            throw new Error(errJson.error || t.materials.previewErrorFallback);
          }
          const raw = new Uint8Array(await res.arrayBuffer());
          if (controller.signal.aborted) return;
          setCachedPdfBytes(pdfUrl, raw);
          bytes = raw;
        }

        const pdfjs = await loadPdfJs();
        const loadingTask = pdfjs.getDocument({ data: bytes });
        loadingTaskRef = loadingTask;
        const loadedDoc = await loadingTask.promise;
        if (controller.signal.aborted) {
          void loadingTask.destroy().catch(() => {});
          return;
        }
        // Measure page 1 aspect ratio so virtualized placeholders match document proportions
        try {
          const firstPage = await loadedDoc.getPage(1);
          const vp = firstPage.getViewport({ scale: 1 });
          if (vp.width > 0 && vp.height > 0 && !controller.signal.aborted) {
            setEstimatedRatio(vp.height / vp.width);
          }
        } catch {
          // Keep default A4 ratio
        }
        setPdf(loadedDoc);
        setNumPages(loadedDoc.numPages);
      } catch (err) {
        if (controller.signal.aborted) return;
        setErrorMsg(
          err instanceof Error && err.message
            ? err.message
            : t.materials.previewErrorFallback,
        );
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }

    void load();
    return () => {
      controller.abort();
      if (loadingTaskRef) {
        void loadingTaskRef.destroy().catch(() => {});
      }
    };
  }, [pdfUrl, t.materials.previewErrorFallback]);

  // Keyboard navigation in Single / Slide mode
  useEffect(() => {
    if (viewMode !== "single" || numPages <= 1) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === "ArrowLeft") setPageNumber((p) => Math.max(1, p - 1));
      if (e.key === "ArrowRight") setPageNumber((p) => Math.min(numPages, p + 1));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [viewMode, numPages]);

  const zoomStep = useCallback((delta: number) => {
    setScale((prev) => {
      const current = prev === "fit" ? 1 : prev;
      return Math.min(2.5, Math.max(0.5, Number((current + delta).toFixed(2))));
    });
  }, []);

  async function toggleFullscreen() {
    if (!wrapperRef.current) return;
    if (document.fullscreenElement === wrapperRef.current) {
      await document.exitFullscreen().catch(() => {});
    } else {
      await wrapperRef.current.requestFullscreen?.().catch(() => {});
    }
  }

  if (loading) {
    return (
      <div className="flex h-[55vh] min-h-[320px] flex-col items-center justify-center gap-3 rounded-xl border border-vibe-border bg-vibe-canvas p-6 text-center">
        <Loader2 className="h-7 w-7 animate-spin text-vibe-brand" />
        <p className="text-sm font-medium text-vibe-sub">{t.materials.preparingPreview}</p>
      </div>
    );
  }

  if (errorMsg || !pdf) {
    return (
      <div className="flex min-h-[240px] flex-col items-center justify-center gap-3 rounded-xl border border-vibe-border bg-vibe-canvas p-8 text-center">
        <FileText className="h-9 w-9 text-vibe-brand" />
        <p className="max-w-md text-sm text-vibe-sub">
          {errorMsg ?? t.materials.previewErrorFallback}
        </p>
        <a href={downloadUrl} className="vibe-btn-primary vibe-btn-sm">
          <Download className="h-3.5 w-3.5" />
          {t.materials.download}
        </a>
      </div>
    );
  }

  const pageIndices =
    viewMode === "single"
      ? [pageNumber]
      : Array.from({ length: numPages }, (_, i) => i + 1);

  return (
    <div
      ref={wrapperRef}
      className={`flex flex-col overflow-hidden rounded-xl border border-vibe-border bg-vibe-canvas ${
        isFullscreen ? "h-screen w-screen rounded-none" : "h-[56vh] min-h-[340px]"
      }`}
    >
      {/* Clean Viewer Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-vibe-border bg-vibe-surface px-3 py-2">
        <div className="flex flex-wrap items-center gap-2">
          {viewMode === "single" && numPages > 1 && (
            <>
              <button
                type="button"
                disabled={pageNumber <= 1}
                aria-label={t.materials.prevPageLabel}
                title={t.materials.prevPageLabel}
                onClick={() => setPageNumber((p) => Math.max(1, p - 1))}
                className="vibe-icon-btn vibe-icon-btn-sm"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
              <span className="px-1 font-mono font-tabular text-xs font-semibold text-vibe-sub">
                {t.materials.pageOfLabel
                  .replace("{page}", String(pageNumber))
                  .replace("{total}", String(numPages))}
              </span>
              <button
                type="button"
                disabled={pageNumber >= numPages}
                aria-label={t.materials.nextPageLabel}
                title={t.materials.nextPageLabel}
                onClick={() => setPageNumber((p) => Math.min(numPages, p + 1))}
                className="vibe-icon-btn vibe-icon-btn-sm"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </>
          )}
          {viewMode === "scroll" && numPages > 0 && (
            <span className="px-1 font-mono font-tabular text-xs font-semibold text-vibe-sub">
              {t.materials.pageOfLabel
                .replace("{page}", String(pageNumber))
                .replace("{total}", String(numPages))}
            </span>
          )}

          {numPages > 1 && (
            <div className="vibe-segmented">
              <button
                type="button"
                aria-label={t.materials.singlePageMode}
                title={t.materials.singlePageMode}
                aria-pressed={viewMode === "single"}
                onClick={() => setViewMode("single")}
                className={`vibe-segmented-btn ${viewMode === "single" ? "vibe-segmented-btn-active" : ""}`}
              >
                <Presentation className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">{t.materials.singlePageMode}</span>
              </button>
              <button
                type="button"
                aria-label={t.materials.scrollAllMode}
                title={t.materials.scrollAllMode}
                aria-pressed={viewMode === "scroll"}
                onClick={() => setViewMode("scroll")}
                className={`vibe-segmented-btn ${viewMode === "scroll" ? "vibe-segmented-btn-active" : ""}`}
              >
                <ScrollText className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">{t.materials.scrollAllMode}</span>
              </button>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            aria-label={t.materials.zoomOutLabel}
            title={t.materials.zoomOutLabel}
            onClick={() => zoomStep(-0.2)}
            className="vibe-icon-btn vibe-icon-btn-sm"
          >
            <ZoomOut className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setScale("fit")}
            className={
              scale === "fit"
                ? "vibe-btn-primary vibe-btn-sm font-mono font-tabular"
                : "vibe-btn-secondary vibe-btn-sm font-mono font-tabular"
            }
          >
            {scale === "fit" ? t.materials.fitWidthLabel : `${Math.round(scale * 100)}%`}
          </button>
          <button
            type="button"
            aria-label={t.materials.zoomInLabel}
            title={t.materials.zoomInLabel}
            onClick={() => zoomStep(0.2)}
            className="vibe-icon-btn vibe-icon-btn-sm"
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            aria-label={isFullscreen ? t.materials.exitFullscreenLabel : t.materials.fullscreenLabel}
            title={isFullscreen ? t.materials.exitFullscreenLabel : t.materials.fullscreenLabel}
            onClick={() => void toggleFullscreen()}
            className="vibe-icon-btn vibe-icon-btn-sm"
          >
            {isFullscreen ? (
              <Minimize2 className="h-3.5 w-3.5" />
            ) : (
              <Maximize2 className="h-3.5 w-3.5" />
            )}
          </button>
        </div>
      </div>

      {/* Render Stage */}
      <div
        ref={stageRef}
        aria-label={title ?? t.materials.preview}
        onScroll={(e) => {
          if (viewMode !== "scroll" || numPages <= 1) return;
          const container = e.currentTarget;
          const mid = container.scrollTop + container.clientHeight * 0.35;
          const pages = container.querySelectorAll<HTMLElement>("[data-pdf-page]");
          let current = 1;
          pages.forEach((el) => {
            if (el.offsetTop <= mid) {
              const p = Number(el.dataset.pdfPage);
              if (Number.isFinite(p)) current = p;
            }
          });
          setPageNumber(current);
        }}
        className="flex-1 space-y-4 overflow-auto bg-slate-200/70 p-4 dark:bg-slate-950/70"
      >
        {pageIndices.map((p) => (
          <div key={p} data-pdf-page={p}>
            <PdfPageCanvas
              pdf={pdf}
              pageNumber={p}
              scale={scale}
              containerWidth={stageWidth}
              estimatedRatio={estimatedRatio}
              lazy={viewMode === "scroll" && numPages > 3}
              scrollRoot={stageEl}
            />
          </div>
        ))}
      </div>
    </div>
  );
}
