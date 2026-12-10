import React, { useEffect, useMemo, useState } from "react";
import { artMemory, artOrder } from "./art.js";

const IMAGE_TIMEOUT_MS = 1200;
const PRIORITY_IMAGE_TIMEOUT_MS = 1800;

/**
 * Paints a title-specific landscape banner. Try each image and its proxy before the next source,
 * moving on after errors or stalls so an unavailable CDN cannot hide the banner.
 */
export default function AnimeTitleBanner({ src, fallbackSrc = "", secondFallbackSrc = "", finalFallbackSrc = "", alt = "", className = "", backdropClassName = "", onLoad, prioritySrcs = [] }) {
  const prioritySignature = prioritySrcs.join("|");
  const sources = useMemo(() => [...new Set([...prioritySrcs, ...[src, fallbackSrc, secondFallbackSrc, finalFallbackSrc].filter(Boolean).flatMap((url) => artOrder(url))])], [src, fallbackSrc, secondFallbackSrc, finalFallbackSrc, prioritySignature]);
  const signature = sources.join("|");
  const [shown, setShown] = useState("");

  useEffect(() => {
    let cancelled = false;
    let index = 0;
    let pending = null;
    let timer = 0;

    const clearPending = () => {
      if (timer) window.clearTimeout(timer);
      timer = 0;
      if (pending) {
        pending.onload = null;
        pending.onerror = null;
      }
      pending = null;
    };

    const tryNext = () => {
      if (cancelled || index >= sources.length) return;
      const url = sources[index++];
      const picture = new Image();
      pending = picture;

      const refuse = () => {
        if (cancelled || pending !== picture) return;
        clearPending();
        artMemory.note(url, false);
        tryNext();
      };

      timer = window.setTimeout(refuse, prioritySrcs.includes(url) ? PRIORITY_IMAGE_TIMEOUT_MS : IMAGE_TIMEOUT_MS);
      picture.onload = () => {
        if (cancelled || pending !== picture) return;
        clearPending();
        artMemory.note(url, true);
        setShown(url);
      };
      picture.onerror = refuse;
      picture.src = url;
    };

    setShown("");
    tryNext();
    return () => {
      cancelled = true;
      clearPending();
    };
  }, [signature]);

  if (!shown) return null;
  return (
    <>
      {backdropClassName && <img className={backdropClassName} src={shown} alt="" aria-hidden="true" decoding="async" />}
      <img
        className={className}
        src={shown}
        alt={alt}
        loading="eager"
        decoding="async"
        onLoad={onLoad}
        onError={() => {
          artMemory.note(shown, false);
          setShown("");
        }}
      />
    </>
  );
}
