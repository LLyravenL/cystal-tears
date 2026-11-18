import React, { useState } from "react";
import "./skywater-home.css";

// A live masthead over the illustration, not text or buttons baked into the art.
export function SkywaterMasthead({ menu, account }) {
  return (
    <header className="sky-mast">
      {menu}
      <h1 className="sky-wordmark">
        <svg aria-hidden="true" width="22" height="30" viewBox="0 0 24 34">
          <defs>
            <radialGradient id="sky-drop" cx="65%" cy="72%" r="74%">
              <stop stopColor="#f3ffff" /><stop offset=".37" stopColor="#91eff6" />
              <stop offset=".68" stopColor="#23b4e2" /><stop offset="1" stopColor="#0673a5" />
            </radialGradient>
          </defs>
          <path d="M12 1C10 8 2 16 2 22a10 10 0 0 0 20 0C22 15 15 8 12 1Z" fill="url(#sky-drop)" stroke="#4aa8c7" />
          <path d="M11 9C9 15 5 17 5 21" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" />
        </svg>
        <span>Crystal Tears</span>
      </h1>
      {account}
    </header>
  );
}

// Only the current mobile plate is requested. Unlisted titles and missing plates
// use their catalogue art; the handset never needs the desktop stack of banners.
export function SkywaterArtwork({ anime, fallback }) {
  const plate = anime?.mobileArtwork;
  const [failedPlate, setFailedPlate] = useState(null);
  return (
    <div className="sky-art" aria-hidden="true">
      <div className="spotlight-image active">
        <picture>
          {plate && plate !== failedPlate && <source media="(orientation: portrait)" srcSet={plate} />}
          <img src={fallback} alt="" onError={(e) => {
            if (plate && e.currentTarget.currentSrc.endsWith(plate)) setFailedPlate(plate);
          }} />
        </picture>
      </div>
    </div>
  );
}
