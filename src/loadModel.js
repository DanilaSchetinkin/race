import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { KTX2Loader } from "three/addons/loaders/KTX2Loader.js";

let textures;
export function initTextures(renderer) {
  textures = new KTX2Loader().setTranscoderPath(import.meta.env.BASE_URL+"basis/").detectSupport(renderer);
}

// Embedded GLBs can be retried without retaining a truncated browser cache entry.
export async function loadModel(url) {
  const path = new URL(url, document.baseURI);
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await fetch(path, {cache: attempt ? "reload" : "default", signal: AbortSignal.timeout(18000)});
      if (!response.ok) throw new Error("HTTP " + response.status);
      const data = await response.arrayBuffer();
      const header = new DataView(data);
      if (data.byteLength < 12 || header.getUint32(0,true) !== 0x46546c67 ||
          header.getUint32(8,true) !== data.byteLength) throw new Error("повреждённый GLB");
      return await new GLTFLoader().setKTX2Loader(textures).setMeshoptDecoder(MeshoptDecoder).parseAsync(data, new URL(".",path).href);
    } catch (error) {
      if (attempt) throw new Error(path.pathname.split("/").pop() + " · " + error.message, {cause:error});
      await new Promise(resolve=>setTimeout(resolve,200));
    }
  }
}
