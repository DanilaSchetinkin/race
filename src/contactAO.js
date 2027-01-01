import {volumeResolveGLSL} from "./volumetricLight.js";
import * as T from 'three';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

// Contact-scale screen-space occlusion and selective local-road reflections.
// Both inspect the existing beauty depth buffer; no extra scene redraw, ray
// tracing or gameplay/physics state modification. Off-screen reflections remain
// the existing material/lighting system, and the added reflection fades out.
export function attachComposerDepth(composer) {
  for (const target of [composer.renderTarget1, composer.renderTarget2]) {
    const depth = new T.DepthTexture(target.width, target.height, T.UnsignedIntType);
    depth.minFilter = depth.magFilter = T.NearestFilter;
    depth.generateMipmaps = false;
    target.depthTexture = depth;
  }
}
export function createContactAO(camera,volume=null) {
  const pass = new ShaderPass({
    name:'ContactAOAndRoadReflection',
    uniforms:{tDiffuse:{value:null}, tDepth:{value:null}, resolution:{value:new T.Vector2(1,1)},
      inverseProjection:{value:new T.Matrix4()}, projection:{value:new T.Matrix4()}, cameraWorld:{value:new T.Matrix4()},
      focal:{value:1}, intensity:{value:.18}, aoTaps:{value:8}, reflectionSteps:{value:16}, roadCenter:{value:new T.Vector3()},roadTangent:{value:new T.Vector2(0,1)},
      roadNormal:{value:new T.Vector2(1,0)},roadHalf:{value:0},grade:{value:0},reflectionWet:{value:0},
      roadPoints:{value:Array.from({length:9},()=>new T.Vector4())}},
    vertexShader:`varying vec2 vUV;
      void main(){vUV=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`uniform sampler2D tDiffuse;
      #ifdef RESOLVE_VOLUME
        ${volumeResolveGLSL}
      #else
        uniform sampler2D tDepth;uniform mat4 cameraWorld;varying vec2 vUV;
      #endif
      uniform vec2 resolution;uniform mat4 inverseProjection,projection;uniform float focal,intensity;uniform int aoTaps,reflectionSteps;
      uniform vec3 roadCenter;uniform vec2 roadTangent,roadNormal;uniform float roadHalf,grade,reflectionWet;uniform vec4 roadPoints[9];
      vec3 viewPosition(vec2 uv,float z){vec4 p=inverseProjection*vec4(uv*2.-1.,z*2.-1.,1.);return p.xyz/p.w;}
      #ifndef RESOLVE_VOLUME
      vec3 worldPosition(vec3 p){return (cameraWorld*vec4(p,1.)).xyz;}
      // Piecewise interpolated road ribbons follow elevation and the actual
      // bend, not one tangent strip that slides across the hairpin with us.
      // Each anchor includes signed arc distance relative to the player.
      vec3 roadInfo(vec3 wp){
        float closest=1.e8;vec3 answer=vec3(100.,roadCenter.y,100.);
        for(int j=0;j<8;j++){
          vec4 a=roadPoints[j],b=roadPoints[j+1];vec2 axis=b.xz-a.xz;
          float t=clamp(dot(wp.xz-a.xz,axis)/max(.001,dot(axis,axis)),0.,1.);
          vec3 q=mix(a.xyz,b.xyz,t);float d2=dot(wp.xz-q.xz,wp.xz-q.xz);
          float score=d2+pow((wp.y-q.y)*2.5,2.);
          if(score<closest){closest=score;answer=vec3(sqrt(d2),q.y,mix(a.w,b.w,t));}
        }
        return answer;
      }
      float roadMask(vec3 p,vec3 n){
        vec3 wp=worldPosition(p);vec3 wn=normalize(mat3(cameraWorld)*n);
        if(wn.y<.80||distance(wp.xz,roadCenter.xz)>31.)return 0.;
        vec3 road=roadInfo(wp);
        return smoothstep(.80,.96,wn.y)*(1.-smoothstep(.07,.28,abs(wp.y-road.y)))*(1.-smoothstep(roadHalf-.66,roadHalf-.16,road.x))*(1.-smoothstep(12.,23.,abs(road.z)));
      }
      // Return the signed crossing error and screen position for a ray sample.
      // Invalid coordinates never sample a clamped, unrelated border pixel.
      bool rayDepth(vec3 q,out vec2 uv,out float difference,out vec3 surface){
        vec4 clip=projection*vec4(q,1.);if(clip.w<=0.)return false;
        uv=clip.xy/clip.w*.5+.5;
        if(min(min(uv.x,uv.y),min(1.-uv.x,1.-uv.y))<.012)return false;
        float z=texture2D(tDepth,uv).r;if(z>=.99998)return false;
        surface=viewPosition(uv,z);difference=surface.z-q.z;return true;
      }
      vec3 roadReflection(vec3 p,vec3 n,vec3 base,float mask){
        vec3 ray=normalize(reflect(normalize(p),n));
        if(ray.z>-.055)return base;
        vec3 start=p+n*.035;
        float previous=-.15,previousDistance=.0;
        for(int i=1;i<=16;i++){
          if(i>reflectionSteps)break;float k=float(i)*16./float(reflectionSteps),dist=.20*k+.061*k*k;
          vec3 q=start+ray*dist,surface;vec2 uv;float difference;
          if(!rayDepth(q,uv,difference,surface)){previous=-.2;previousDistance=dist;continue;}
          if(difference>.012&&difference<.95&&previous<.08&&dist>.55){
            // Refine the actual depth crossing; avoids large reflection jumps
            // when the car moves by a fraction of the coarse trace segment.
            float lo=previousDistance,hi=dist;
            for(int j=0;j<3;j++){
              float mid=(lo+hi)*.5;vec2 testUV;vec3 testSurface;float testDiff;
              if(rayDepth(start+ray*mid,testUV,testDiff,testSurface)&&testDiff>0.)hi=mid;else lo=mid;
            }
            vec3 refined=start+ray*hi;vec2 hitUV;vec3 hitSurface;float hitDiff;
            if(rayDepth(refined,hitUV,hitDiff,hitSurface)){
              vec3 hit=worldPosition(hitSurface),road=roadInfo(hit);
              if(hit.y>road.y+.15&&abs(hitDiff)<.48){
                // Rough wet asphalt scatters the hit over a small, depth-
                // adaptive footprint before combining with analytic lighting.
                vec2 px=vec2(1.2+hi*.052,.75+hi*.038)/resolution;
                vec3 c=texture2D(tDiffuse,hitUV).rgb*.40;
                c+=(texture2D(tDiffuse,hitUV+vec2(px.x,0.)).rgb+texture2D(tDiffuse,hitUV-vec2(px.x,0.)).rgb+texture2D(tDiffuse,hitUV+vec2(0.,px.y)).rgb+texture2D(tDiffuse,hitUV-vec2(0.,px.y)).rgb)*.15;
                c=min(c,vec3(2.5));
                float border=smoothstep(.018,.14,min(min(hitUV.x,hitUV.y),min(1.-hitUV.x,1.-hitUV.y)));
                float confidence=1.-smoothstep(.11,.48,abs(hitDiff));
                float fresnel=pow(1.-clamp(dot(n,-normalize(p)),0.,1.),3.0);
                float amount=mask*reflectionWet*border*confidence*(1.-smoothstep(8.,20.,hi))*(.04+.26*fresnel);
                return mix(base,base*.76+c*.47,amount);
              }
            }
          }
          previous=difference;previousDistance=dist;
        }
        return base;
      }
      #endif
      vec2 contactSample(vec2 offset,vec3 p,vec3 n,float radius){
        vec2 uv=clamp(vUV+offset,vec2(.001),vec2(.999));
        float depth=texture2D(tDepth,uv).r;
        vec3 v=viewPosition(uv,depth)-p;
        float len=length(v);
        float w=(1.-smoothstep(radius*.18,radius,len))*step(.012,len)*(1.-step(.99998,depth));
        return vec2(max(0.,dot(n,v)/max(.001,len)-.13)*w,w);
      }
      void main(){vec4 color=texture2D(tDiffuse,vUV);float depth=texture2D(tDepth,vUV).r;
        vec3 p=viewPosition(vUV,depth);vec3 dx=dFdx(p),dy=dFdy(p);
        #ifdef RESOLVE_VOLUME
          vec4 haze=resolveVolume(depth>=.999999?300.:min(300.,length(p)));
          color.rgb=color.rgb*(1.-haze.a)+haze.rgb;
        #endif
        if(depth>=.99998){gl_FragColor=color;return;}float distance=-p.z;
        if(distance>65.||distance<.09){gl_FragColor=color;return;}
        // Silhouette derivatives may span a distant object. Reconstruct the
        // closest-depth neighbor instead of borrowing the background normal.
        if(length(dx)+length(dy)>.45){
          vec2 tx=vec2(1./resolution.x,0.),ty=vec2(0.,1./resolution.y);
          vec2 xl=max(vec2(.001),vUV-tx),xr=min(vec2(.999),vUV+tx),yb=max(vec2(.001),vUV-ty),yt=min(vec2(.999),vUV+ty);
          vec3 left=p-viewPosition(xl,texture2D(tDepth,xl).r),right=viewPosition(xr,texture2D(tDepth,xr).r)-p;
          vec3 down=p-viewPosition(yb,texture2D(tDepth,yb).r),up=viewPosition(yt,texture2D(tDepth,yt).r)-p;
          dx=length(left)<length(right)?left:right;dy=length(down)<length(up)?down:up;
        }
        vec3 n=cross(dx,dy);float nn=length(n);if(nn<.0000001||length(dx)+length(dy)>.6){gl_FragColor=color;return;}
        n/=nn;if(dot(n,-p)<0.)n=-n;
        float radius=mix(.19,.62,smoothstep(1.,25.,distance));
        float pixels=clamp(focal*radius*resolution.y*.5/distance,2.,18.);
        // Four cardinal taps on Medium. High adds the four diagonals.
        // Fixed offsets avoid a variable loop and per-pixel sin/cos.
        vec2 stepUV=pixels/resolution;
        vec2 axis=stepUV*(aoTaps==4?.84:.6);
        vec2 sum=contactSample(vec2(axis.x,0.),p,n,radius)+contactSample(vec2(-axis.x,0.),p,n,radius)
                +contactSample(vec2(0.,axis.y),p,n,radius)+contactSample(vec2(0.,-axis.y),p,n,radius);
        if(aoTaps==8){
          vec2 d=stepUV*.70710678;
          sum+=contactSample(d,p,n,radius)+contactSample(-d,p,n,radius)
              +contactSample(vec2(d.x,-d.y),p,n,radius)+contactSample(vec2(-d.x,d.y),p,n,radius);
        }
        float contact=clamp(sum.x/max(float(aoTaps)*.375,sum.y)*intensity*3.0,0.,.26)*(1.-smoothstep(27.,65.,distance));
        vec3 rgb=color.rgb*(1.-contact);
        #ifndef RESOLVE_VOLUME
        if(reflectionWet>.01&&distance<38.){
          float mask=roadMask(p,n);
          if(mask>.025)rgb=roadReflection(p,n,rgb,mask);
        }
        #endif
        gl_FragColor=vec4(rgb,color.a);
      }`
  });
  pass.material.depthTest=false;pass.material.depthWrite=false;
  const render=pass.render.bind(pass);
  const regular=pass.material;
  let combined;
  if(volume){
    // The volume and contact passes must be adjacent in EffectComposer.
    volume.canDeferResolve=()=>pass.enabled&&pass.uniforms.reflectionWet.value<=.01;
    combined=new T.ShaderMaterial({
      name:"VolumeAndContacts",defines:{RESOLVE_VOLUME:1},
      uniforms:{...volume.resolve.uniforms,...pass.uniforms},
      vertexShader:regular.vertexShader,fragmentShader:regular.fragmentShader,
      depthTest:false,depthWrite:false
    });
  }
  const fallbackDepth=new T.DataTexture(new Uint8Array([255,255,255,255]),1,1,T.RGBAFormat);
  fallbackDepth.minFilter=fallbackDepth.magFilter=T.NearestFilter;fallbackDepth.needsUpdate=true;
  pass.render=function(renderer,write,read,dt,mask){
    // Never return without writing the next composer buffer if a render
    // target was rebuilt or a depth attachment is temporarily unavailable.
    this.uniforms.tDepth.value=read.depthTexture||fallbackDepth;
    this.uniforms.inverseProjection.value.copy(camera.projectionMatrixInverse);
    this.uniforms.projection.value.copy(camera.projectionMatrix);
    this.uniforms.cameraWorld.value.copy(camera.matrixWorld);
    this.uniforms.focal.value=camera.projectionMatrix.elements[5];
    const fused=volume?.enabled&&volume.deferredRead===read;
    if(fused)this.material=combined;
    try{render(renderer,write,read,dt,mask);}
    finally{this.material=regular;}
  };
  const dispose=pass.dispose.bind(pass);
  pass.dispose=()=>{
    if(volume)volume.canDeferResolve=null;
    fallbackDepth.dispose();combined?.dispose();dispose();
  };
  pass.setSize=(w,h)=>pass.uniforms.resolution.value.set(w,h);
  pass.setQuality=name=>{pass.v7High=name==="high";const high=name==="high";pass.uniforms.aoTaps.value=high?8:4;pass.uniforms.reflectionSteps.value=high?16:8;pass.uniforms.intensity.value=high?.18:.14;};
  pass.setRoad=(world,state,wet,weatherBlend,planarStrength=0,wanganWet=.50)=>{
    const u=pass.uniforms;
    u.reflectionWet.value=world?.kind==='touge'?(weatherBlend??(wet?1:0)):world?.kind==='wangan'?wanganWet:0;
    u.reflectionWet.value*=1.-(pass.v7High?.90:1)*T.MathUtils.clamp(planarStrength,0,1);
    if(!pass.enabled||u.reflectionWet.value<.005||!state||!world.nearest||!world.samples?.length)return;
    const hit=world.nearest(state.x,state.z,state.y||0);
    const p=hit.sample.point,t=hit.sample.tangent,n=hit.sample.normal;
    u.roadCenter.value.set(p.x,p.y,p.z);u.roadTangent.value.set(t.x,t.z).normalize();u.roadNormal.value.set(n.x,n.z).normalize();u.roadHalf.value=world.roadHalf;
    const a=world.samples[hit.index].point,b=world.samples[(hit.index+1)%world.samples.length].point;
    u.grade.value=(b.y-a.y)/Math.max(.1,Math.hypot(b.x-a.x,b.z-a.z));
    const count=world.samples.length,step=Math.max(1,Math.min(7,Math.round(5.5/Math.max(.6,Math.hypot(b.x-a.x,b.z-a.z)))));
    // Arc-length anchors on both sides; a continuous piecewise path remains
    // valid as nearest index changes instead of moving a straight rectangle.
    const anchors=u.roadPoints.value;
    for(let i=0;i<9;i++){
      const offset=(i-4)*step,index=(hit.index+offset+count*2)%count;
      const point=world.samples[index].point;
      anchors[i].set(point.x,point.y,point.z,0);
    }
    let distance=0;
    for(let i=4;i<9;i++){
      if(i>4)distance+=Math.hypot(anchors[i].x-anchors[i-1].x,anchors[i].z-anchors[i-1].z);
      anchors[i].w=distance;
    }
    distance=0;
    for(let i=3;i>=0;i--){distance-=Math.hypot(anchors[i].x-anchors[i+1].x,anchors[i].z-anchors[i+1].z);anchors[i].w=distance;}
    const offset=Math.hypot(p.x-anchors[4].x,p.z-anchors[4].z);
    for(const anchor of anchors)anchor.w-=offset;
  };
  return pass;
}
