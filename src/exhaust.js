import * as T from "three";

// Local exhaust outlets in metres, followed by maximum flame length.
const outlets = {
  aoyama: [[.32], .27, -2.20, .21],
  rx7: [[-.53], .29, -2.13, .52],
  kaze: [[.44], .31, -2.03, .18],
  guren: [[-.54,.54], .26, -2.15, .41],
  soryu: [[-.38], .23, -1.95, .17],
  kurogane: [[-.4,.4], .27, -2.16, .29],
  s15: [[-.5,.5], .19, -2.44, .45],
};

export function createOverrun() {
  let armed = false, cooldown = 0, lastGear;
  return (s, dt, shiftFire=false) => {
    cooldown -= dt;
    const rev = s.rpm / s.spec.drive.redline;
    const upshift=lastGear>0 && s.gear>lastGear;
    lastGear=s.gear;
    if (shiftFire && upshift && armed && cooldown<=0 && !s.reverse) {
      armed=false;
      cooldown=.38;
      return true;
    }
    if (s.throttle > .72 && rev > .65) armed = true;
    if (!armed || s.throttle >= .28) return false;
    armed = false;
    if (cooldown > 0 || rev <= .58 || s.reverse || s.blip || s.shiftTime) return false;
    cooldown = .38;
    return true;
  };
}

export function createExhaust(mesh, id) {
  const [offsets, y, z, length] = mesh.exhaustOutlets ?? outlets[id];
  const root = new T.Group();
  root.position.set(0,y,z);
  const cone = new T.ConeGeometry(1,1,18,12,true).rotateX(-Math.PI/2).translate(0,0,-.5);
  const uv=cone.attributes.uv;
  const colors=[];
  for(let i=0;i<uv.count;i++){
    const t=uv.getY(i);
    colors.push(1,1,1,(1-t*t)*(.85+.15*Math.sin(uv.getX(i)*Math.PI*10)));
  }
  cone.setAttribute("color",new T.Float32BufferAttribute(colors,4));
  const layers = [[0xff5718,.057,1],[0xffd989,.038,.7],[0xc5efff,.027,.41]];
  for(const [color,radius,size] of layers){
    const material = new T.MeshBasicMaterial({color,vertexColors:true,transparent:true,depthWrite:false,
      blending:T.AdditiveBlending,toneMapped:false});
    for(const x of offsets){
      const flame = new T.Mesh(cone,material);
      flame.position.x=x;
      flame.scale.set(radius,radius,length*size);
      root.add(flame);
    }
  }
  root.visible=false;
  (mesh.chassis || mesh.group).add(root);
  let life=0;
  const update=(pop,dt)=>{
    life=pop ? 1 : Math.max(0,life-dt/.115);
    root.visible=life>0;
    if(!root.visible)return;
    root.scale.set(1,Math.sqrt(life),life*(.9+.1*Math.cos(life*23)));
    for(const flame of root.children) flame.material.opacity=.85*life;
  };
  update.warmupObjects=()=>root.children;
  return update;
}
