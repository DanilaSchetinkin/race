import {ShaderChunk} from "three";

// Three marks punctual lights outside their radius or cone as invisible,
// but the standard shader still evaluates their full specular lobe.
// Keep the original shadow and attenuation logic and skip only zero terms.
const lighting=ShaderChunk.lights_fragment_begin.replaceAll(
  "RE_Direct( directLight,", "if ( directLight.visible ) RE_Direct( directLight,"
);

export function skipUnlitPixels(shader){
  shader.fragmentShader=shader.fragmentShader.replace("#include <lights_fragment_begin>",lighting);
}
