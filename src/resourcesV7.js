// Resources shared by immutable GLB templates, procedural atlases and wheel
// masters must never be destroyed when a single visible instance retires.
const shared=new WeakSet();
export function protectResource(value){if(value&&typeof value==='object')shared.add(value);return value;}
function addMaterial(set,material){if(!material)return;set.add(material);for(const v of Object.values(material))if(v?.isTexture)set.add(v);}
export function collectResources(roots){
 const set=new Set();
 for(const root of roots||[])root?.traverse?.(o=>{
  if(o.geometry)set.add(o.geometry);
  for(const m of Array.isArray(o.material)?o.material:[o.material])addMaterial(set,m);
 });
 return set;
}
export function protectTree(root){for(const r of collectResources([root]))protectResource(r);return root;}
export function disposeTrees(roots,retained=[]){
 const keep=collectResources(retained),discard=collectResources(roots);
 for(const root of roots)root?.traverse?.(o=>{
  if(o.isInstancedMesh||o.isSkinnedMesh)o.dispose?.();
  if(o.isLight&&o.shadow)o.shadow.dispose?.();
 });
 for(const r of discard)if(!keep.has(r)&&!shared.has(r))r.dispose?.();
}
export function boundedPromiseCache(limit,retire=()=>{}){
 const map=new Map();
 return {
  get(key,factory){
   if(map.has(key))return map.get(key);
   const p=Promise.resolve().then(factory).catch(error=>{if(map.get(key)===p)map.delete(key);throw error;});
   map.set(key,p);
   // Active roster is exactly four: cache the completed local models once.
   // Defensive eviction is only for unexpected legacy requests.
   if(map.size>limit){const old=map.keys().next().value;const value=map.get(old);map.delete(old);value.then(retire,()=>{});}
   return p;
  },
  values:()=>[...map.values()],
  get size(){return map.size;}
 };
}
