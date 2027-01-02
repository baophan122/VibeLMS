"use client";

import Lightbox from "yet-another-react-lightbox";
import Zoom from "yet-another-react-lightbox/plugins/zoom";
import Fullscreen from "yet-another-react-lightbox/plugins/fullscreen";
import "yet-another-react-lightbox/styles.css";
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
