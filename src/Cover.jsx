import React, { useEffect, useState } from "react";

// A cover that tries more than one way to load.
//
// Every picture in the Visual Novels section used to be a CSS background. A background that
// fails is invisible: no error, no fallback, just an empty white card - which is what a phone
// without a route to VNDB's CDN showed. An <img> reports the failure, so this one can walk to the
// other route to the same picture before giving up, and the card still says something when both
// are gone.

const PROXY = "/api/vndb/img?u=";

function routes(src) {
  if (!src) return [];
  const list = [src];
  if (src.indexOf(PROXY) === 0) {
    // a proxied address: the picture straight from the CDN is the other way to it
    try {
      const raw = decodeURIComponent(src.slice(PROXY.length));
      if (/^https:\/\//.test(raw)) list.push(raw);
    } catch {
      /* not a decodable address */
    }
  } else if (/^https:\/\/(t|s)\.vndb\.org\//i.test(src)) {
    list.push(`${PROXY}${encodeURIComponent(src)}`);
  }
  return list;
}

export default function Cover({ src, fallbackSrc, className = "", alt = "", eager = false, ...rest }) {
  const [route, setRoute] = useState(0);
  const [gone, setGone] = useState(false);
  const list = [...new Set([...routes(src), ...routes(fallbackSrc)])];

  useEffect(() => {
    setRoute(0);
    setGone(false);
  }, [src, fallbackSrc]);

  if (gone || !list.length) {
    return <span className={`${className} is-empty`} aria-hidden="true" {...rest} />;
  }

  return (
    <img
      {...rest}
      className={`${className}${route > 0 ? " is-detour" : ""}`}
      src={list[Math.min(route, list.length - 1)]}
      alt={alt}
      loading={eager ? "eager" : "lazy"}
      decoding="async"
      onError={() => {
        if (route + 1 < list.length) setRoute(route + 1);
        else setGone(true);
      }}
    />
  );
}
