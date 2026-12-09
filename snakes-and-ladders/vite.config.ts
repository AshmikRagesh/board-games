import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

/**
 * The public address of the site, for the link preview tags in index.html (they need a full URL).
 * Set SITE_URL to override, e.g. for a custom domain later.
 */
const SITE_URL = process.env.SITE_URL ?? "https://play-snakes-and-ladders.vercel.app/";

const siteUrl = (): Plugin => ({
  name: "site-url",
  transformIndexHtml: {
    order: "pre",
    handler: (html) => html.replaceAll("%SITE_URL%", SITE_URL.endsWith("/") ? SITE_URL : `${SITE_URL}/`),
  },
});

export default defineConfig({
  base: process.env.BASE_PATH ?? "/",
  plugins: [react(), siteUrl()],
  // Vercel sets VERCEL=1 while it builds; the analytics script is only added there.
  define: { __ON_VERCEL__: JSON.stringify(!!process.env.VERCEL) },
  server: { port: 5199 },
  build: {
    // The 3D engine is most of the download and rarely changes, so it gets a file of its own:
    // after an update, returning players' browsers only fetch the (much smaller) game code again.
    chunkSizeWarningLimit: 700,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes("node_modules/three")) return "three";
          if (/node_modules\/(react|react-dom|scheduler)\//.test(id)) return "react";
        },
      },
    },
  },
});
