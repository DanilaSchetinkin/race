import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";

export function createLens() {
  const pass=new ShaderPass({
    uniforms:{tDiffuse:{value:null},speed:{value:0}},
    vertexShader:`
      varying vec2 coord;
      void main(){
        coord=uv;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      uniform sampler2D tDiffuse;
      uniform float speed;
      varying vec2 coord;
      void main(){
        vec2 delta=coord-vec2(.5,.53);
        float edge=smoothstep(.22,.72,length(delta));
        vec3 c=texture2D(tDiffuse,coord).rgb;
        if(speed>.0 && edge>.0){
          vec2 offset=delta*.007*speed*edge;
          for(int i=1;i<=4;i++) c+=texture2D(tDiffuse,coord-offset*float(i)).rgb;
          c*=.2;
        }
        c*=mix(vec3(.94,.99,1.08),vec3(1.05,1.,.96),smoothstep(.05,.6,c.g));
        gl_FragColor=vec4(c*(1.-edge*.23),1.);
      }`
  });
  return pass;
}
