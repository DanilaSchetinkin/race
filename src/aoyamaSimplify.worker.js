import {MeshoptSimplifier} from "three/addons/libs/meshopt_simplifier.module.js";

// Keep panel boundaries and reuse original samples for normals, UVs and paint.
self.onmessage=async({data:{indices,attributes}})=>{
  await MeshoptSimplifier.ready;
  const [index]=MeshoptSimplifier.simplifyWithAttributes(
    indices,attributes.position.array,3,attributes.normal.array,3,[.01,.01,.01],
    null,3*Math.floor(indices.length/9),.001,["LockBorder"]
  );
  const remap=new Int32Array(attributes.position.array.length/3).fill(-1);
  let count=0;
  for(let i=0;i<index.length;i++){
    const source=index[i];
    if(remap[source]<0)remap[source]=count++;
    index[i]=remap[source];
  }
  const transfer=[index.buffer];
  for(const attr of Object.values(attributes)){
    const {array,itemSize}=attr;
    const compact=new array.constructor(count*itemSize);
    for(let i=0;i<remap.length;i++){
      if(remap[i]<0)continue;
      for(let j=0;j<itemSize;j++)compact[remap[i]*itemSize+j]=array[i*itemSize+j];
    }
    attr.array=compact;
    transfer.push(compact.buffer);
  }
  self.postMessage({attributes,index},transfer);
};
