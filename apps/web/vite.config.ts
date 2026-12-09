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
        // Defer heavy optional Three.js WebGL bundle until a user opens the BIM Viewer
        globIgnores: ["**/three-*.js"],
        runtimeCaching: [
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
          {
            // Never cache authenticated API responses in Workbox CacheStorage
            // to prevent cross-tenant/cross-user data leakage on shared devices.
            urlPattern: /\/api\/.*/i,
            handler: "NetworkOnly",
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
            if (id.includes("leaflet") || id.includes("react-leaflet"))
              return "leaflet";
            if (id.includes("konva") || id.includes("react-konva"))
              return "konva";
            if (id.includes("react-big-calendar")) return "calendar";
            if (id.includes("@sentry")) return "sentry";
            if (id.includes("@radix-ui") || id.includes("lucide-react"))
              return "ui-vendor";
            if (
              id.includes("react/") ||
              id.includes("react-dom") ||
              id.includes("react-router")
            )
              return "react-core";
            return "vendor"; // catch-all for other dependencies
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
