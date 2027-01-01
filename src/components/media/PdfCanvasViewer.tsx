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
}: {
  pdf: PDFDocumentProxy;
  pageNumber: number;
  scale: number | "fit";
  containerWidth: number;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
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

      canvas.width = Math.floor(viewport.width * dpr);
      canvas.height = Math.floor(viewport.height * dpr);
      canvas.style.width = `${Math.floor(viewport.width)}px`;
      canvas.style.height = `${Math.floor(viewport.height)}px`;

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
  }, [pdf, pageNumber, scale, containerWidth]);

  return (
    <canvas
      ref={canvasRef}
      className="mx-auto block rounded-lg bg-white shadow-md ring-1 ring-black/10"
    />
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
  const [pageNumber, setPageNumber] = useState(1);
  const [viewMode, setViewMode] = useState<"single" | "scroll">(initialMode);
  const [scale, setScale] = useState<number | "fit">("fit");
  const [stageWidth, setStageWidth] = useState(760);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Track stage container width for responsive Fit-Width rendering
  useEffect(() => {
    const el = stageRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const update = () => {
      if (el.clientWidth > 0) setStageWidth(el.clientWidth);
    };
    update();
    const obs = new ResizeObserver(update);
    obs.observe(el);
    return () => obs.disconnect();
  }, [loading, isFullscreen]);

  // Sync fullscreen state
  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(document.fullscreenElement === wrapperRef.current);
    };
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  // Load PDF bytes via authenticated fetch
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
        const res = await fetch(pdfUrl, {
          credentials: "include",
          signal: controller.signal,
        });
        if (!res.ok) {
          const errJson = await res.json().catch(() => ({}));
          throw new Error(errJson.error || t.materials.previewErrorFallback);
        }
        const data = await res.arrayBuffer();
        if (controller.signal.aborted) return;

        const pdfjs = await loadPdfJs();
        const loadingTask = pdfjs.getDocument({ data: new Uint8Array(data) });
        loadingTaskRef = loadingTask;
        const loadedDoc = await loadingTask.promise;
        if (controller.signal.aborted) {
          void loadingTask.destroy().catch(() => {});
          return;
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
        <Loader2 className="h-7 w-7 animate-spin text-[var(--vibe-primary,#1D4E89)]" />
        <p className="text-sm font-medium text-vibe-sub">{t.materials.preparingPreview}</p>
      </div>
    );
  }

  if (errorMsg || !pdf) {
    return (
      <div className="flex min-h-[240px] flex-col items-center justify-center gap-3 rounded-xl border border-vibe-border bg-vibe-canvas p-8 text-center">
        <FileText className="h-9 w-9 text-[var(--vibe-primary,#1D4E89)]" />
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
        <div className="flex flex-wrap items-center gap-1.5">
          {viewMode === "single" && numPages > 1 && (
            <>
              <button
                type="button"
                disabled={pageNumber <= 1}
                aria-label={t.materials.prevPageLabel}
                onClick={() => setPageNumber((p) => Math.max(1, p - 1))}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-vibe-border bg-vibe-canvas text-vibe-ink transition hover:bg-vibe-muted disabled:opacity-40"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <span className="px-1.5 text-xs font-semibold tabular-nums text-vibe-sub">
                {t.materials.pageOfLabel
                  .replace("{page}", String(pageNumber))
                  .replace("{total}", String(numPages))}
              </span>
              <button
                type="button"
                disabled={pageNumber >= numPages}
                aria-label={t.materials.nextPageLabel}
                onClick={() => setPageNumber((p) => Math.min(numPages, p + 1))}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-vibe-border bg-vibe-canvas text-vibe-ink transition hover:bg-vibe-muted disabled:opacity-40"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </>
          )}
          {viewMode === "scroll" && numPages > 0 && (
            <span className="px-1.5 text-xs font-semibold tabular-nums text-vibe-sub">
              {t.materials.pageOfLabel
                .replace("{page}", String(pageNumber))
                .replace("{total}", String(numPages))}
            </span>
          )}

          {numPages > 1 && (
            <div className="ml-1 inline-flex rounded-lg border border-vibe-border bg-vibe-canvas p-0.5 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setViewMode("single")}
                className={`inline-flex items-center gap-1 rounded-md px-2 py-1 transition ${
                  viewMode === "single"
                    ? "vibe-brand-bg"
                    : "text-vibe-sub hover:text-vibe-ink"
                }`}
              >
                <Presentation className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">{t.materials.singlePageMode}</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode("scroll")}
                className={`inline-flex items-center gap-1 rounded-md px-2 py-1 transition ${
                  viewMode === "scroll"
                    ? "vibe-brand-bg"
                    : "text-vibe-sub hover:text-vibe-ink"
                }`}
              >
                <ScrollText className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">{t.materials.scrollAllMode}</span>
              </button>
            </div>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            aria-label={t.materials.zoomOutLabel}
            onClick={() => zoomStep(-0.2)}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-vibe-border bg-vibe-canvas text-vibe-ink transition hover:bg-vibe-muted"
          >
            <ZoomOut className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setScale("fit")}
            className={`min-h-[32px] rounded-lg border px-2 text-xs font-semibold tabular-nums transition ${
              scale === "fit"
                ? "border-[var(--vibe-primary,#1D4E89)] bg-[var(--vibe-primary,#1D4E89)]/10 text-[var(--vibe-primary,#1D4E89)] dark:text-[#93C5FD]"
                : "border-vibe-border bg-vibe-canvas text-vibe-sub hover:text-vibe-ink"
            }`}
          >
            {scale === "fit" ? t.materials.fitWidthLabel : `${Math.round(scale * 100)}%`}
          </button>
          <button
            type="button"
            aria-label={t.materials.zoomInLabel}
            onClick={() => zoomStep(0.2)}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-vibe-border bg-vibe-canvas text-vibe-ink transition hover:bg-vibe-muted"
          >
            <ZoomIn className="h-4 w-4" />
          </button>
          <button
            type="button"
            aria-label={isFullscreen ? t.materials.exitFullscreenLabel : t.materials.fullscreenLabel}
            onClick={() => void toggleFullscreen()}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-vibe-border bg-vibe-canvas text-vibe-ink transition hover:bg-vibe-muted"
          >
            {isFullscreen ? (
              <Minimize2 className="h-4 w-4" />
            ) : (
              <Maximize2 className="h-4 w-4" />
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
            />
          </div>
        ))}
      </div>
    </div>
  );
}
