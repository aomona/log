import { defineConfig, lazyPlugins } from "vite-plus";
import { voidPlugin } from "void";
import { voidVue } from "@void/vue/plugin";
import tailwindcss from "@tailwindcss/vite";
import path from "path";

export default defineConfig({
  plugins: lazyPlugins(() => [voidPlugin(), voidVue(), tailwindcss()]),
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
});
