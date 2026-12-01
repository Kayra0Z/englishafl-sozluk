import { readFileSync } from "node:fs";
import babel from "@rolldown/plugin-babel";
import react, { reactCompilerPreset } from "@vitejs/plugin-react";
import { defineConfig, loadEnv, type Plugin } from "vite";
import { VitePWA } from "vite-plugin-pwa";
import { materialSymbols } from "./scripts/material-symbols";
import { sitemap } from "./scripts/sitemap.js";

function devApi(): Plugin {
  return {
    name: "dev-api",
    configureServer(server) {
      Object.assign(process.env, loadEnv(server.config.mode, server.config.root, ""));
      for (const name of ["page", "ai", "word"]) {
        server.middlewares.use(`/api/${name}`, (req, res) => {
          void (async () => {
            const handlers = (await server.ssrLoadModule(`/api/${name}.ts`)) as Record<string, unknown>;
            const handler = handlers[req.method ?? "GET"];
            if (typeof handler !== "function") {
              res.statusCode = 405;
              res.end();
              return;
            }
            const headers = new Headers();
            for (const [key, value] of Object.entries(req.headers)) {
              if (typeof value === "string") headers.set(key, value);
            }
            const chunks: Uint8Array[] = [];
            for await (const chunk of req) chunks.push(chunk as Uint8Array);
            const url = new URL(req.originalUrl ?? "", `http://${req.headers.host ?? "localhost"}`);
            const request = new Request(url, {
              method: req.method ?? "GET",
              headers,
              ...(chunks.length > 0 && { body: Buffer.concat(chunks) }),
            });
            const response = (await (handler as (request: Request) => Promise<Response>)(request)) as Response;
            res.statusCode = response.status;
            response.headers.forEach((value, key) => {
              res.setHeader(key, value);
            });
            res.end(new Uint8Array(await response.arrayBuffer()));
          })().catch(() => {
            res.statusCode = 500;
            res.end();
          });
        });
      }
    },
  };
}

const { version } = JSON.parse(readFileSync("package.json", "utf8")) as { version: string };

export default defineConfig({
  define: { __APP_VERSION__: JSON.stringify(version) },
  plugins: [
    devApi(),
    react(),
    materialSymbols("src"),
    sitemap(),
    babel({ presets: [reactCompilerPreset()] }),
    VitePWA({
      registerType: "prompt",
      includeAssets: ["favicon.ico", "apple-touch-icon.png", "icon-192.png", "icon-512.png", "mark.png"],
      manifest: {
        name: "EnglishAFL Sözlük",
        short_name: "Sözlük",
        id: "/",
        description: "İngilizce sözlük, okuma ve kelime çalışma uygulaması. Ücretsiz, reklamsız, hesapsız.",
        lang: "tr",
        start_url: "/",
        display: "standalone",
        background_color: "#fff8f1",
        theme_color: "#fff8f1",

        icons: [
          { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
          { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
          { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],

        file_handlers: [
          {
            action: "/oku",
            accept: {
              "application/epub+zip": [".epub"],
              "application/pdf": [".pdf"],
              "text/plain": [".txt"],
              "text/html": [".html", ".htm"],
              "text/markdown": [".md"],
              "application/x-fictionbook+xml": [".fb2"],
              "application/vnd.openxmlformats-officedocument.wordprocessingml.document": [".docx"],
              "application/x-mobipocket-ebook": [".mobi", ".azw3"],
            },
          },
        ],
        launch_handler: { client_mode: ["focus-existing", "auto"] },

        share_target: {
          action: "/oku/paylas",
          method: "POST",
          enctype: "multipart/form-data",
          params: {
            title: "title",
            text: "text",
            url: "url",
            files: [
              {
                name: "books",
                accept: ["application/epub+zip", ".epub", "application/pdf", ".pdf", "text/plain", ".txt"],
              },
            ],
          },
        },
      },
      workbox: {
        globPatterns: ["**/*.{js,css,html,svg,woff2}", "*.{png,ico}"],
        importScripts: ["share-target.js"],

        globIgnores: [
          "**/*-{cyrillic,cyrillic-ext,greek,vietnamese}-*.woff2",
          "**/{atkinson-hyperlegible,opendyslexic}-*.woff2",
          "**/assets/pdf-*.js",
        ],
        navigateFallback: "/index.html",
        navigateFallbackDenylist: [
          /^\/(robots\.txt|sitemap[\w-]*\.xml)$/,
          /^\/api\//,
          /^\/dict\//,
          /^\/english\//,
          /^\/exam\//,
          /^\/charts\//,
        ],
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.pathname.startsWith("/dict/en-en/"),
            handler: "CacheFirst",
            options: { cacheName: "dict-en-en", expiration: { maxEntries: 1300 } },
          },
          {
            urlPattern: ({ url }) => url.pathname.startsWith("/dict/en-de/"),
            handler: "CacheFirst",
            options: { cacheName: "dict-en-de", expiration: { maxEntries: 1300 } },
          },
          {
            urlPattern: ({ url }) => url.pathname.startsWith("/dict/"),
            handler: "CacheFirst",
            options: { cacheName: "dict", expiration: { maxEntries: 2000 } },
          },
          {
            urlPattern: ({ url }) => url.pathname.startsWith("/english/"),
            handler: "CacheFirst",
            options: { cacheName: "english", expiration: { maxEntries: 1300 } },
          },
          {
            urlPattern: ({ url }) => url.pathname.startsWith("/examples/"),
            handler: "CacheFirst",
            options: { cacheName: "examples", expiration: { maxEntries: 600 } },
          },
          {
            urlPattern: ({ url }) => url.pathname.startsWith("/exam/"),
            handler: "CacheFirst",
            options: { cacheName: "exam", expiration: { maxEntries: 80 } },
          },
          {
            urlPattern: ({ url }) => url.pathname.startsWith("/charts/"),
            handler: "StaleWhileRevalidate",
            options: { cacheName: "charts", expiration: { maxEntries: 500 } },
          },
          {
            urlPattern: ({ url }) => url.pathname.startsWith("/lists/"),
            handler: "StaleWhileRevalidate",
            options: { cacheName: "lists", expiration: { maxEntries: 20 } },
          },
          {
            urlPattern: ({ url }) => /\/assets\/pdf(\.worker\.min)?-[^/]*\.m?js$/.test(url.pathname),
            handler: "CacheFirst",
            options: { cacheName: "pdf", expiration: { maxEntries: 4 } },
          },
          {
            urlPattern: ({ url }) => /\/(atkinson-hyperlegible|opendyslexic)-[^/]*\.woff2?$/.test(url.pathname),
            handler: "CacheFirst",
            options: { cacheName: "reader-fonts", expiration: { maxEntries: 20 } },
          },
          {
            urlPattern: ({ url }) =>
              url.origin === "https://fonts.googleapis.com" || url.origin === "https://fonts.gstatic.com",
            handler: "StaleWhileRevalidate",
            options: { cacheName: "google-fonts", expiration: { maxEntries: 10 } },
          },
        ],
      },
    }),
  ],
});
