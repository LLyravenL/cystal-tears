import React, { useEffect, useMemo, useState } from "react";
import { artMemory, artOrder } from "./art.js";

/**
 * Paints only a banner URL supplied by AniList. It preloads through this site's artwork ladder so
 * the shelf never flashes a broken-image icon and never substitutes a poster or TMDB image.
 */
export default function AnimeTitleBanner({ src, alt = "", className = "" }) {
  const sources = useMemo(() => (src ? artOrder(src) : []), [src]);
  const signature = sources.join("|");
  const [shown, setShown] = useState("");

  useEffect(() => {
    let cancelled = false;
    let index = 0;
    let pending = null;
    setShown("");

    const tryNext = () => {
      if (cancelled || index >= sources.length) return;
      const url = sources[index++];
      pending = new Image();
      pending.onload = () => {
        artMemory.note(url, true);
        if (!cancelled) setShown(url);
      };
      pending.onerror = () => {
        artMemory.note(url, false);
        tryNext();
      };
      pending.src = url;
    };

    tryNext();
    return () => {
      cancelled = true;
      if (pending) {
        pending.onload = null;
        pending.onerror = null;
      }
    };
  }, [signature]);

  if (!shown) return null;
  return (
    <img
      className={className}
      src={shown}
      alt={alt}
      loading="lazy"
      decoding="async"
      onError={() => {
        artMemory.note(shown, false);
        setShown("");
      }}
    />
  );
}
