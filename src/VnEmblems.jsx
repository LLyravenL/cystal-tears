import React from "react";
import {Check,Feather,Hourglass,Snowflake} from "lucide-react";
export function CicadaEmblem({ className = "tp-cicada-emblem" }) {
  return (<svg className={className} viewBox="0 0 32 36" fill="none" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
                      <path d="M13 9 11 5M19 9l2-4M13 11c-4-4-9-3-9 1 0 6 4 13 9 16V11Zm6 0c4-4 9-3 9 1 0 6-4 13-9 16V11Z" />
                      <path d="m6 12 7 10M26 12l-7 10M8 18l5-2M24 18l-5-2M13 15l-3-3M19 15l3-3" opacity=".65" />
                      <path d="M13 10c0-4 6-4 6 0v16l-3 6-3-6V10ZM13 17h6M13 21h6M14 26h4" />
                    </svg>);
}

// Fixed-viewBox marks cannot inherit the flexible width of button labels.
export function DangoEmblem({ family = false }) {
  const dango = (x, y, color, key) => <g key={key} transform={`translate(${x} ${y})`}>
    <path d="M1 10C1 4 4 1 9 1s8 3 8 9c0 4-3 5-8 5S1 14 1 10Z" fill={color} stroke="currentColor" strokeWidth=".9" />
    <path d="M6 7v3m6-3v3" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
  </g>;
  return <svg className={family ? "tp-dango-family" : "tp-dango-emblem"} width={family ? 42 : 18} height={family ? 22 : 16} viewBox={family ? "0 0 44 23" : "0 0 18 16"} aria-hidden="true" focusable="false">
    {family ? <>{dango(0,6,"#d7e4f1","blue")}{dango(25,6,"#e7e5c8","cream")}{dango(12,0,"#ebcbd8","pink")}</> : dango(0,0,"#ebcbd8","pink")}
  </svg>;
}

export function BaseballEmblem() {
  return <svg className="tp-baseball-emblem" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true" focusable="false">
    <circle cx="12" cy="12" r="10" fill="#fffaf0" />
    <path d="M5 5c7 2 7 12 0 14M19 5c-7 2-7 12 0 14" stroke="#aa4f51" strokeDasharray="2 1.5" />
  </svg>;
}

// A small white narcissus with a warm yellow centre, kept outside the video.
export function NarcissusEmblem() {
  return <svg className="tp-narcissus-emblem" width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
    <g fill="#fffef6" stroke="#a8aa94" strokeWidth=".8">
      <ellipse cx="12" cy="6.3" rx="2.7" ry="5" /><ellipse cx="12" cy="17.7" rx="2.7" ry="5" />
      <ellipse cx="12" cy="6.3" rx="2.7" ry="5" transform="rotate(60 12 12)" /><ellipse cx="12" cy="17.7" rx="2.7" ry="5" transform="rotate(60 12 12)" />
      <ellipse cx="12" cy="6.3" rx="2.7" ry="5" transform="rotate(120 12 12)" /><ellipse cx="12" cy="17.7" rx="2.7" ry="5" transform="rotate(120 12 12)" />
    </g><circle cx="12" cy="12" r="3" fill="#d9bd68" stroke="#ad9552" strokeWidth=".7" />
  </svg>;
}

export function CompletionEmblem({ hourglass, higurashi, corpse, air, clannad, kanon, littleBusters, narcissu }) {
  if (narcissu) return <NarcissusEmblem />;
  if (littleBusters) return <BaseballEmblem />;
  if (kanon) return <Snowflake size={15} aria-hidden="true" />;
  if (clannad) return <DangoEmblem />;
  if (air) return <Feather size={14} aria-hidden="true" />;
  if (hourglass) return <Hourglass size={14} aria-hidden="true" />;
  if (higurashi) return <CicadaEmblem className="tp-completion-cicada" />;
  if (corpse) return <svg className="tp-completion-blood" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false">
    <path d="M9 7c3-2 7-1 8 2 2 2 1 5-1 6l-1 5c-.3 1-1.8 1-2 0l-.5-3c-3 1-6-1-6-4-2-2-1-5 2.5-6Z" />
    <circle cx="4" cy="5" r="1.5" /><circle cx="20" cy="7" r="1" /><circle cx="5" cy="18" r="1" /><circle cx="17" cy="3" r="1.2" />
  </svg>;
  return <Check size={14} aria-hidden="true" />;
}

