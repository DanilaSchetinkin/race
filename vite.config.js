import { defineConfig } from "vite";
import { lanVitePlugin } from "./src/lanServer.js";

export default defineConfig({
  base: "./",
  build: { rollupOptions: { input: { main: "index.html", studio: "studio.html" } } },
  plugins: [lanVitePlugin()],
  server: {
    host: true,
  },
  preview: {
    host: true,
  },
});
