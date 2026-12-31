// Contiguous segments on the closed route share a bounding box. Keep the
// original XZ projection and vertical penalty (including stacked roads).
export function segmentIndex(samples, heightWeight = 3.1) {
  const segments = samples.map(({point:a}, i) => {
    const b = samples[(i + 1) % samples.length].point;
    const dx = b.x - a.x, dz = b.z - a.z;
    return {a, dx, dy:b.y - a.y, dz, lengthSq:dx*dx + dz*dz || 1};
  });
  function build(start, end) {
    const node = {start, end, x0:Infinity, y0:Infinity, z0:Infinity,
      x1:-Infinity, y1:-Infinity, z1:-Infinity};
    // Include the end point of the last segment, even across the seam.
    for (let i = start; i <= end; i++) {
      const p = samples[i % samples.length].point;
      node.x0 = Math.min(node.x0, p.x);
      node.y0 = Math.min(node.y0, p.y);
      node.z0 = Math.min(node.z0, p.z);
      node.x1 = Math.max(node.x1, p.x);
      node.y1 = Math.max(node.y1, p.y);
      node.z1 = Math.max(node.z1, p.z);
    }
    if (end - start > 10) {
      const mid = (start + end) >> 1;
      node.left = build(start, mid);
      node.right = build(mid, end);
    }
    return node;
  }
  const root = build(0, segments.length);
  function bound(node, x, z, y) {
    const dx = Math.max(0, node.x0-x, x-node.x1);
    const dz = Math.max(0, node.z0-z, z-node.z1);
    const dy = Math.max(0, node.y0-y, y-node.y1) * heightWeight;
    return dx*dx + dz*dz + dy*dy;
  }
  function search(node, x, z, y, hit) {
    if (node.left) {
      let first = node.left, second = node.right;
      let a = bound(first,x,z,y), b = bound(second,x,z,y);
      if (b < a) {
        first = node.right;
        second = node.left;
        const tmp = a; a = b; b = tmp;
      }
      // Visit ties as well. A shared endpoint must select the first
      // segment in route order, independent of tree traversal order.
      if (a <= hit.cost + 1e-8) search(first,x,z,y,hit);
      if (b <= hit.cost + 1e-8) search(second,x,z,y,hit);
      return;
    }
    for (let i = node.start; i < node.end; i++) {
      const {a,dx,dy,dz,lengthSq} = segments[i];
      const u = Math.max(0,Math.min(1,((x-a.x)*dx + (z-a.z)*dz)/lengthSq));
      const px = a.x + dx*u, pz = a.z + dz*u, py = a.y + dy*u;
      const cost = (px-x)**2 + (pz-z)**2 + ((py-y)*heightWeight)**2;
      if (cost < hit.cost || (cost === hit.cost && i < hit.index)) {
        hit.cost = cost;
        hit.index = i;
        hit.x = px; hit.y = py; hit.z = pz;
      }
    }
  }
  return (x,z,y=0) => {
    const hit = {cost:Infinity,index:0,x:0,y:0,z:0};
    search(root,x,z,y,hit);
    return hit;
  };
}

export function makeNearest(samples) {
  const locate = segmentIndex(samples);
  return function nearest(x,z,y=0) {
    const hit = locate(x,z,y);
    const {normal,tangent} = samples[hit.index];
    const dx = x-hit.x, dz = z-hit.z;
    return {
      sample:{point:{x:hit.x,y:hit.y,z:hit.z},normal,tangent},
      index:hit.index,
      lateral:dx*normal.x + dz*normal.z,
      dist:Math.hypot(dx,dz)
    };
  };
}
