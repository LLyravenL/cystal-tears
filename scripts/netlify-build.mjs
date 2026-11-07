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
  `/api/*  ${origin}/api/:splat  200!\n` +
    `/tenrai-api/*  https://api.tenrai.org/v1/:splat  200\n` +
    `/klipy-api/*  https://api.klipy.com/:splat  200\n` +
    `/giphy-api/*  https://api.giphy.com/:splat  200\n` +
    `/tmdb-api/*  https://api.themoviedb.org/3/:splat  200\n` +
    `/tmdb-img/*  https://image.tmdb.org/:splat  200\n` +
    `/*  /index.html  200\n`,
);
console.log(
  "Netlify build ready. API uses same-origin proxy; Socket.IO uses the backend directly with short-lived room tickets.",
);
