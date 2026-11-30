import React from "react";
import "./title-note.css";

// This is personal list text, not a synopsis: React renders it as text, never HTML.
export default function TitleNote({ note }) {
  const text = typeof note === "string" ? note.trim() : "";
  if (!text) return null;
  return (
    <blockquote className="title-personal-note" aria-label="Your note">
      <p>“{text}”</p>
    </blockquote>
  );
}
