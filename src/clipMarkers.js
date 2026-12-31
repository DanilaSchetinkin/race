import * as THREE from "three";

// Event positions, detection and scoring are unchanged. Only the marker
// geometry is replaced: weighted rubber foot, moulded cone and hi-vis bands.
const height=.68;
const radiusAt = y => THREE.MathUtils.lerp(.218,.039,(y-.065)/(height-.065));

export function makeConeMarker() {
  const root=new THREE.Group();
  const baseMaterial=new THREE.MeshStandardMaterial({color:0x24272b,roughness:.89});
  const coneMaterial=new THREE.MeshStandardMaterial({color:0xff7c1d,roughness:.54,emissive:0xff5d0c,emissiveIntensity:.28});
  const bandMaterial=new THREE.MeshStandardMaterial({color:0xe8e5d7,roughness:.36,metalness:.12,emissive:0xffedd2,emissiveIntensity:.15});
  const base=new THREE.Mesh(new THREE.BoxGeometry(.52,.063,.52),baseMaterial);
  base.position.y=.0315;base.receiveShadow=true;base.castShadow=true;root.add(base);
  const piece=(lo,hi,material,extra=0)=>{
    const mesh=new THREE.Mesh(new THREE.CylinderGeometry(radiusAt(hi)+extra,radiusAt(lo)+extra,hi-lo,24,1,true),material);
    mesh.position.y=(lo+hi)*.5;mesh.castShadow=true;mesh.receiveShadow=true;root.add(mesh);return mesh;
  };
  piece(.065,.68,coneMaterial);
  piece(.255,.355,bandMaterial,.0017);
  piece(.452,.536,bandMaterial,.0017);
  const lip=new THREE.Mesh(new THREE.TorusGeometry(radiusAt(height)-.006,.006,6,24),coneMaterial);
  lip.rotation.x=-Math.PI*.5;lip.position.y=height;root.add(lip);
  const shadowInside=new THREE.Mesh(new THREE.CircleGeometry(radiusAt(height)-.008,24),baseMaterial);
  shadowInside.rotation.x=-Math.PI*.5;shadowInside.position.y=height-.013;root.add(shadowInside);
  root.userData.taken=false;
  root.userData.setTaken=(taken)=>{
    root.userData.taken=taken;
    coneMaterial.color.setHex(taken?0x595663:0xff7c1d);
    coneMaterial.emissiveIntensity=taken?0:.28;
    bandMaterial.color.setHex(taken?0x73737a:0xe8e5d7);
    bandMaterial.emissiveIntensity=taken?0:.15;
  };
  return root;
}

export function addCones(scene,markers) {
  if (markers.length > 2) {
    // All markers share six parts. Keep separate active/dim batches for
    // correct emissive surfaces without changing the gameplay markers.
    const taken = new Uint8Array(markers.length);
    const matrix = new THREE.Matrix4();
    const batches = [0,1].map(state => {
      const cone = makeConeMarker();
      cone.userData.setTaken(Boolean(state));
      return cone.children.map(part => {
        part.updateMatrix();
        part.geometry.applyMatrix4(part.matrix);
        const mesh = new THREE.InstancedMesh(part.geometry,part.material,markers.length);
        mesh.name = state ? "Collected clip markers" : "Clip markers";
        mesh.castShadow = part.castShadow;
        mesh.receiveShadow = part.receiveShadow;
        scene.add(mesh);
        return mesh;
      });
    });
    function refresh() {
      const counts = [0,0];
      markers.forEach(({x,y,z},i) => {
        matrix.makeTranslation(x,y||0,z);
        const group = taken[i], slot = counts[group]++;
        for (const mesh of batches[group]) mesh.setMatrixAt(slot,matrix);
      });
      batches.forEach((parts,i) => {
        for (const mesh of parts) {
          mesh.count = counts[i];
          mesh.visible = mesh.count > 0;
          mesh.instanceMatrix.needsUpdate = true;
          mesh.boundingSphere = null;
        }
      });
    }
    markers.forEach((marker,i) => {
      marker.setTaken = value => {
        const next = value ? 1 : 0;
        if (taken[i] === next) return;
        taken[i] = next;
        refresh();
      };
    });
    refresh();
    return;
  }
  for (const marker of markers) {
    const cone=makeConeMarker();
    cone.position.set(marker.x,marker.y||0,marker.z);
    scene.add(cone);
    marker.setTaken=cone.userData.setTaken;
    marker.setTaken(false);
  }
}
