import React, { useEffect, useMemo, useState } from "react";
import { artMemory, artOrder } from "./art.js";

const IMAGE_TIMEOUT_MS = 4000;

/**
 * Paints only a banner URL supplied by AniList. It walks the direct URL and this site's copy in
 * order, moving on after errors *or stalls* so a CDN that never responds cannot hide the banner.
 */
export default function AnimeTitleBanner({ src, alt = "", className = "" }) {
  const sources = useMemo(() => (src ? artOrder(src) : []), [src]);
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

      timer = window.setTimeout(refuse, IMAGE_TIMEOUT_MS);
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
    <img
      className={className}
      src={shown}
      alt={alt}
      loading="eager"
      decoding="async"
      onError={() => {
        artMemory.note(shown, false);
        setShown("");
      }}
    />
  );
}
