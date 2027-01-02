"use client";

import { useEffect, useId, useRef } from "react";
import Lightbox from "yet-another-react-lightbox";
import Zoom from "yet-another-react-lightbox/plugins/zoom";
import Fullscreen from "yet-another-react-lightbox/plugins/fullscreen";
import "yet-another-react-lightbox/styles.css";
import { isTopOverlayLayer, popOverlayLayer, pushOverlayLayer } from "@/components/ui";
import type { LightboxSlideItem } from "./VibeImageLightbox";

export interface VibeImageLightboxInnerProps {
  open: boolean;
  onClose: () => void;
  slides: LightboxSlideItem[];
  index?: number;
}

export default function VibeImageLightboxInner({
  open,
  onClose,
  slides,
  index = 0,
}: VibeImageLightboxInnerProps) {
  const layerId = useId();
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    // Coordinate Escape layering and ref-counted body scroll lock via the shared overlay stack
    // so closing a lightbox opened inside ModalDialog never dismisses the modal or unlocks its scroll.
    pushOverlayLayer(layerId, { lockScroll: true });
    const previousActive = document.activeElement as HTMLElement | null;

    const onKeyDown = (e: KeyboardEvent) => {
      if (!isTopOverlayLayer(layerId)) return;
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopImmediatePropagation();
        onCloseRef.current();
      }
    };
    window.addEventListener("keydown", onKeyDown);

    return () => {
      window.removeEventListener("keydown", onKeyDown);
      popOverlayLayer(layerId);
      if (
        previousActive &&
        previousActive.isConnected &&
        typeof previousActive.focus === "function"
      ) {
        previousActive.focus();
      }
    };
  }, [open, layerId]);

  return (
    <Lightbox
      open={open}
      close={onClose}
      index={index}
      slides={slides.map((s) => ({ src: s.src, alt: s.alt ?? s.title ?? "" }))}
      plugins={[Zoom, Fullscreen]}
      zoom={{ maxZoomPixelRatio: 4, scrollToZoom: true }}
      carousel={{ finite: slides.length <= 1 }}
      noScroll={{ disabled: true }}
      controller={{ closeOnEscape: false }}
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
