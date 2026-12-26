import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as T from "three";
import { fitWheels, lacquer } from "../src/finishes.js";
import { createWheelRig } from "../src/wheelRig.js";

function inspectModel(name) {
  const data = readFileSync(new URL("../public/models/s15/s15-" + name + ".glb", import.meta.url));
  assert.equal(data.toString("ascii", 0, 4), "glTF");
  assert.equal(data.readUInt32LE(8), data.length);
  assert.equal(data.toString("ascii", 16, 20), "JSON");
  return JSON.parse(data.toString("utf8", 20, 20 + data.readUInt32LE(12)));
}

for (const version of ["moon", "night"]) {
  test("S15 " + version + " retains the four wheel pivots, instruments and lamps", () => {
    const { nodes, materials, meshes } = inspectModel(version);
    const find = name => nodes.find(n => n.name === name);
    for (const name of ["Driver_Steering", "Driver_Tach", "Driver_Speed"]) assert.ok(find(name), name);
    for (const name of ["Tail Light Red", "LED White"]) {
      assert.ok(materials.some(m => m.name.replace(/\.\d+$/, "") === name), name);
    }
    for (const corner of ["fl", "fr", "rl", "rr"]) {
      const pivot = find("wheel_" + corner);
      assert.ok(pivot?.children.length, corner);
      if (version === "moon") {
        const parts = pivot.children.flatMap(i => meshes[nodes[i].mesh].primitives.map(p => materials[p.material].name));
        for (const name of ["Caliper", "Rotor", "Tyre"]) assert.ok(parts.includes(name), name);
      }
    }
  });
}

test("fleet wheels roll independently and the calipers only follow steering", () => {
  for (const id of ["kaze", "guren", "soryu", "rx7", "kurogane", "aoyama"]) {
    const rigs = [-1, 1].map(side => {
      const rig = createWheelRig(true);
      rig.position.set(side * .8, .34, 1.2);
      return rig;
    });
    fitWheels(rigs, id);
    const [left, right] = rigs;
    const caliper = left.children.find(n => n.isMesh);
    const before = caliper.getWorldPosition(new T.Vector3());
    left.userData.spin.rotation.x = 2;
    assert.ok(before.equals(caliper.getWorldPosition(new T.Vector3())));
    assert.equal(right.userData.spin.rotation.x, 0);
    for (const rig of rigs) {
      rig.updateMatrixWorld(true);
      // Measure vertices, since a rotating bounding box dips below the tyre.
      const span = new T.Box3().setFromObject(rig.userData.spin, true);
      assert.ok(Math.abs(span.min.y) < .002, id);
      assert.ok(Math.abs(span.max.y - .68) < .002, id);
    }
  }
});

test("clearcoat keeps source textures without modifying shared paint", () => {
  const source = new T.MeshStandardMaterial({ color: 0xdb6644, map: new T.Texture() });
  const result = lacquer(source);
  assert.equal(result.map, source.map);
  assert.equal(result.clearcoat, 1);
  assert.ok(result.color.equals(source.color));
  assert.equal(source.roughness, 1);
});
