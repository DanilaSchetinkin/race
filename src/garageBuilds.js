// Paint, trim and suspension appearance only. Chassis setups live in realisticKits.
const make=(name,note,body,rims,spokes,options={})=>({
  name,note,style:{finish:"gloss",tint:25,diameter:18,ride:-20,offset:10,frontTilt:-2,rearTilt:-1,
    body,rims,spokes,...options}
});
const silver="#d1d6e0",bronze="#c28844",ink="#151820",pearl="#f8f6ec";
const catalog={
  aoyama:[
    make("Bayside","Кобальт · 19″","#1247da",silver,"six",{diameter:19,beam:"ice",wrap:"sprint",aero:"street",stripes:"",finish:"metal"}),
    make("Midnight","Фиолетовый · GT","#542484",bronze,"split",{aero:"wide",wrap:"carbon",diameter:19,offset:25,widthDelta:25,neon:"#7133ff",tint:45,fire:"shift"}),
    make("Ice Line","Белый · Circuit",pearl,ink,"twin",{aero:"track",wrap:"circuit",beam:"ice",fire:"shift",frontTilt:-3}),
    make("Gunmetal","Графит · 18″","#586478",silver,"mesh",{finish:"metal",aero:"street",tint:40,ride:-30,beam:"warm"})
  ],
  rx7:[
    make("Han · Sunset","Оранжевый · Wide","#ff6508",silver,"dish",{wrap:"sunset",aero:"wide",diameter:19,ride:-25,offset:25,widthDelta:25,tint:45,beam:"white",fire:"shift"}),
    make("Redline","Кармин · Track","#dc1234",ink,"split",{wrap:"carbon",aero:"track",beam:"ice",fire:"shift"}),
    make("Jade","Нефрит · 18″","#038576",bronze,"five",{finish:"metal",aero:"street",neon:"#11cfc6",beam:"warm"}),
    make("Polar","Жемчуг · Sprint",pearl,"#344674","blades",{wrap:"sprint",aero:"street",beam:"ice",tint:40})
  ],
  kaze:[
    make("Panda","Чёрный низ · 15″",pearl,ink,"seven",{wrap:"panda",diameter:15,aero:"street",beam:"warm",ride:-15}),
    make("Tofu Club","Лимон · 16″","#ffd529",ink,"rally",{diameter:16,wrap:"carbon",aero:"wide",offset:20,widthDelta:20}),
    make("Apex","Красный · 16″","#ce1a29",pearl,"five",{diameter:16,wrap:"circuit",aero:"track",fire:"shift",beam:"white"})
  ],
  s15:[
    make("Sakura","Розовый · GT","#f2538d",pearl,"mesh",{wing:"gt",lip:"track",hood:"carbon",fire:"shift",beam:"ice",tint:35}),
    make("Silk","Серебро · Sport",silver,bronze,"split",{wing:"street",lip:"street",finish:"metal",wrap:"sprint",beam:"warm"}),
    make("Lagoon","Бирюза · Ducktail","#08a8b3",ink,"six",{wing:"duck",lip:"track",wrap:"circuit",neon:"#37ecff",fire:"shift"})
  ]
};
export const buildsFor=id=>Object.hasOwn(catalog,id)?catalog[id]:[];
export const wraps=["","carbon","sprint","circuit","panda","sunset"];

// Continuous in vehicle coordinates across panels and across the right/left seam.
// Material response (wetness, clearcoat and reflections) stays on top of the paint.
export const graphicsGLSL=`
if (wrapId > 0.5) {
  vec3 q=vFinishCoord;
  float side=abs(q.x);
  float aa=clamp(fwidth(q.y)+0.25*fwidth(q.z),0.002,0.038);
  vec3 ink=vec3(0.005,0.006,0.009);
  float hood=smoothstep(.69,.71,q.z)*(1.-smoothstep(.633-.07*(q.z-.75),.646-.07*(q.z-.75),side))*
    smoothstep(.34,.38,q.y)*(1.-smoothstep(1.795,1.817,q.z));
  float sideMask=smoothstep(.55,.71,side);
  float cut=0.;
  if(wrapId<1.5){
    cut=hood;
  } else if(wrapId<2.5) {
    float a=abs(q.y-.41+.085*q.z+.10*max(0.,q.z-.32));
    float line=(1.-smoothstep(.036-aa,.036+aa,a))+
        (1.-smoothstep(.008-aa,.008+aa,abs(a-.062)));
    cut=clamp(line,0.,1.)*sideMask*smoothstep(-1.95,-1.69,q.z);
    ink=vec3(.62,.67,.78);
  } else if(wrapId<3.5) {
    float d=q.z+.94-1.42*(q.y-.34);
    cut=sideMask*(1.-smoothstep(-aa,aa,d));
    float bars=1.-smoothstep(.045-aa,.045+aa,min(abs(d-.10),abs(d-.25)));
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.91,.077,.014),bars*sideMask);
    cut=max(cut,smoothstep(.79,.81,q.y));
  } else if(wrapId<4.5) {
    cut=max(1.-smoothstep(.465-aa,.465+aa,q.y),hood);
  } else {
    float roof=smoothstep(.695,.724,q.y)*smoothstep(-1.43,-1.1,q.z);
    float rear=1.-smoothstep(-1.81,-1.795,q.z-.42*(q.y-.51));
    float arc=.32-.085*q.z+.125*smoothstep(.15,.83,-q.z);
    float flank=(1.-smoothstep(arc-aa,arc+aa,q.y))*sideMask*smoothstep(-1.03,-.88,q.z);
    float scallop=smoothstep(.66,.73,side)*smoothstep(-1.04,-.89,q.z)*
      (1.-smoothstep(.32,.33,q.z+.93*(q.y-.45)))*smoothstep(.27,.29,q.y)*(1.-smoothstep(.57,.58,q.y));
    cut=max(max(rear,roof),max(max(flank,scallop),hood));
  }
  diffuseColor.rgb=mix(diffuseColor.rgb,ink,cut);
}`;
