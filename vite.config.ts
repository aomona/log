import { defineConfig } from "vite-plus";

const ignoreGenerated = [
  "!**/node_modules/**",
  "!.git",
  "!.git/**",
  "!**/.void",
  "!**/.void/**",
  "!**/.void-wrangler.jsonc",
  "!**/.wrangler",
  "!**/.wrangler/**",
  "!**/.cloudflare",
  "!**/.cloudflare/**",
  "!.agents",
  "!.agents/**",
  "!**/dist",
  "!**/dist/**",
];

const workspaceCacheInput = ["**/*", ...ignoreGenerated];

const webCacheInput = [
  "package.json",
  "bun.lock",
  "packages/shared/**/*",
  "apps/web/**/*",
  ...ignoreGenerated,
];

const editorCacheInput = [
  "package.json",
  "bun.lock",
  "packages/shared/**/*",
  "apps/editor/**/*",
  ...ignoreGenerated,
];

export default defineConfig({
  fmt: {
    htmlWhitespaceSensitivity: "ignore",
  },
  run: {
    tasks: {
      "ci-check": {
        command: "vp check --deny-warnings",
        cache: { input: workspaceCacheInput, output: [] },
      },
      "ci-web-typecheck": {
        command: "bun run --cwd apps/web typecheck",
        cache: { input: webCacheInput, output: [] },
      },
      "ci-web-test": {
        command: "bun run --cwd apps/web test && bun run --cwd apps/web test:markdown",
        cache: { input: webCacheInput, output: [] },
      },
      "ci-web-build": {
        command: "bun run --cwd apps/web build",
        cache: {
          env: ["VOID_CLOUDFLARE_DEPLOY_BUILD"],
          input: webCacheInput,
          output: ["apps/web/dist/**", "apps/web/.cloudflare/output/**"],
        },
      },
      "ci-editor-typecheck": {
        command: "bun run --cwd apps/editor typecheck",
        cache: { input: editorCacheInput, output: [] },
      },
      "ci-editor-test": {
        command: "bun run --cwd apps/editor test",
        cache: { input: editorCacheInput, output: [] },
      },
      "ci-editor-build": {
        command: "bun run --cwd apps/editor build",
        cache: {
          env: ["VOID_CLOUDFLARE_DEPLOY_BUILD"],
          input: editorCacheInput,
          output: ["apps/editor/dist/**", "apps/editor/.cloudflare/output/**"],
        },
      },
    },
  },
  staged: {
    "*": "vp check --fix",
  },
});
