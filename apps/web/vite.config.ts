import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { fileURLToPath } from "url";
import { VitePWA } from "vite-plugin-pwa";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: "autoUpdate",
      includeAssets: ["favicon.ico", "apple-touch-icon.png", "masked-icon.svg"],
      manifest: {
        name: "Pillar Atrium",
        short_name: "Pillar",
        description: "Construction Management Platform",
        theme_color: "#A68B5B",
        background_color: "#0A0A0A",
        display: "standalone",
        icons: [
          {
            src: "pwa-192x192.png",
            sizes: "192x192",
            type: "image/png",
          },
          {
            src: "pwa-512x512.png",
            sizes: "512x512",
            type: "image/png",
          },
        ],
      },
      workbox: {
        globPatterns: ["**/*.{js,css,html,ico,png,svg,woff,woff2}"],
        // Exclude heavy lazy chunks, route-split pages, and oversized optional assets
        // from immediate install precache; they are cached on first use via CacheFirst.
        globIgnores: [
          "**/logo-light.png",
          "**/*Page-*.js",
          "**/three-*.js",
          "**/pdfjs-*.js",
          "**/pdf.worker.min-*.mjs",
          "**/recharts-*.js",
          "**/d3-vendor-*.js",
          "**/konva-*.js",
          "**/leaflet-*.js",
          "**/leaflet-*.css",
          "**/calendar-*.js",
          "**/calendar-*.css",
          "**/qrcode-*.js",
          "**/markdown-*.js",
          "**/dnd-*.js",
          "**/papaparse-*.js",
        ],
        runtimeCaching: [
          {
            // Never cache authenticated API responses in Workbox CacheStorage
            // to prevent cross-tenant/cross-user data leakage on shared devices.
            urlPattern: /\/api\/.*/i,
            handler: "NetworkOnly",
          },
          {
            // Cache lazy route pages, heavy PDF/WebGL/chart chunks, and styles on first use
            urlPattern: /\/assets\/.*\.(?:js|mjs|css|woff2?)$/i,
            handler: "CacheFirst",
            options: {
              cacheName: "lazy-assets-cache",
              expiration: {
                maxEntries: 180,
                maxAgeSeconds: 60 * 60 * 24 * 30,
              },
              cacheableResponse: {
                statuses: [0, 200],
              },
            },
          },
          {
            urlPattern: /\.(?:png|jpg|jpeg|svg|webp|ico)$/i,
            handler: "CacheFirst",
            options: {
              cacheName: "static-images-cache",
              expiration: {
                maxEntries: 60,
                maxAgeSeconds: 60 * 60 * 24 * 30,
              },
              cacheableResponse: {
                statuses: [0, 200],
              },
            },
          },
          {
            urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
            handler: "CacheFirst",
            options: {
              cacheName: "google-fonts-cache",
              expiration: {
                maxEntries: 10,
                maxAgeSeconds: 60 * 60 * 24 * 365,
              },
              cacheableResponse: {
                statuses: [0, 200],
              },
            },
          },
        ],
      },
    }),
  ],
  build: {
    target: "es2022",
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes("node_modules")) {
            if (id.includes("pdfjs-dist")) return "pdfjs";
            if (
              id.includes(`${path.sep}three${path.sep}`) ||
              id.includes("/three/")
            )
              return "three";
            if (id.includes("recharts")) return "recharts";
            if (
              id.includes("victory-vendor") ||
              id.includes(`${path.sep}d3-`) ||
              id.includes("/d3-") ||
              id.includes("internmap")
            )
              return "d3-vendor";
            if (id.includes("leaflet") || id.includes("react-leaflet"))
              return "leaflet";
            if (id.includes("konva") || id.includes("react-konva"))
              return "konva";
            if (id.includes("react-big-calendar")) return "calendar";
            if (id.includes("html5-qrcode") || id.includes("qrcode.react"))
              return "qrcode";
            if (
              id.includes("react-markdown") ||
              id.includes("remark-") ||
              id.includes("micromark") ||
              id.includes("mdast-") ||
              id.includes("hast-") ||
              id.includes("unist-") ||
              id.includes("unified") ||
              id.includes("vfile")
            )
              return "markdown";
            if (id.includes("@hello-pangea/dnd")) return "dnd";
            if (id.includes("papaparse")) return "papaparse";
            if (id.includes("@sentry")) return "sentry";
            if (id.includes("@radix-ui") || id.includes("lucide-react"))
              return "ui-vendor";
            if (
              id.includes("react/") ||
              id.includes("react-dom") ||
              id.includes("react-router")
            )
              return "react-core";
            return "vendor"; // catch-all for remaining shared dependencies
          }
        },
      },
    },
  },
  esbuild: {
    target: "es2022",
  },
  optimizeDeps: {
    esbuildOptions: {
      target: "es2022",
    },
  },
  resolve: {
    alias: { "@": path.resolve(__dirname, "./src") },
  },
  server: {
    port: 3000,
    host: "127.0.0.1",
    proxy: {
      "/api": { target: "http://127.0.0.1:4000", changeOrigin: true },
      "/docs": {
        target: "http://127.0.0.1:3005",
        changeOrigin: true,
        ws: true,
      },
      "/_next": {
        target: "http://127.0.0.1:3005",
        changeOrigin: true,
        ws: true,
      },
    },
  },
  test: {
    globals: true,
    environment: "jsdom",
    setupFiles: ["./src/__tests__/setup.ts"],
    include: ["src/__tests__/**/*.test.tsx", "src/__tests__/**/*.test.ts"],
    testTimeout: 20000,
    hookTimeout: 20000,
    maxWorkers: 2,
    coverage: {
      provider: "v8",
      reporter: ["text", "json", "html"],
      exclude: ["coverage/**", "dist/**", "**/[.]**", "**/*.d.ts", "**/e2e/**"],
    },
  },
});
