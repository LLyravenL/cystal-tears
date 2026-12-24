import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import legacy from "@vitejs/plugin-legacy";

export default defineConfig({
  plugins: [
    react(),
    legacy({
      targets: ["defaults", "chrome >= 49", "android >= 6"],
    }),
  ],
  server: {
    host: "0.0.0.0",
    port: 5173,
    strictPort: true,
    allowedHosts: true,
    proxy: {
      // 🟢 ADD THIS: Proxy TMDB Images to fix Android 6 Mixed Content blocks
      // Music files are served from the same origin (Android 6 cannot load catbox directly).
      "/christmas-music.mp3": {
        target: "https://file.garden",
        changeOrigin: true,
        rewrite: () => "/ayz3SQiHMic8z9lL/Christmas%20Music%20Playlist%20%F0%9F%8E%84%20Christmas%20Songs%20to%20Enjoy%20All%20Season.mp3",
        secure: true,
      },
      "/catbox": {
        target: "https://files.catbox.moe",
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/catbox/, ''),
        secure: true,
      },
      "/tmdb-img": {
        target: "https://image.tmdb.org",
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/tmdb-img/, ''),
        secure: true,
      },
      "/tmdb-api": {
        target: "https://api.themoviedb.org/3",
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/tmdb-api/, ''),
        secure: true,
      },
      "/klipy-api": {
        target: "https://api.klipy.com",
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/klipy-api/, ''),
        secure: true,
      },
      "/tenrai-api": {
        target: "https://api.tenrai.org/v1",
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/tenrai-api/, ''),
        secure: true,
      },
      "/share/vn": {
        target: "http://localhost:3001",
        changeOrigin: true,
      },
      "/api": {
        target: "http://localhost:3001",
        changeOrigin: true,
        xfwd: true,
      },
      "/socket.io": {
        target: "http://localhost:3001",
        changeOrigin: true,
        xfwd: true,
        ws: true,
      },
    },
  },
});