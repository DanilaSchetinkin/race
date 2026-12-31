import { cpSync } from "node:fs";
import { relative, sep } from "node:path";
import { defineConfig } from "vite";
import { lanVitePlugin } from "./src/lanServer.js";

// Keep source models and retired exports available for local tooling only.
// The game and studio use embedded GLBs. Preserve all runtime variants,
// legacy JDM cars, credits and decoder licenses.
const offlineOnly = new Set([
  "models/aoyama/aoyama.obj", "models/tevy", "models/s15/s15-game.glb",
  "pass/kloppenheim_02_2k.hdr"
]);
function runtimeFiles() {
  let publicDir;
  return {
    name: "race-runtime-files",
    apply: "build",
    configResolved(config) { publicDir = config.publicDir; },
    writeBundle({dir}) {
      cpSync(publicDir, dir, {recursive:true, filter(source) {
        const path = relative(publicDir,source).split(sep).join("/");
        if (path.startsWith("models/fleet/")) return path === "models/fleet/cockpit.glb";
        if (path.startsWith("models/rx7/")) return path === "models/rx7/rx7.glb";
        return !offlineOnly.has(path);
      }});
    }
  };
}

export default defineConfig({
  base: "./",
  build: { copyPublicDir: false, rollupOptions: { input: { main: "index.html", studio: "studio.html" } } },
  plugins: [lanVitePlugin(), runtimeFiles()],
  server: {
    host: true,
  },
  preview: {
    host: true,
  },
});
