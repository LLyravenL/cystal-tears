import "dotenv/config";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
const value = process.env.BACKEND_ORIGIN;
if (!value)
  throw Error(
    "Set BACKEND_ORIGIN in Netlify to your Render HTTPS origin, e.g. https://your-service.onrender.com",
  );
const u = new URL(value);
if (
  u.protocol !== "https:" ||
  u.pathname !== "/" ||
  u.search ||
  u.hash ||
  u.username ||
  u.password
)
  throw Error(
    "BACKEND_ORIGIN must be an HTTPS origin, without a path or credentials.",
  );
const origin = u.origin;
const child = spawnSync(
  process.execPath,
  ["node_modules/vite/bin/vite.js", "build"],
  { stdio: "inherit", env: { ...process.env, VITE_REALTIME_URL: origin } },
);
if (child.status !== 0) process.exit(child.status || 1);
fs.writeFileSync(
  "dist/_redirects",
  `/share/vn/:id  ${origin}/share/vn/:id  200!\n` +
    `/api/*  ${origin}/api/:splat  200!\n` +
    `/tenrai-api/*  https://api.tenrai.org/v1/:splat  200\n` +
    `/klipy-api/*  https://api.klipy.com/:splat  200\n` +
    `/tmdb-api/*  https://api.themoviedb.org/3/:splat  200\n` +
    `/tmdb-img/*  https://image.tmdb.org/:splat  200\n` +
    `/christmas-music.mp3  https://file.garden/ayz3SQiHMic8z9lL/Christmas%20Music%20Playlist%20%F0%9F%8E%84%20Christmas%20Songs%20to%20Enjoy%20All%20Season.mp3  302\n` +
    `/*  /index.html  200\n`,
);
console.log(
  "Netlify build ready. API uses same-origin proxy; Socket.IO uses the backend directly with short-lived room tickets.",
);
