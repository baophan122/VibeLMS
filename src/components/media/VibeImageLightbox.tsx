"use client";

import { useState } from "react";
import Lightbox from "yet-another-react-lightbox";
import Zoom from "yet-another-react-lightbox/plugins/zoom";
import Fullscreen from "yet-another-react-lightbox/plugins/fullscreen";
import "yet-another-react-lightbox/styles.css";
import { Maximize2 } from "lucide-react";
import { useLocale } from "@/components/providers/LocaleProvider";

export interface LightboxSlideItem {
  src: string;
  alt?: string;
  title?: string;
}

export function VibeImageLightbox({
  open,
  onClose,
  slides,
  index = 0,
}: {
  open: boolean;
  onClose: () => void;
  slides: LightboxSlideItem[];
  index?: number;
}) {
  if (!open || slides.length === 0) return null;
  return (
    <Lightbox
      open={open}
      close={onClose}
      index={index}
      slides={slides.map((s) => ({ src: s.src, alt: s.alt ?? s.title ?? "" }))}
      plugins={[Zoom, Fullscreen]}
      zoom={{ maxZoomPixelRatio: 4, scrollToZoom: true }}
      carousel={{ finite: slides.length <= 1 }}
      render={
        slides.length <= 1
          ? { buttonPrev: () => null, buttonNext: () => null }
          : undefined
      }
      styles={{
        container: { backgroundColor: "rgba(9, 13, 24, 0.92)" },
      }}
    />
  );
}

/**
 * Clickable image wrapper that opens a full pinch-to-zoom, pan, and fullscreen lightbox.
 */
export function VibeZoomableImage({
  src,
  alt,
  className = "",
  containerClassName = "",
}: {
  src: string;
  alt: string;
  className?: string;
  containerClassName?: string;
}) {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`${t.materials.clickToZoomLabel}: ${alt}`}
        className={`group relative block cursor-zoom-in overflow-hidden text-left ${containerClassName}`}
      >
        {/* Authenticated /api/files/* media intentionally uses native <img> (next.config.ts images.unoptimized=true) */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt={alt} className={className} />
        <span className="pointer-events-none absolute right-2.5 bottom-2.5 inline-flex items-center gap-1 rounded-lg bg-slate-950/75 px-2.5 py-1 text-[11px] font-semibold text-white opacity-0 backdrop-blur-xs transition group-hover:opacity-100">
          <Maximize2 className="h-3 w-3" />
          {t.materials.clickToZoomLabel}
        </span>
      </button>
      <VibeImageLightbox
        open={open}
        onClose={() => setOpen(false)}
        slides={[{ src, alt }]}
      />
    </>
  );
}
