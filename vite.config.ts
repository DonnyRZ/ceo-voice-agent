import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";
import { assetRecoveryBootstrap } from "./frontend/boot/plugin.ts";

const workspace = fileURLToPath(new URL(".", import.meta.url));

export default defineConfig({
  root: fileURLToPath(new URL("frontend/", import.meta.url)),
  plugins: [react(), tailwindcss(), assetRecoveryBootstrap()],
  server: {
    port: 5173,
    strictPort: true,
    fs: { allow: [workspace] },
    proxy: {
      "/manifest.webmanifest": `http://127.0.0.1:${process.env.API_PORT || 3000}`,
      "/api": `http://127.0.0.1:${process.env.API_PORT || 3000}`,
    },
  },
});
