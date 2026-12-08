import { defineConfig, lazyPlugins } from "vite-plus";
import { voidPlugin } from "void";
import { voidVue } from "@void/vue/plugin";
import tailwindcss from "@tailwindcss/vite";
import path from "path";

const taskCacheInput = [
  "**/*",
  "../src/styles/**",
  "../src/types/**",
  "../src/lib/calculateMinutesToRead.ts",
  "!node_modules/**",
  "!.void",
  "!.void/**",
  "!.void-wrangler.jsonc",
  "!.wrangler",
  "!.wrangler/**",
  "!.cloudflare",
  "!.cloudflare/**",
  "!dist",
  "!dist/**",
];

export default defineConfig({
  plugins: lazyPlugins(() => [voidPlugin(), voidVue(), tailwindcss()]),
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
      "@log": path.resolve(__dirname, "../src"),
    },
  },
  server: {
    fs: {
      allow: [path.resolve(__dirname, "..")],
    },
  },
  fmt: {
    htmlWhitespaceSensitivity: "ignore",
  },
  run: {
    tasks: {
      "ci-check": {
        command: "vp check --deny-warnings",
        cache: { input: taskCacheInput, output: [] },
      },
      "ci-typecheck": {
        command: "vue-tsc --noEmit",
        cache: { input: taskCacheInput, output: [] },
      },
      "ci-test": {
        command: "vp test run",
        cache: { input: taskCacheInput, output: [] },
      },
      "ci-build": {
        command: "vp build",
        cache: {
          env: ["VOID_CLOUDFLARE_DEPLOY_BUILD"],
          input: taskCacheInput,
          output: ["dist/**", ".cloudflare/output/**"],
        },
      },
    },
  },
});
