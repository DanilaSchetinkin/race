import { cpSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { compressModels } from "./tools/packModels.mjs";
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
    async writeBundle({dir}) {
      const models=[];
      cpSync(publicDir, dir, {recursive:true, filter(source) {
        const path = relative(publicDir,source).split(sep).join("/");
        if (path.startsWith("models/fleet/") && path !== "models/fleet/cockpit.glb") return false;
        if (path.startsWith("models/rx7/") && path !== "models/rx7/rx7.glb") return false;
        if (offlineOnly.has(path)) return false;
        if(path.startsWith("models/")&&path.endsWith(".glb"))models.push(join(dir,path));
        return true;
      }});
      await compressModels(models);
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
