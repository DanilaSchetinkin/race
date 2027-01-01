import {readFileSync,writeFileSync} from "node:fs";
import {MeshoptEncoder} from "meshoptimizer/encoder";
import {MeshoptDecoder} from "three/addons/libs/meshopt_decoder.module.js";

const extension="EXT_meshopt_compression";
const padded=n=>Math.ceil(n/4)*4;
const components={SCALAR:1,VEC2:2,VEC3:3,VEC4:4};
const bytes={5120:1,5121:1,5122:2,5123:2,5125:4,5126:4};

// Compress complete views, without merging nodes, quantizing floats or
// reordering triangles. Car customization relies on names and vertex order.
export async function packModel(source){
  if(source.readUInt32LE(0)!==0x46546c67||source.readUInt32LE(4)!==2)throw Error("Expected GLB 2");
  const end=20+source.readUInt32LE(12);
  const doc=JSON.parse(source.toString("utf8",20,end));
  if(doc.buffers?.length!==1||doc.buffers[0].uri||!doc.bufferViews||
     doc.extensionsUsed?.some(name=>name.includes("meshopt_compression")))return source;
  const bin=source.subarray(end+8);
  if(source.readUInt32LE(end+4)!==0x004e4942||source.readUInt32LE(end)!==bin.length)return source;
  await Promise.all([MeshoptEncoder.ready,MeshoptDecoder.ready]);
  const accessors=new Map();
  const animationOutputs=new Set((doc.animations??[]).flatMap(anim=>
    anim.samplers.map(s=>doc.accessors[s.output].bufferView)));
  for(const a of doc.accessors||[]){
    if(a.bufferView==null)continue;
    const list=accessors.get(a.bufferView)??[];
    list.push(a);
    accessors.set(a.bufferView,list);
  }
  const chunks=[];
  let length=0,decodedLength=0;
  for(const [i,view] of doc.bufferViews.entries()){
    const start=view.byteOffset??0;
    const original=bin.subarray(start,start+view.byteLength);
    if(original.length!==view.byteLength)throw Error("GLB view exceeds binary chunk");
    const attrs=accessors.get(i);
    let data=original;
    view.byteOffset=length;
    if(attrs&&view.byteLength>256&&!view.extensions){
      const a=attrs[0];
      const indices=view.target===34963;
      const mode=indices?"INDICES":"ATTRIBUTES";
      const stride=view.byteStride??components[a.type]*bytes[a.componentType];
      // Some legacy exports mark tightly packed animation samples as
      // interleaved vertices. glTF forbids byteStride on animation data.
      if(animationOutputs.has(i)&&attrs.length===1&&view.byteStride===components[a.type]*bytes[a.componentType]
         &&a.count*stride===original.length)delete view.byteStride;
      const count=original.length/stride;
      const supported=indices?(stride===2||stride===4):(stride%4===0&&stride<=256);
      if(supported&&Number.isInteger(count)){
        const encoded=MeshoptEncoder.encodeGltfBuffer(original,count,stride,mode,0);
        if(encoded.length+160<original.length){
          // Verify with the exact decoder used by GLTFLoader in the game.
          const check=Buffer.alloc(original.length);
          MeshoptDecoder.decodeGltfBuffer(check,count,stride,encoded,mode);
          if(!original.equals(check))throw Error("Lossy meshopt round trip at view "+i);
          data=encoded;
          view.extensions={[extension]:{buffer:0,byteOffset:length,byteLength:data.length,byteStride:stride,count,mode}};
          view.buffer=1;
          view.byteOffset=decodedLength;
          decodedLength+=padded(original.length);
        }
      }
    }
    chunks.push(data,Buffer.alloc(padded(data.length)-data.length));
    length+=padded(data.length);
  }
  if(!decodedLength)return source;
  doc.buffers[0].byteLength=length;
  doc.buffers.push({byteLength:decodedLength,extensions:{[extension]:{fallback:true}}});
  (doc.extensionsUsed??=[]).push(extension);
  (doc.extensionsRequired??=[]).push(extension);
  const json=Buffer.from(JSON.stringify(doc));
  const binHeader=20+padded(json.length);
  const out=Buffer.alloc(binHeader+8+length,0x20);
  if(out.length>=source.length)return source;
  source.copy(out,0,0,20);
  out.writeUInt32LE(out.length,8);
  out.writeUInt32LE(padded(json.length),12);
  json.copy(out,20);
  out.writeUInt32LE(length,binHeader);
  out.writeUInt32LE(0x004e4942,binHeader+4);
  Buffer.concat(chunks).copy(out,binHeader+8);
  return out;
}

export async function compressModels(files){
  for(const file of files){
    const original=readFileSync(file);
    const packed=await packModel(original);
    if(packed!==original)writeFileSync(file,packed);
  }
}
