import * as THREE from "three";

export function configureCanvasTexture(texture, repeatX, repeatY, color = true) {
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(repeatX, repeatY);
  texture.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

export function makeCanvas(size = 256) {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  return canvas;
}

function hash(n) {
  const x = Math.sin(n * 127.1) * 43758.5453;
  return x - Math.floor(x);
}

function paintNoise(ctx, size, count, shadeMin, shadeSpan, alpha = 1) {
  for (let i = 0; i < count; i += 1) {
    const shade = shadeMin + Math.floor(hash(i + 3.1) * shadeSpan);
    ctx.fillStyle = `rgba(${shade},${shade + 1},${shade + 3},${alpha})`;
    const x = hash(i + 8.4) * size;
    const y = hash(i + 19.7) * size;
    ctx.fillRect(x, y, 1 + hash(i + 2.2) * 2.2, 1 + hash(i + 5.6) * 2.2);
  }
}

export function makeAsphaltMaps(profile = "parking") {
  const size = 512;
  const canvas = makeCanvas(size);
  const rough = makeCanvas(size);
  const ctx = canvas.getContext("2d");
  const rctx = rough.getContext("2d");
  const bases = {
    parking: "#171b21",
    touge: "#232a33",
    wangan: "#262d37",
  };
  ctx.fillStyle = bases[profile] || bases.parking;
  ctx.fillRect(0, 0, size, size);
  rctx.fillStyle = "#5a5a5a";
  rctx.fillRect(0, 0, size, size);

  paintNoise(ctx, size, profile === "parking" ? 8600 : 7800, 22, 52, 0.9);
  paintNoise(rctx, size, 4200, 62, 96, 1);

  for (let i = 0; i < 7; i += 1) {
    const x = 40 + hash(i + 40) * 430;
    ctx.fillStyle = `rgba(18, 20, 24, ${0.08 + hash(i + 11) * 0.1})`;
    ctx.fillRect(x, 0, 28 + hash(i + 7) * 36, size);
  }

  ctx.fillStyle = "rgba(10, 11, 14, 0.22)";
  ctx.fillRect(78, 0, 42, size);
  ctx.fillRect(392, 0, 42, size);
  rctx.fillStyle = "#3c3c3c";
  rctx.fillRect(78, 0, 42, size);
  rctx.fillRect(392, 0, 42, size);

  for (let i = 0; i < 9; i += 1) {
    const x = hash(i + 90) * size;
    const y = hash(i + 120) * size;
    ctx.fillStyle = "rgba(8, 8, 10, 0.28)";
    ctx.beginPath();
    ctx.ellipse(x, y, 16 + hash(i + 4) * 22, 7 + hash(i + 6) * 10, hash(i) * Math.PI, 0, Math.PI * 2);
    ctx.fill();
    rctx.fillStyle = "rgba(36, 36, 36, 0.45)";
    rctx.beginPath();
    rctx.ellipse(x, y, 16 + hash(i + 4) * 22, 7 + hash(i + 6) * 10, hash(i) * Math.PI, 0, Math.PI * 2);
    rctx.fill();
  }

  ctx.fillStyle = "rgba(48, 42, 34, 0.16)";
  ctx.fillRect(0, 0, 22, size);
  ctx.fillRect(size - 22, 0, 22, size);

  // The pass paints its lines in metres, after the asphalt texture repeats.
  if (profile !== "parking" && profile !== "touge") {
    ctx.strokeStyle = profile === "wangan" ? "rgba(230, 210, 140, 0.48)" : "rgba(214, 196, 132, 0.44)";
    ctx.lineWidth = profile === "wangan" ? 6 : 7;
    ctx.setLineDash([32, 24]);
    ctx.beginPath();
    ctx.moveTo(256, 0);
    ctx.lineTo(256, 512);
    ctx.stroke();
    ctx.strokeStyle = "rgba(226, 226, 220, 0.3)";
    ctx.lineWidth = 5;
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(26, 0);
    ctx.lineTo(26, 512);
    ctx.moveTo(486, 0);
    ctx.lineTo(486, 512);
    ctx.stroke();
  }

  return {
    map: configureCanvasTexture(new THREE.CanvasTexture(canvas), 1, 1),
    roughnessMap: configureCanvasTexture(new THREE.CanvasTexture(rough), 1, 1, false),
  };
}

export function makeConcreteMaps(base = "#7d848c", joint = "#3f454d") {
  const canvas = makeCanvas(512);
  const rough = makeCanvas(512);
  const ctx = canvas.getContext("2d");
  const rctx = rough.getContext("2d");
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 512, 512);
  rctx.fillStyle = "#9a9a9a";
  rctx.fillRect(0, 0, 512, 512);
  paintNoise(ctx, 512, 7200, 92, 54, 0.34);
  paintNoise(rctx, 512, 2600, 110, 70, 0.7);

  ctx.strokeStyle = joint;
  ctx.lineWidth = 8;
  ctx.strokeRect(5, 5, 502, 502);
  ctx.beginPath();
  ctx.moveTo(256, 0);
  ctx.lineTo(256, 512);
  ctx.moveTo(0, 256);
  ctx.lineTo(512, 256);
  ctx.stroke();
  rctx.strokeStyle = "#5a5a5a";
  rctx.lineWidth = 8;
  rctx.strokeRect(5, 5, 502, 502);

  ctx.fillStyle = "rgba(28, 30, 34, 0.16)";
  for (let i = 0; i < 16; i += 1) {
    ctx.beginPath();
    ctx.ellipse(40 + hash(i + 2) * 432, 40 + hash(i + 9) * 432, 10 + hash(i) * 22, 6 + hash(i + 3) * 10, hash(i + 1), 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.fillStyle = "rgba(18, 20, 24, 0.12)";
  ctx.fillRect(0, 430, 512, 82);
  ctx.fillStyle = "rgba(12, 13, 16, 0.18)";
  ctx.fillRect(92, 0, 28, 512);
  ctx.fillRect(392, 0, 28, 512);

  return {
    map: configureCanvasTexture(new THREE.CanvasTexture(canvas), 1, 1),
    roughnessMap: configureCanvasTexture(new THREE.CanvasTexture(rough), 1, 1, false),
  };
}

export function makeWallMaps() {
  const canvas = makeCanvas(512);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#6a727c";
  ctx.fillRect(0, 0, 512, 512);
  for (let y = 0; y < 512; y += 64) {
    ctx.fillStyle = y % 128 === 0 ? "#747c86" : "#646c76";
    ctx.fillRect(0, y, 512, 58);
    ctx.fillStyle = "#3c434c";
    ctx.fillRect(0, y + 58, 512, 6);
  }
  ctx.fillStyle = "#4a5360";
  ctx.fillRect(0, 0, 512, 36);
  ctx.fillStyle = "rgba(24, 26, 30, 0.28)";
  ctx.fillRect(0, 430, 512, 82);
  for (let i = 0; i < 18; i += 1) {
    const x = 12 + hash(i + 21) * 488;
    ctx.fillStyle = `rgba(28, 32, 38, ${0.08 + hash(i) * 0.12})`;
    ctx.fillRect(x, 40, 3 + hash(i + 4) * 5, 280 + hash(i + 8) * 140);
  }
  paintNoise(ctx, 512, 1600, 88, 36, 0.2);
  return configureCanvasTexture(new THREE.CanvasTexture(canvas), 1, 1);
}

export function makeTougeGroundMaps() {
  const canvas = makeCanvas(512);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#243028";
  ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 6400; i += 1) {
    const g = 28 + Math.floor(hash(i + 1) * 26);
    ctx.fillStyle = `rgb(${g - 6},${g + 10},${g - 4})`;
    ctx.fillRect(hash(i + 4) * 512, hash(i + 9) * 512, 2 + hash(i) * 3, 2 + hash(i + 2) * 3);
  }
  ctx.fillStyle = "rgba(48, 42, 32, 0.24)";
  for (let i = 0; i < 18; i += 1) {
    ctx.beginPath();
    ctx.ellipse(hash(i + 5) * 512, hash(i + 13) * 512, 18 + hash(i) * 30, 10 + hash(i + 2) * 16, hash(i + 3), 0, Math.PI * 2);
    ctx.fill();
  }
  return configureCanvasTexture(new THREE.CanvasTexture(canvas), 18, 18);
}

export function makeRockMaps() {
  const canvas = makeCanvas(256);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#4a4e54";
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 1800; i += 1) {
    const shade = 58 + Math.floor(hash(i + 7) * 42);
    ctx.fillStyle = `rgb(${shade},${shade + 1},${shade + 3})`;
    ctx.fillRect(hash(i + 2) * 256, hash(i + 5) * 256, 2, 2);
  }
  ctx.fillStyle = "rgba(18, 20, 22, 0.22)";
  for (let i = 0; i < 10; i += 1) {
    ctx.fillRect(hash(i + 30) * 256, hash(i + 40) * 256, 18, 40);
  }
  return configureCanvasTexture(new THREE.CanvasTexture(canvas), 3, 2);
}

export function makeBodyPaint(color) {
  return new THREE.MeshPhysicalMaterial({
    color,
    metalness: 0.55,
    roughness: 0.22,
    clearcoat: 0.86,
    clearcoatRoughness: 0.12,
  });
}

export function makeGlassPaint() {
  return new THREE.MeshPhysicalMaterial({
    color: 0x19263a,
    metalness: 0.08,
    roughness: 0.08,
    transparent: true,
    opacity: 0.93,
    depthWrite: false,
    clearcoat: 0.7,
    clearcoatRoughness: 0.1,
  });
}

export function makeTailPaint() {
  return new THREE.MeshStandardMaterial({
    color: 0xff2a3a,
    emissive: 0xff1a28,
    emissiveIntensity: 0.55,
    roughness: 0.28,
    metalness: 0.12,
  });
}

export function makeHeadPaint() {
  return new THREE.MeshStandardMaterial({
    color: 0xfff4d2,
    emissive: 0xfff1c9,
    emissiveIntensity: 0.85,
    roughness: 0.22,
    metalness: 0.08,
  });
}
