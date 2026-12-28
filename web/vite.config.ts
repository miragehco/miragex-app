import path from "path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  build: {
    outDir: "../cmd/miragex-desk/dist",
    emptyOutDir: true,
    sourcemap: false,
    chunkSizeWarningLimit: 1500,
  },
  server: {
    port: 5179,
    proxy: {
      "/api": {
        target: "http://127.0.0.1:19097",
        changeOrigin: true,
        ws: true,
      },
      "/proxies": "http://127.0.0.1:19097",
      "/group": "http://127.0.0.1:19097",
      "/configs": "http://127.0.0.1:19097",
      "/connections": {
        target: "http://127.0.0.1:19097",
        ws: true,
      },
      "/logs": {
        target: "http://127.0.0.1:19097",
        ws: true,
      },
      "/traffic": {
        target: "http://127.0.0.1:19097",
        ws: true,
      },
      "/version": "http://127.0.0.1:19097",
      "/rules": "http://127.0.0.1:19097",
    },
  },
});
