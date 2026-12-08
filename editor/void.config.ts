import { defineConfig } from "void/config";

export default defineConfig({
  worker: {
    compatibility_date: "2026-02-24",
  },
  cloudflare: {
    name: "log-editor",
  },
  routing: {
    headers: {
      "/*": [
        "X-Frame-Options: DENY",
        "X-Content-Type-Options: nosniff",
        "Referrer-Policy: strict-origin-when-cross-origin",
        "X-Robots-Tag: noindex, nofollow",
      ],
    },
  },
  head: {
    title: "Editor",
    titleTemplate: "%s | editor.log.",
    htmlAttrs: { lang: "ja" },
    meta: [
      { charset: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { name: "color-scheme", content: "light dark" },
      { name: "text-scale", content: "scale" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  },
});
