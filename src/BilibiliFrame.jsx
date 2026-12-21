import React from "react";
import { ArrowUpRight } from "lucide-react";
import { bilibiliUrls } from "./specials.js";

// Bilibili does not expose a dependable cross-origin playback/error signal.
// Keep a native-page escape hatch visible rather than treating iframe load as success.
export default function BilibiliFrame({ special, episode, title }) {
  const urls = bilibiliUrls(special, episode);
  if (!urls) return null;
  // Permit player scripts/storage, but not popups, custom-protocol launches,
  // or top-level navigation (even when triggered by a click).
  return <div className="bilibili-frame">
    <iframe key={urls.embed} src={urls.embed} title={title} frameBorder="0" scrolling="no"
      sandbox="allow-scripts allow-same-origin allow-presentation allow-fullscreen"
      allow="autoplay; fullscreen; picture-in-picture" allowFullScreen referrerPolicy="no-referrer" />
    <a className="bilibili-native-link" href={urls.watch} target="_blank" rel="noopener noreferrer"
      title="If the embed stays black, try the selected episode on this server again later. Availability or sign-in restrictions may still apply."><span>Open in Bilibili</span><ArrowUpRight size={13} aria-hidden="true" /></a>
  </div>;
}
