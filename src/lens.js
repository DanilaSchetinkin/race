import { Vector4 } from "three";

// Restrained photographic response and small windscreen beads in cockpit rain.
// Never moves the projection/camera or influences driving.
// Evaluate directly in OutputPass, before tonemapping. No intermediate
// fullscreen texture write/read, including while wipers or blur are active.
export function attachLens(output) {
  const uniforms={
    lensEnabled:{value:false},speed:{value:0},wetGlass:{value:0},time:{value:0},
    wiperPhase:{value:0},mirrorRect:{value:new Vector4()},
    sideMirrorRectA:{value:new Vector4()},sideMirrorRectB:{value:new Vector4()}
  };
  Object.assign(output.uniforms,uniforms);
  const lens=`
      uniform bool lensEnabled;
      uniform float speed,wetGlass,time,wiperPhase;
      uniform vec4 mirrorRect,sideMirrorRectA,sideMirrorRectB;
      float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
      // Per-cell thin film lens: a rounded bead, lower drop bulge,
      // and the small trailing film. Separate stationary and moving layers.
      vec3 bead(vec2 uv,vec2 scale,float phase,float flow){
        vec2 p=uv*scale;float lane=hash(vec2(floor(p.x),phase));
        p.y+=time*flow*(.12+lane*.31)+lane*5.;vec2 id=floor(p);vec2 f=fract(p)-.5;
        float k=hash(id+phase);f.x-=(hash(id+19.)-.5)*.51;
        vec2 size=vec2(.085+.08*k,.13+.24*k);
        vec2 q=f/size;
        float r=length(q*vec2(1.,.88+.12*smoothstep(-.4,.4,q.y)));
        float shape=(1.-smoothstep(.72,1.05,r))*step(.63,k);
        // Refraction direction approximates the gradient of a dome.
        return vec3(q*shape*sqrt(max(0.,1.-r*r)),shape);
      }
      float fan(vec2 uv,vec2 pivot,float reach,float sweep){
        vec2 d=(uv-pivot)*vec2(1.0,1.35);float r=length(d);float a=atan(d.y,d.x);
        float arc=smoothstep(.06,.18,a)*(1.-smoothstep(.15+1.12*sweep,.23+1.12*sweep,a));
        return arc*smoothstep(.04,.11,r)*(1.-smoothstep(reach-.06,reach,r));
      }
      float inMirror(vec2 uv,vec4 rect){return step(rect.x,uv.x)*step(rect.y,uv.y)*step(uv.x,rect.z)*step(uv.y,rect.w)*step(.001,rect.z-rect.x);}
      vec4 lensColor(vec2 coord){
        if(!lensEnabled)return texture2D(tDiffuse,coord);
        vec2 delta=coord-vec2(.5,.53);float edge=smoothstep(.22,.72,length(delta));vec2 uv=coord;
        float droplets=0.;float glint=0.;vec2 refractOffset=vec2(0.);
        if(wetGlass>.01){vec3 a=bead(uv,vec2(37.,27.),17.,.35);vec3 b=bead(uv,vec2(88.,62.),43.,0.);vec3 fine=bead(uv,vec2(148.,99.),63.,.08);
          // The two visible blades sweep each cycle; this is a subtle optical
          // windshield-only approximate cleared region, not a camera/input change.
          float movement=.5-.5*cos(6.2831853*wiperPhase);
          float swept=wiperPhase<.5?movement:1.;
          float cleared=max(fan(uv,vec2(.16,.42),.50,swept),fan(uv,vec2(.52,.42),.50,swept));
          float fresh=1.-.72*smoothstep(.67,1.,wiperPhase);
          float glassArea=smoothstep(.40,.55,uv.y)*smoothstep(.015,.12,uv.x)*(1.-smoothstep(.88,.985,uv.x));
          float mirrorMask=max(inMirror(uv,mirrorRect),max(inMirror(uv,sideMirrorRectA),inMirror(uv,sideMirrorRectB)));
          float amount=wetGlass*glassArea*(1.-.88*cleared*fresh)*(1.-mirrorMask);
          droplets=(a.z*.62+b.z*.37+fine.z*.18)*amount;
          glint=(max(0.,a.y)*a.z+max(0.,b.y)*b.z*.6)*amount;
          refractOffset=(a.xy+b.xy*.44+fine.xy*.17)*.0046*amount;uv+=refractOffset;}
        vec3 c=texture2D(tDiffuse,clamp(uv,0.,1.)).rgb;
        if(speed>.0&&edge>.0){
          // Short shutter exposure increases toward the outer field. The
          // centre remains sharp; weighted taps avoid four distinct ghosted
          // rail lines and a washed-out car at high speed.
          float motion=smoothstep(.28,.70,length(delta))*speed;
          vec2 offset=delta*.0038*motion;
          vec3 blur=c*.38;
          blur+=texture2D(tDiffuse,clamp(uv-offset*.68,0.,1.)).rgb*.26;
          blur+=texture2D(tDiffuse,clamp(uv-offset*1.65,0.,1.)).rgb*.19;
          blur+=texture2D(tDiffuse,clamp(uv-offset*2.85,0.,1.)).rgb*.12;
          blur+=texture2D(tDiffuse,clamp(uv-offset*4.00,0.,1.)).rgb*.05;
          c=mix(c,blur,.62*motion);
        }
        float luminance=dot(c,vec3(.2126,.7152,.0722));
        c*=mix(vec3(.985,1.005,1.035),vec3(1.015,1.,.985),smoothstep(.04,.65,luminance));
        c*=1.-edge*(.069+.021*speed);
        c=mix(c,vec3(luminance),smoothstep(.65,2.8,luminance)*.055);
        c=mix(c,c*1.19+vec3(.005,.007,.010),droplets*.38);
        c+=vec3(.031,.035,.040)*glint;
        // Very restrained luminance-dependent sensor grain. No post-sharpen
        // halo and no color grain. Strong light in a mirror stays unwarped.
        float frame=time*9.;vec2 pixel=floor(gl_FragCoord.xy);
        float phase=smoothstep(0.,1.,fract(frame));
        float grain=(mix(hash(pixel+floor(frame)),hash(pixel+floor(frame)+1.),phase)-.5)*.0019;
        c+=grain*(1.-smoothstep(.10,.60,luminance));
        return vec4(c,1.);
      }`;
  const sample="gl_FragColor = texture2D( tDiffuse, vUv );";
  const source=output.material.fragmentShader;
  if(!source.includes(sample))throw new Error("OutputPass texture sampling changed");
  output.material.fragmentShader=source.replace("void main() {",lens+"\nvoid main() {")
    .replace(sample,"gl_FragColor = lensColor(vUv);");
  return uniforms;
}
