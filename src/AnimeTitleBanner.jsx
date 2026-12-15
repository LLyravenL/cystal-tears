import React, { useEffect, useMemo, useState } from "react";
import { artMemory, artOrder } from "./art.js";
import { chooseBackdrop, loadPicture } from "./backdrop-choice.js";

const IMAGE_TIMEOUT_MS = 1200;
// A user-chosen picture (Catbox) is large and fetched cold. Giving it up early let the fallbacks
// show in its place, so it gets real time to arrive.
const PRIORITY_IMAGE_TIMEOUT_MS = 8000;

const loadAndRemember = (url) => loadPicture(url).then((ok) => {
  artMemory.note(url, ok);
  return ok;
});

/**
 * Paints a title-specific landscape banner from a ranked list of addresses (see backdrop-choice.js).
 * The first address that loads wins; the picture on screen stays until a better one has arrived.
 */
export default function AnimeTitleBanner({ src, fallbackSrc = "", secondFallbackSrc = "", finalFallbackSrc = "", alt = "", className = "", backdropClassName = "", onLoad, prioritySrcs = [] }) {
  const prioritySignature = prioritySrcs.join("|");
  const sources = useMemo(() => [...new Set([...prioritySrcs, ...[src, fallbackSrc, secondFallbackSrc, finalFallbackSrc].filter(Boolean).flatMap((url) => artOrder(url))])], [src, fallbackSrc, secondFallbackSrc, finalFallbackSrc, prioritySignature]);
  const signature = sources.join("|");
  const [chosen, setChosen] = useState("");

  useEffect(() => {
    if (!sources.length) return undefined;
    return chooseBackdrop(sources, {
      load: loadAndRemember,
      timeoutFor: (url) => (prioritySrcs.includes(url) ? PRIORITY_IMAGE_TIMEOUT_MS : IMAGE_TIMEOUT_MS),
      onChoose: setChosen,
    });
  }, [signature]);

  const shown = sources.includes(chosen) ? chosen : "";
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
          setChosen("");
        }}
      />
    </>
  );
}
