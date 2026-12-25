import { defineConfig } from "vite";
import { lanVitePlugin } from "./src/lanServer.js";

export default defineConfig({
  base: "./",
  plugins: [lanVitePlugin()],
  server: {
    host: true,
  },
  preview: {
    host: true,
  },
});
