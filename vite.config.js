import { defineConfig } from "vite";
export default defineConfig({
  server: {
    host: "0.0.0.0",
    port: 5173,
    strictPort: true,
    allowedHosts: true,
    proxy: {
      "/api": {
        target: "http://127.0.0.1:3001",
        changeOrigin: false,
        xfwd: true,
      },
      "/socket.io": {
        target: "http://127.0.0.1:3001",
        changeOrigin: false,
        xfwd: true,
        ws: true,
      },
    },
  },
});
