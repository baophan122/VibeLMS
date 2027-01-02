"use client";

import { memo, useCallback, useEffect, useId, useRef, useState } from "react";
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
const PDF_BUFFER_CACHE_LIMIT_BYTES = 12 * 1024 * 1024;
/** Files larger than this switch to HTTP Range streaming so Page 1 renders immediately without waiting for the entire file. */
const RANGE_STREAM_THRESHOLD_BYTES = 4 * 1024 * 1024;
/** 512 KiB chunks minimize Drive API & proxy round-trips while keeping first-page latency low. */
const PDF_RANGE_CHUNK_BYTES = 512 * 1024;
const pdfBufferCache = new Map<string, Uint8Array>();

function getCachedPdfBytes(url: string): Uint8Array | null {
  const hit = pdfBufferCache.get(url);
  if (!hit) return null;
  pdfBufferCache.delete(url);
  pdfBufferCache.set(url, hit);
  return hit.slice();
}

function setCachedPdfBytes(url: string, bytes: Uint8Array): void {
  if (bytes.byteLength > PDF_BUFFER_CACHE_LIMIT_BYTES) return;
  if (pdfBufferCache.has(url)) pdfBufferCache.delete(url);
  pdfBufferCache.set(url, bytes.slice());
  while (pdfBufferCache.size > PDF_BUFFER_CACHE_MAX) {
    const oldestKey = pdfBufferCache.keys().next().value;
    if (oldestKey) pdfBufferCache.delete(oldestKey);
    else break;
  }
}

function formatCompactMb(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 MB";
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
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

const PdfPageCanvas = memo(function PdfPageCanvas({
  pdf,
  pageNumber,
  scale,
  containerWidth,
  estimatedRatio,
  inView,
  isScrollMode,
  registerHolder,
}: {
  pdf: PDFDocumentProxy;
  pageNumber: number;
  scale: number | "fit";
  containerWidth: number;
  estimatedRatio: number;
  inView: boolean;
  isScrollMode: boolean;
  registerHolder: (pageNum: number, el: HTMLDivElement | null) => void;
}) {
  const holderRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const prevScaleRef = useRef<number | "fit">(scale);
  const prevWidthRef = useRef<number>(containerWidth);
  const [renderedSize, setRenderedSize] = useState<{ w: number; h: number } | null>(null);

  useEffect(() => {
    registerHolder(pageNumber, holderRef.current);
    return () => registerHolder(pageNumber, null);
  }, [pageNumber, registerHolder]);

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
    if (!inView) return;
    let cancelled = false;
    let renderTask: { cancel: () => void; promise: Promise<void> } | null = null;
    let activePage: { cleanup: () => void } | null = null;

    async function render() {
      let page: Awaited<ReturnType<PDFDocumentProxy["getPage"]>>;
      try {
        page = await pdf.getPage(pageNumber);
      } catch {
        // Ignore expected cancellation/abort/destroyed-document errors on unmount or switch
        return;
      }
      if (cancelled || !canvasRef.current) {
        try {
          page.cleanup();
        } catch {
          // Ignore cleanup errors on destroyed document
        }
        return;
      }
      activePage = page;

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
      } finally {
        if (cancelled) {
          try {
            page.cleanup();
          } catch {
            // Ignore cleanup errors
          }
        }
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
      try {
        activePage?.cleanup();
      } catch {
        // Ignore cleanup errors
      }
    };
  }, [pdf, pageNumber, scale, containerWidth, inView]);

  const fallbackW = Math.max(260, containerWidth - 32);
  const placeholderW =
    renderedSize?.w ?? Math.floor(scale === "fit" ? fallbackW : fallbackW * scale);
  const placeholderH =
    renderedSize?.h ?? Math.max(220, Math.floor(placeholderW * estimatedRatio));

  return (
    <div
      ref={holderRef}
      data-pdf-page={pageNumber}
      style={
        isScrollMode
          ? { contentVisibility: "auto", containIntrinsicSize: "auto 900px" }
          : undefined
      }
      className="flex justify-center"
    >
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
          className="mx-auto flex items-center justify-center rounded-lg bg-white/80 font-mono text-xs text-slate-400 shadow-sm ring-1 ring-black/5 dark:bg-slate-900/60"
          style={{ width: `${placeholderW}px`, height: `${placeholderH}px` }}
        >
          {pageNumber}
        </div>
      )}
    </div>
  );
});

export default function PdfCanvasViewer({
  pdfUrl,
  downloadUrl,
  title,
  initialMode = "scroll",
  knownSizeBytes,
}: {
  pdfUrl: string;
  downloadUrl: string;
  title?: string;
  initialMode?: "single" | "scroll";
  knownSizeBytes?: number;
}) {
  const { t } = useLocale();
  const progressLabelId = useId();
  const wrapperRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const holderMapRef = useRef<Map<number, HTMLDivElement>>(new Map());
  const sharedObserverRef = useRef<IntersectionObserver | null>(null);
  const lastProgressMsRef = useRef(0);

  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [numPages, setNumPages] = useState(0);
  const [estimatedRatio, setEstimatedRatio] = useState(1.414);
  const [pageNumber, setPageNumber] = useState(1);
  const [visiblePages, setVisiblePages] = useState<Set<number>>(() => new Set([1, 2]));
  const [viewMode, setViewMode] = useState<"single" | "scroll">(initialMode);
  const [scale, setScale] = useState<number | "fit">("fit");
  const [stageWidth, setStageWidth] = useState(760);
  const [loading, setLoading] = useState(true);
  const [loadProgress, setLoadProgress] = useState<{
    loaded: number;
    total: number;
    mode: "probe" | "range" | "download";
  }>({
    loaded: 0,
    total: knownSizeBytes && knownSizeBytes > 0 ? knownSizeBytes : 0,
    mode: "probe",
  });
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const registerHolder = useCallback((pageNum: number, el: HTMLDivElement | null) => {
    const prev = holderMapRef.current.get(pageNum);
    if (prev && sharedObserverRef.current) {
      sharedObserverRef.current.unobserve(prev);
    }
    if (el) {
      holderMapRef.current.set(pageNum, el);
      sharedObserverRef.current?.observe(el);
    } else {
      holderMapRef.current.delete(pageNum);
    }
  }, []);

  // Track stage container width for responsive Fit-Width rendering (debounced to avoid resize thrash)
  useEffect(() => {
    const el = stageRef.current;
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

  // Single shared IntersectionObserver for all pages in Scroll mode
  useEffect(() => {
    const stageEl = stageRef.current;
    if (loading || !pdf || viewMode !== "scroll" || numPages <= 3) {
      sharedObserverRef.current?.disconnect();
      sharedObserverRef.current = null;
      return;
    }
    if (!stageEl || typeof IntersectionObserver === "undefined") return;

    const observer = new IntersectionObserver(
      (entries) => {
        setVisiblePages((prev) => {
          let changed = false;
          const next = new Set(prev);
          for (const entry of entries) {
            const p = Number((entry.target as HTMLElement).dataset.pdfPage);
            if (!Number.isFinite(p)) continue;
            if (entry.isIntersecting) {
              if (!next.has(p)) {
                next.add(p);
                changed = true;
              }
            } else if (next.has(p)) {
              next.delete(p);
              changed = true;
            }
          }
          return changed ? next : prev;
        });
      },
      {
        root: stageEl,
        rootMargin: "500px 0px",
      },
    );
    sharedObserverRef.current = observer;
    holderMapRef.current.forEach((el) => observer.observe(el));

    return () => {
      observer.disconnect();
      if (sharedObserverRef.current === observer) {
        sharedObserverRef.current = null;
      }
    };
  }, [loading, pdf, viewMode, numPages]);

  // Defer active page-number recalculation until scroll settles (`scrollend` with debounced fallback)
  useEffect(() => {
    const container = stageRef.current;
    if (!container || loading || viewMode !== "scroll" || numPages <= 1) return;

    const computeActivePage = () => {
      const mid = container.scrollTop + container.clientHeight * 0.35;
      let current = 1;
      holderMapRef.current.forEach((el, p) => {
        if (el.offsetTop <= mid && p > current) {
          current = p;
        }
      });
      setPageNumber(current);
    };

    if ("onscrollend" in window) {
      container.addEventListener("scrollend", computeActivePage, { passive: true });
      return () => {
        container.removeEventListener("scrollend", computeActivePage);
      };
    }

    let fallbackTimer: ReturnType<typeof setTimeout> | null = null;
    const onScrollFallback = () => {
      if (fallbackTimer) clearTimeout(fallbackTimer);
      fallbackTimer = setTimeout(computeActivePage, 100);
    };
    container.addEventListener("scroll", onScrollFallback, { passive: true });
    return () => {
      if (fallbackTimer) clearTimeout(fallbackTimer);
      container.removeEventListener("scroll", onScrollFallback);
    };
  }, [loading, viewMode, numPages]);

  // Keep viewMode in sync when switching documents or initialMode prop changes
  useEffect(() => {
    setViewMode(initialMode);
  }, [initialMode, pdfUrl]);

  // Sync fullscreen state
  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(document.fullscreenElement === wrapperRef.current);
    };
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  // Load PDF via HEAD probe -> immutable URL Range streaming (large PDFs) or streamed buffer cache (small PDFs)
  useEffect(() => {
    const controller = new AbortController();
    let loadingTaskRef: { destroy: () => Promise<void> } | null = null;
    lastProgressMsRef.current = 0;
    const reportProgress = (
      next: { loaded: number; total: number; mode: "probe" | "range" | "download" },
      force = false,
    ) => {
      if (controller.signal.aborted) return;
      const now = performance.now();
      if (force || now - lastProgressMsRef.current >= 100) {
        lastProgressMsRef.current = now;
        setLoadProgress(next);
      }
    };
    setLoading(true);
    setErrorMsg(null);
    setPdf(null);
    setNumPages(0);
    setPageNumber(1);
    setVisiblePages(new Set([1, 2]));
    setLoadProgress({
      loaded: 0,
      total: knownSizeBytes && knownSizeBytes > 0 ? knownSizeBytes : 0,
      mode: "probe",
    });

    async function load() {
      let unusedFallbackRes: Response | null = null;
      try {
        // Step 1: Lightweight HEAD probe locks onto the immutable target URL (optimized NVMe cache OR original file)
        // and reads exact Content-Length + Accept-Ranges without initiating a full-file download.
        let resolvedUrl = pdfUrl;
        let totalBytes = 0;
        let supportsRanges = false;

        const headRes = await fetch(pdfUrl, {
          method: "HEAD",
          credentials: "include",
          signal: controller.signal,
        });

        if (!headRes.ok) {
          const encodedHeaderErr = headRes.headers.get("x-vibe-error");
          if (encodedHeaderErr) {
            throw new Error(decodeURIComponent(encodedHeaderErr));
          }
          // Fall back to GET only to read structured JSON error body if HEAD didn't provide one
          const errRes = await fetch(pdfUrl, {
            credentials: "include",
            signal: controller.signal,
          });
          if (!errRes.ok) {
            const errJson = await errRes.json().catch(() => ({}));
            throw new Error(errJson.error || t.materials.previewErrorFallback);
          }
          resolvedUrl = errRes.url || pdfUrl;
          totalBytes = Number(errRes.headers.get("content-length") || "0");
          supportsRanges = (errRes.headers.get("accept-ranges") || "").toLowerCase() === "bytes";
          unusedFallbackRes = errRes;
        } else {
          resolvedUrl = headRes.url || pdfUrl;
          totalBytes = Number(headRes.headers.get("content-length") || "0");
          supportsRanges = (headRes.headers.get("accept-ranges") || "").toLowerCase() === "bytes";
        }

        if (controller.signal.aborted) {
          void unusedFallbackRes?.body?.cancel().catch(() => {});
          unusedFallbackRes = null;
          return;
        }

        const pdfjs = await loadPdfJs();
        if (controller.signal.aborted) {
          void unusedFallbackRes?.body?.cancel().catch(() => {});
          unusedFallbackRes = null;
          return;
        }

        const useRangeTransport =
          supportsRanges && totalBytes > RANGE_STREAM_THRESHOLD_BYTES;

        let loadingTask;
        if (useRangeTransport) {
          void unusedFallbackRes?.body?.cancel().catch(() => {});
          unusedFallbackRes = null;
          reportProgress({ loaded: 0, total: totalBytes, mode: "range" }, true);

          let loadedRangeBytes = 0;
          const transportAbort = new AbortController();
          const onParentAbort = () => transportAbort.abort();
          controller.signal.addEventListener("abort", onParentAbort, { once: true });

          class HttpRangePdfTransport extends pdfjs.PDFDataRangeTransport {
            override requestDataRange(begin: number, end: number) {
              const clampedEnd = Math.min(totalBytes, end);
              const inclusiveEnd = Math.max(begin, clampedEnd - 1);
              const fetchChunk = async (attempt: number): Promise<void> => {
                try {
                  const res = await fetch(resolvedUrl, {
                    credentials: "include",
                    headers: { Range: `bytes=${begin}-${inclusiveEnd}` },
                    signal: transportAbort.signal,
                  });
                  if (!res.ok && res.status !== 206) {
                    throw new Error(`HTTP ${res.status}`);
                  }
                  const buf = new Uint8Array(await res.arrayBuffer());
                  if (transportAbort.signal.aborted) return;

                  let chunk: Uint8Array;
                  if (res.status === 200 && buf.byteLength >= clampedEnd) {
                    chunk = buf.slice(begin, clampedEnd);
                  } else {
                    chunk = buf;
                  }
                  loadedRangeBytes = Math.min(totalBytes, loadedRangeBytes + chunk.byteLength);
                  reportProgress(
                    {
                      loaded: loadedRangeBytes,
                      total: totalBytes,
                      mode: "range",
                    },
                    loadedRangeBytes >= totalBytes,
                  );
                  this.onDataRange(begin, chunk);
                } catch (err) {
                  if (transportAbort.signal.aborted) return;
                  if (attempt < 1) {
                    await new Promise((r) => setTimeout(r, 350));
                    if (!transportAbort.signal.aborted) {
                      return fetchChunk(attempt + 1);
                    }
                    return;
                  }
                  setErrorMsg(
                    err instanceof Error && err.message
                      ? t.materials.previewErrorFallback
                      : t.materials.previewErrorFallback,
                  );
                  setLoading(false);
                  if (loadingTaskRef) {
                    void loadingTaskRef.destroy().catch(() => {});
                  }
                }
              };
              void fetchChunk(0);
            }

            override abort() {
              transportAbort.abort();
            }
          }

          const transport = new HttpRangePdfTransport(totalBytes, null, false);
          loadingTask = pdfjs.getDocument({
            range: transport,
            rangeChunkSize: PDF_RANGE_CHUNK_BYTES,
            disableRange: false,
            disableStream: true,
            disableAutoFetch: true,
          });
        } else {
          let bytes = getCachedPdfBytes(resolvedUrl);
          if (bytes) {
            void unusedFallbackRes?.body?.cancel().catch(() => {});
            unusedFallbackRes = null;
          } else {
            reportProgress({ loaded: 0, total: totalBytes, mode: "download" }, true);
            const res =
              unusedFallbackRes ??
              (await fetch(resolvedUrl, {
                credentials: "include",
                signal: controller.signal,
              }));
            unusedFallbackRes = null;
            if (!res.ok) {
              const errJson = await res.json().catch(() => ({}));
              throw new Error(errJson.error || t.materials.previewErrorFallback);
            }
            const declaredTotal = Number(res.headers.get("content-length") || totalBytes || "0");
            if (res.body) {
              const reader = res.body.getReader();
              const chunks: Uint8Array[] = [];
              let received = 0;
              while (true) {
                const { done, value } = await reader.read();
                if (done) break;
                if (value && value.byteLength > 0) {
                  chunks.push(value);
                  received += value.byteLength;
                  reportProgress(
                    {
                      loaded: received,
                      total: declaredTotal,
                      mode: "download",
                    },
                    declaredTotal > 0 && received >= declaredTotal,
                  );
                }
              }
              if (controller.signal.aborted) return;
              reportProgress(
                {
                  loaded: received,
                  total: declaredTotal || received,
                  mode: "download",
                },
                true,
              );
              const merged = new Uint8Array(received);
              let offset = 0;
              for (const c of chunks) {
                merged.set(c, offset);
                offset += c.byteLength;
              }
              bytes = merged;
            } else {
              bytes = new Uint8Array(await res.arrayBuffer());
            }
            if (controller.signal.aborted) return;
            setCachedPdfBytes(resolvedUrl, bytes);
          }

          loadingTask = pdfjs.getDocument({ data: bytes });
        }

        loadingTaskRef = loadingTask;
        const loadedDoc = await loadingTask.promise;
        if (controller.signal.aborted) {
          void loadingTask.destroy().catch(() => {});
          return;
        }
        try {
          const firstPage = await loadedDoc.getPage(1);
          const vp = firstPage.getViewport({ scale: 1 });
          if (vp.width > 0 && vp.height > 0 && !controller.signal.aborted) {
            setEstimatedRatio(vp.height / vp.width);
          }
        } catch {
          // Keep default A4 ratio
        }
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
        void unusedFallbackRes?.body?.cancel().catch(() => {});
        unusedFallbackRes = null;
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
  }, [pdfUrl, knownSizeBytes, t.materials.previewErrorFallback]);

  // Keyboard navigation in Single / Slide mode
  useEffect(() => {
    if (viewMode !== "single" || numPages <= 1) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target;
      if (
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        (target instanceof HTMLElement && target.isContentEditable)
      ) {
        return;
      }
      const wrapper = wrapperRef.current;
      const ownerDialog = wrapper?.closest('[role="dialog"], [aria-modal="true"]') ?? null;
      const openOverlays = Array.from(
        document.querySelectorAll<HTMLElement>(
          '[role="dialog"], [aria-modal="true"], .yarl__portal_open',
        ),
      );
      if (openOverlays.some((el) => el !== ownerDialog && !el.contains(wrapper))) {
        return;
      }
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
    const isDeterminate =
      loadProgress.mode === "download" &&
      loadProgress.total > 0 &&
      loadProgress.loaded > 0;
    const pct = isDeterminate
      ? Math.min(100, Math.round((loadProgress.loaded / loadProgress.total) * 100))
      : null;

    return (
      <div
        role="status"
        aria-live="polite"
        className="flex h-[55vh] min-h-[320px] flex-col items-center justify-center gap-3 rounded-xl border border-vibe-border bg-vibe-canvas p-6 text-center"
      >
        <Loader2 className="h-7 w-7 animate-spin text-vibe-brand" />
        <p id={progressLabelId} className="text-sm font-medium text-vibe-sub">
          {t.materials.preparingPreview}
        </p>
        <div className="w-full max-w-xs space-y-1.5">
          <progress
            className="vibe-progress"
            aria-labelledby={progressLabelId}
            max={100}
            value={pct ?? undefined}
          />
          {loadProgress.total > 0 && (
            <p className="font-mono font-tabular text-xs text-vibe-dim">
              {loadProgress.loaded > 0
                ? `${formatCompactMb(loadProgress.loaded)} / ${formatCompactMb(loadProgress.total)}${pct !== null ? ` (${pct}%)` : ""}`
                : formatCompactMb(loadProgress.total)}
            </p>
          )}
        </div>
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
  const useLazy = viewMode === "scroll" && numPages > 3;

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
              <span className="px-1 font-tabular text-xs font-semibold text-vibe-sub">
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
            <span className="px-1 font-tabular text-xs font-semibold text-vibe-sub">
              {t.materials.pageOfLabel
                .replace("{page}", String(pageNumber))
                .replace("{total}", String(numPages))}
            </span>
          )}

          {numPages > 1 && (
            <div
              className="vibe-segmented"
              role="group"
              aria-label={`${t.materials.singlePageMode} / ${t.materials.scrollAllMode}`}
            >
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
            title={t.materials.fitWidthLabel}
            onClick={() => setScale("fit")}
            className={
              scale === "fit"
                ? "vibe-btn-primary vibe-btn-sm font-tabular"
                : "vibe-btn-secondary vibe-btn-sm font-tabular"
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
        role="region"
        aria-label={title ?? t.materials.preview}
        className="relative flex-1 space-y-4 overflow-auto bg-slate-200/70 p-4 dark:bg-slate-950/70"
      >
        {pageIndices.map((p) => (
          <PdfPageCanvas
            key={p}
            pdf={pdf}
            pageNumber={p}
            scale={scale}
            containerWidth={stageWidth}
            estimatedRatio={estimatedRatio}
            inView={!useLazy || visiblePages.has(p)}
            isScrollMode={viewMode === "scroll"}
            registerHolder={registerHolder}
          />
        ))}
      </div>
    </div>
  );
}
