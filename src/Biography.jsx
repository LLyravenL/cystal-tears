import React from "react";
export default function Biography() {
  return (
    <article className="biography-page">
      <img
        className="biography-picture"
        src="/site-icon.jpg"
        alt="AIR artwork"
      />
      <div className="biography-copy">
        <span className="biography-label">the person behind crystal tears</span>
        <h1>
          hey, i’m <strong>Léloill Lyraven Lenoirmystère</strong>
        </h1>
        <p>
          a smol developer making an anime website because apparently watching
          anime wasn't enough.
        </p>
        <p>
          <strong>crystal tears</strong> is my little project inspired by
          frutiger aero, old internet aesthetics, and my questionable life
          decisions.
        </p>
        <p>
          i write code, break things, spend 40 minutes fixing a missing
          semicolon, and somehow call it progress.
        </p>
        <p>
          still learning, still figuring stuff out, and hoping it turns out the
          way i imagined.
        </p>
      </div>
    </article>
  );
}
