import * as THREE from '../vendor/three.module.min.js';
import { TAU, clamp, lerp, smoothstep, createRng, hexToRgb, makeCanvas, makeSoftCircleTexture } from './utils.js';

export const WORLD_SIZE = 300;
export const ARENA_RADIUS = 71.5;
export const MAP_EXTENT = 70;
export const STEP_HEIGHT = 0.34;

const MAIN_ROAD_POINTS = [
  [8, 152], [6.5, 130], [5.2, 111], [6.2, 93], [7.2, 73], [5.5, 57], [4.2, 45],
  [5.4, 33], [7.4, 23], [8.2, 12], [6.8, 1], [5.4, -10], [4.6, -19], [4.2, -23],
];
const WEST_TRACK_POINTS = [[5.2, 35], [0.5, 32.5], [-6.5, 29], [-13.5, 23], [-18.4, 16.8], [-20.4, 9.2]];
const EAST_TRACK_POINTS = [[7.4, 24], [12.4, 21.8], [17.5, 20.6], [23, 20.8]];
const YARD_TRACK_POINTS = [[7.4, 23], [12, 28], [13.5, 36], [10.5, 45]];
const ALL_TRACKS = [WEST_TRACK_POINTS, EAST_TRACK_POINTS, YARD_TRACK_POINTS];

/**
 * Eight opposing squad members patrol the landmarks around the drop zone.
 * Their starting point is the final entry; the first waypoint sets their
 * initial facing direction. Shared with the actor system and vegetation pass.
 */
export const BOT_CONFIGS = [
  { name: '赤狐-01', palette: 0, accuracy: 0.36, detect: 31, damage: 7.2, burst: [2, 3], x: 21.8, z: -7.5, waypoints: [[19.4, -5.4], [17.1, -1.2], [20.2, 2.4], [23.2, -3.2], [21.8, -7.5]] },
  { name: '灰狼-02', palette: 1, accuracy: 0.34, detect: 27, damage: 7.6, burst: [2, 3], x: -32.4, z: 9.1, waypoints: [[-34.8, 8.7], [-35.0, 12.9], [-32.0, 13.25], [-29.0, 9.0], [-32.4, 9.1]] },
  { name: '黑隼-03', palette: 2, accuracy: 0.35, detect: 32, damage: 6.8, burst: [2, 3], x: 19.2, z: 19.0, waypoints: [[22.2, 22.6], [26.0, 22.6], [33.8, 22.8], [37.2, 17.0], [36.5, 12.5], [36.6, 4.5], [33.6, 1.2], [23.4, 1.1], [19.2, 8.8], [19.2, 19.0]] },
  { name: '山猫-04', palette: 3, accuracy: 0.37, detect: 34, damage: 7.4, burst: [2, 3], x: -8.6, z: -24.3, waypoints: [[-11.0, -19.0], [-14.5, -15.5], [-17.0, -8.0], [-12.0, -10.0], [-7.0, -13.5], [-5.0, -21.0], [-8.6, -24.3]] },
  { name: '夜鸦-05', palette: 4, accuracy: 0.32, detect: 34, damage: 7.0, burst: [2, 2], x: -16.8, z: 27.8, waypoints: [[-20.8, 26.8], [-16.4, 22.6], [-10.2, 21.6], [-7.2, 26.4], [-11.0, 30.5], [-15.2, 32.3], [-16.8, 27.8]] },
  { name: '白熊-06', palette: 5, accuracy: 0.35, detect: 32, damage: 7.2, burst: [2, 3], x: 26.3, z: 32.0, waypoints: [[27.2, 35.4], [23.2, 36.6], [18.0, 35.4], [17.5, 30.4], [23.4, 29.0], [26.3, 32.0]] },
  { name: '毒蝎-07', palette: 6, accuracy: 0.33, detect: 34, damage: 6.9, burst: [2, 3], x: -16.2, z: -10.2, waypoints: [[-13.0, -14.5], [-10.5, -19.2], [-13.5, -23.0], [-17.0, -18.0], [-15.0, -12.3], [-16.2, -10.2]] },
  { name: '野牛-08', palette: 7, accuracy: 0.34, detect: 34, damage: 7.0, burst: [2, 3], x: 13.5, z: -15.8, waypoints: [[16.8, -21.0], [13.5, -25.5], [9.8, -21.0], [10.5, -17.0], [9.5, -12.0], [12.0, -10.5], [13.5, -15.8]] },
];

/**
 * Rolling terrain outside the combat bowl. Everything inside r=78 is flat,
 * keeping movement predictable while the horizon still feels like an island.
 */
export function terrainHeight(x, z) {
  const r = Math.hypot(x, z);
  if (r <= 78) return 0;
  const t = smoothstep(78, 150, r);
  const ridge = (Math.sin(x * 0.064 + 0.6) + Math.cos(z * 0.071 - 0.2)) * 0.55 + Math.sin((x + z) * 0.043) * 0.35;
  return Math.pow(t, 1.34) * (18 + ridge * 10);
}

function makeSurfaceTexture(baseHex, options = {}) {
  const { size = 256, noise = 18, streak = 0.15, rust = 0, planks = false, seed = 1 } = options;
  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  const [br, bg, bb] = hexToRgb(baseHex);
  const rng = createRng(seed * 7919 + 13);
  const data = img.data;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const i = (y * size + x) * 4;
      let brightness = 1 + (rng() - 0.5) * (noise / 110);
      brightness += Math.sin(x * 0.055 + Math.sin(y * 0.021) * 2.1) * 0.025;
      brightness -= Math.pow(Math.max(0, Math.sin(x * 0.071 + y * 0.006)), 16) * streak;
      brightness -= Math.pow(Math.max(0, Math.sin(y * 0.081 + x * 0.015)), 20) * streak * 0.6;
      if (planks) {
        const seam = y % 32;
        brightness *= seam < 2 ? 0.58 : 0.96 + Math.sin(y * 0.35 + Math.sin(x * 0.025) * 1.5) * 0.045;
        if (seam === 16 && (x + Math.floor(y / 32) * 47) % 96 < 2) brightness *= 0.72;
        brightness += Math.sin(x * 0.19 + y * 0.16) * 0.022;
      }
      let r = br * brightness;
      let g = bg * brightness;
      let b = bb * brightness;
      if (rust > 0) {
        const patch = Math.sin(x * 0.035 + 0.7) * Math.cos(y * 0.047 - 0.4) + Math.sin(y * 0.083 + x * 0.021) * 0.6;
        const chance = rng();
        const rustMix = clamp((patch - 0.2) * 0.6 + (chance - 0.5) * 0.35, 0, 1) * rust;
        r = lerp(r, 119 * (0.72 + chance * 0.25), rustMix);
        g = lerp(g, 67 * (0.72 + chance * 0.25), rustMix);
        b = lerp(b, 38 * (0.72 + chance * 0.25), rustMix);
      }
      data[i] = clamp(r, 0, 255);
      data[i + 1] = clamp(g, 0, 255);
      data[i + 2] = clamp(b, 0, 255);
      data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 4;
  return texture;
}

function makeCorrugatedTexture(baseHex, options = {}) {
  const { size = 256, ribs = 14, rust = 0.2, seed = 2 } = options;
  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  const [br, bg, bb] = hexToRgb(baseHex);
  const rng = createRng(seed * 1471 + 7);
  const data = img.data;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const i = (y * size + x) * 4;
      const wave = Math.sin((x / size) * TAU * ribs);
      const waveShade = wave > 0 ? 0.78 + wave * 0.22 : 0.74 + wave * 0.1;
      const fine = 1 + (Math.sin(x * 1.9 + Math.floor(y / 2) * 0.2) * 0.025);
      const grain = 1 + (rng() - 0.5) * 0.1;
      let brightness = waveShade * fine * grain;
      let r = br * brightness;
      let g = bg * brightness;
      let b = bb * brightness;
      const streak = Math.pow(Math.max(0, Math.sin(x * 0.047 + Math.sin(y * 0.02) * 2.2)), 14) * (0.5 + rng() * 0.5);
      const patch = Math.sin(x * 0.03 + y * 0.041 + 0.5) * Math.cos(y * 0.066 - x * 0.019);
      const rustMix = clamp(patch * 0.45 * rust + streak * rust * 1.6 + (rng() - 0.5) * rust * 0.2, 0, 1);
      r = lerp(r, 117 * (0.66 + rng() * 0.25), rustMix);
      g = lerp(g, 67 * (0.66 + rng() * 0.22), rustMix);
      b = lerp(b, 39 * (0.66 + rng() * 0.2), rustMix);
      data[i] = clamp(r, 0, 255);
      data[i + 1] = clamp(g, 0, 255);
      data[i + 2] = clamp(b, 0, 255);
      data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 4;
  return texture;
}

function drawSmoothPath(ctx, points, toPx) {
  ctx.beginPath();
  ctx.moveTo(toPx(points[0][0]), toPx(points[0][1]));
  for (let i = 1; i < points.length - 1; i += 1) {
    const mx = (points[i][0] + points[i + 1][0]) / 2;
    const mz = (points[i][1] + points[i + 1][1]) / 2;
    ctx.quadraticCurveTo(toPx(points[i][0]), toPx(points[i][1]), toPx(mx), toPx(mz));
  }
  const last = points[points.length - 1];
  ctx.lineTo(toPx(last[0]), toPx(last[1]));
}

function strokePath(ctx, points, widthMeters, color, toPx, dash = null) {
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = color;
  ctx.lineWidth = widthMeters * (toPx(1) - toPx(0));
  if (dash) ctx.setLineDash(dash.map((v) => v * (toPx(1) - toPx(0))));
  drawSmoothPath(ctx, points, toPx);
  ctx.stroke();
  ctx.restore();
}

/**
 * Builds the top-down ground albedo used both by the 3D terrain and by the
 * tactical map. Drawing roads into the texture keeps the world to one map.
 */
function makeTerrainTexture(renderer) {
  const size = 2048;
  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  const data = img.data;
  const rng = createRng(93711);
  const scale = size / WORLD_SIZE;
  const toPx = (world) => (world + WORLD_SIZE / 2) * scale;
  for (let py = 0; py < size; py += 1) {
    const wz = py / scale - WORLD_SIZE / 2;
    for (let px = 0; px < size; px += 1) {
      const wx = px / scale - WORLD_SIZE / 2;
      const idx = (py * size + px) * 4;
      const r = Math.hypot(wx, wz);
      const n1 = Math.sin(wx * 0.13 + Math.sin(wz * 0.067) * 1.7) * Math.cos(wz * 0.11 + Math.sin(wx * 0.05) * 1.2);
      const n2 = Math.sin((wx + wz) * 0.23 + 1.7) * Math.sin((wx - wz) * 0.17);
      const patch = clamp(0.5 + n1 * 0.33 + n2 * 0.16 + (r > 78 ? 0.1 : 0), 0, 1);
      const dry = smoothstep(0.48, 0.82, patch);
      const dark = smoothstep(0.48, 0.08, patch);
      let r0 = lerp(75, 114, dry);
      let g0 = lerp(94, 109, dry);
      let b0 = lerp(55, 70, dry);
      r0 = lerp(r0, 55, dark * 0.5);
      g0 = lerp(g0, 75, dark * 0.48);
      b0 = lerp(b0, 48, dark * 0.42);
      if (r > 82) {
        const forest = smoothstep(82, 128, r);
        r0 = lerp(r0, 61, forest * 0.4);
        g0 = lerp(g0, 76, forest * 0.4);
        b0 = lerp(b0, 50, forest * 0.4);
      }
      const grain = (rng() - 0.5) * 24 + Math.sin(wx * 3.1 + wz * 1.7) * 3.2;
      data[idx] = clamp(r0 + grain, 0, 255);
      data[idx + 1] = clamp(g0 + grain * 0.93, 0, 255);
      data[idx + 2] = clamp(b0 + grain * 0.72, 0, 255);
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  // Concrete aprons and parking surfaces
  ctx.save();
  ctx.fillStyle = 'rgba(140,137,122,0.68)';
  ctx.fillRect(toPx(-39.5), toPx(-0.5), toPx(20) - toPx(0), toPx(17.5) - toPx(0));
  ctx.fillStyle = 'rgba(128,125,111,0.72)';
  ctx.fillRect(toPx(18), toPx(3.2), toPx(17) - toPx(0), toPx(23.2) - toPx(0));
  ctx.fillStyle = 'rgba(145,136,117,0.8)';
  ctx.fillRect(toPx(-11.5), toPx(-27.8), toPx(23) - toPx(0), toPx(5.6) - toPx(0));
  ctx.fillStyle = 'rgba(104,103,92,0.66)';
  ctx.beginPath();
  ctx.moveTo(toPx(16), toPx(-25));
  ctx.lineTo(toPx(24), toPx(-28));
  ctx.lineTo(toPx(36), toPx(-22));
  ctx.lineTo(toPx(36), toPx(-6));
  ctx.lineTo(toPx(25), toPx(-4));
  ctx.lineTo(toPx(16), toPx(-9));
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(130,113,87,0.62)';
  ctx.beginPath();
  ctx.ellipse(toPx(-24), toPx(34), 15 * scale, 11 * scale, -0.3, 0, TAU);
  ctx.fill();
  ctx.restore();

  // A worn dirt gathering area around the airdrop
  ctx.save();
  const dirt = ctx.createRadialGradient(toPx(1), toPx(6), 2, toPx(1), toPx(6), 10.5 * scale);
  dirt.addColorStop(0, 'rgba(125,105,78,0.9)');
  dirt.addColorStop(0.62, 'rgba(124,107,80,0.78)');
  dirt.addColorStop(1, 'rgba(119,105,79,0)');
  ctx.fillStyle = dirt;
  ctx.beginPath();
  ctx.arc(toPx(1), toPx(6), 10.8 * scale, 0, TAU);
  ctx.fill();
  ctx.restore();

  const mainRoad = MAIN_ROAD_POINTS;

  // Soft shoulders for the dirt tracks
  for (const track of ALL_TRACKS) {
    strokePath(ctx, track, 5.4, 'rgba(125,108,82,0.28)', toPx);
    strokePath(ctx, track, 4.2, 'rgba(137,117,86,0.66)', toPx);
    strokePath(ctx, track, 1.6, 'rgba(161,139,104,0.22)', toPx);
  }

  // Main asphalt road with shoulders, tyre wear and dashed centre line
  strokePath(ctx, mainRoad, 8.4, 'rgba(128,120,101,0.62)', toPx);
  strokePath(ctx, mainRoad, 6.7, 'rgba(72,76,72,0.96)', toPx);
  strokePath(ctx, mainRoad, 5.8, 'rgba(93,94,86,0.65)', toPx);
  strokePath(ctx, mainRoad.map(([x, z], i) => [x - 0.75 + Math.sin(i * 1.3) * 0.25, z]), 0.32, 'rgba(128,124,109,0.28)', toPx);
  strokePath(ctx, mainRoad.map(([x, z], i) => [x + 0.85 + Math.cos(i * 1.1) * 0.22, z]), 0.28, 'rgba(43,46,45,0.35)', toPx);
  strokePath(ctx, mainRoad, 0.12, 'rgba(223,206,157,0.5)', toPx, [2.1, 3.1]);
  strokePath(ctx, mainRoad.map(([x, z]) => [x - 2.62, z]), 0.08, 'rgba(224,216,190,0.22)', toPx);
  strokePath(ctx, mainRoad.map(([x, z]) => [x + 2.62, z]), 0.08, 'rgba(224,216,190,0.22)', toPx);

  // Concrete paths from the road to the apartment entrance and warehouse apron
  strokePath(ctx, [[6.6, -11], [2.8, -14.5], [0, -19], [0, -24], [0, -26.6]], 3.0, 'rgba(150,145,128,0.74)', toPx);
  strokePath(ctx, [[6.6, -11], [2.8, -14.5], [0, -19], [0, -24], [0, -26.6]], 0.07, 'rgba(97,96,86,0.35)', toPx, [1.4, 1.4]);
  strokePath(ctx, [[-19.8, 9], [-15, 11], [-10, 15], [-6, 22]], 2.3, 'rgba(144,132,110,0.58)', toPx);

  // Random scuffs, pebbles and patches
  for (let i = 0; i < 1800; i += 1) {
    const x = toPx((rng() * 2 - 1) * 130);
    const y = toPx((rng() * 2 - 1) * 130);
    const radius = 0.4 + rng() * 2.2;
    ctx.fillStyle = rng() > 0.5 ? `rgba(34,39,32,${0.04 + rng() * 0.08})` : `rgba(198,176,123,${0.03 + rng() * 0.07})`;
    ctx.beginPath();
    ctx.ellipse(x, y, radius * (1 + rng() * 2), radius, rng() * Math.PI, 0, TAU);
    ctx.fill();
  }
  // Crack-like marks across the asphalt
  ctx.save();
  ctx.strokeStyle = 'rgba(28,31,29,0.28)';
  ctx.lineWidth = 1.2;
  const crack = (x, z, len, angle) => {
    ctx.beginPath();
    ctx.moveTo(toPx(x), toPx(z));
    for (let i = 1; i < 6; i += 1) ctx.lineTo(toPx(x + Math.cos(angle + Math.sin(i * 2.2) * 0.3) * len * (i / 5)), toPx(z + Math.sin(angle + Math.sin(i * 2.2) * 0.3) * len * (i / 5)));
    ctx.stroke();
  };
  crack(5.1, 45.5, 4.2, 0.8);
  crack(7, 26, 3.2, 2.4);
  crack(6.7, 7, 3.8, 0.3);
  crack(5.3, -5, 3.2, 1.4);
  ctx.restore();

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  return { texture, canvas };
}

function makeSignTexture(title, subtitle, options = {}) {
  const { background = '#17201b', accent = '#ff6b2c', text = '#f1ecdc', width = 1024, height = 256, fontSize = 92 } = options;
  const canvas = makeCanvas(width, height);
  const ctx = canvas.getContext('2d');
  const gradient = ctx.createLinearGradient(0, 0, width, height);
  gradient.addColorStop(0, background);
  gradient.addColorStop(1, '#273127');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, 14, height);
  ctx.fillRect(width - 130, 0, 130, 12);
  ctx.strokeStyle = 'rgba(255,255,255,0.12)';
  ctx.lineWidth = 3;
  ctx.strokeRect(26, 16, width - 48, height - 34);
  ctx.fillStyle = 'rgba(0,0,0,0.15)';
  for (let i = 0; i < 25; i += 1) ctx.fillRect(Math.random() * width, Math.random() * height, 1 + Math.random() * 30, 1);
  ctx.fillStyle = text;
  ctx.textBaseline = 'middle';
  ctx.font = `700 ${fontSize}px "Microsoft YaHei UI", "Microsoft YaHei", "Bahnschrift", sans-serif`;
  ctx.fillText(title, 52, subtitle ? height * 0.43 : height * 0.52);
  if (subtitle) {
    ctx.fillStyle = accent;
    ctx.font = `600 ${Math.round(fontSize * 0.27)}px "Bahnschrift", "Consolas", sans-serif`;
    ctx.letterSpacing = '5px';
    ctx.fillText(subtitle, 56, height * 0.8);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

function makeCloudTexture(seed = 1, tint = [255, 233, 214]) {
  const canvas = makeCanvas(512, 256);
  const ctx = canvas.getContext('2d');
  const rng = createRng(seed * 811 + 37);
  ctx.clearRect(0, 0, 512, 256);
  for (let i = 0; i < 20; i += 1) {
    const cx = 92 + rng() * 328;
    const cy = 132 + (rng() - 0.5) * 46 - Math.sin(((cx - 92) / 328) * Math.PI) * 24;
    const radius = 34 + rng() * 62;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(1 + rng() * 0.8, 0.46 + rng() * 0.32);
    const gradient = ctx.createRadialGradient(0, 0, 0, 0, 0, radius);
    gradient.addColorStop(0, `rgba(${tint[0]},${tint[1]},${tint[2]},${0.24 + rng() * 0.17})`);
    gradient.addColorStop(0.48, `rgba(${tint[0]},${tint[1]},${tint[2]},${0.14 + rng() * 0.1})`);
    gradient.addColorStop(1, `rgba(${tint[0]},${tint[1]},${tint[2]},0)`);
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  return texture;
}

const _tempColor = new THREE.Color();

export class World {
  constructor(scene, renderer) {
    this.scene = scene;
    this.renderer = renderer;
    this.root = new THREE.Group();
    this.root.name = 'world';
    this.scene.add(this.root);
    this.colliders = [];
    this.loot = [];
    this.smokeClock = 0;
    this.zoneMesh = null;
    this.zoneRing = null;
    this.unitBox = new THREE.BoxGeometry(1, 1, 1);
    this.time = 0;
    this.sunDir = new THREE.Vector3(-0.54, 0.34, -0.62).normalize();
    this.createMaterials();
    this.buildSky();
    this.buildTerrain();
    this.buildLights();
    this.buildMountains();
    this.buildApartment();
    this.buildWarehouse();
    this.buildGasStation();
    this.buildContainers();
    this.buildRuins();
    this.buildSkylines();
    this.buildSupplyDrop();
    this.buildLooseProps();
    this.buildLoot();
    this.buildVegetation();
    this.buildZone();
    this.buildMinimap();
  }

  createMaterials() {
    const std = (options) => new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0.02, ...options });
    const corrugated = (hex, opts) => makeCorrugatedTexture(hex, opts);
    this.materials = {
      concrete: std({ map: makeSurfaceTexture(0x8d8c7a, { seed: 1, noise: 24, streak: 0.22 }) }),
      concreteLight: std({ map: makeSurfaceTexture(0xb3aa91, { seed: 2, noise: 20, streak: 0.16 }) }),
      concreteDark: std({ map: makeSurfaceTexture(0x676c65, { seed: 3, noise: 24, streak: 0.24 }) }),
      plaster: std({ map: makeSurfaceTexture(0xbaa47e, { seed: 4, noise: 24, streak: 0.28, rust: 0.08 }) }),
      plasterLight: std({ map: makeSurfaceTexture(0xd0c4a0, { seed: 5, noise: 18, streak: 0.18 }) }),
      brick: std({ map: makeSurfaceTexture(0x875c48, { seed: 6, noise: 26, streak: 0.24, rust: 0.22 }) }),
      trim: std({ color: 0x4b5048, roughness: 0.88 }),
      windowFrame: std({ color: 0x6d6e62, roughness: 0.82 }),
      glass: std({ color: 0x22343d, metalness: 0.48, roughness: 0.22, emissive: 0x132b3b, emissiveIntensity: 0.7 }),
      glassLit: std({ color: 0xe0a357, metalness: 0.15, roughness: 0.4, emissive: 0xffa545, emissiveIntensity: 1.2 }),
      darkMetal: std({ color: 0x262d2d, metalness: 0.55, roughness: 0.42 }),
      rust: std({ map: makeSurfaceTexture(0x6e5142, { seed: 8, noise: 30, streak: 0.38, rust: 0.42 }), metalness: 0.16, roughness: 0.86 }),
      roofRust: std({ map: makeCorrugatedTexture(0x776455, { seed: 9, ribs: 20, rust: 0.5 }), metalness: 0.2, roughness: 0.8 }),
      tealMetal: std({ map: makeCorrugatedTexture(0x58756e, { seed: 10, ribs: 18, rust: 0.28 }), metalness: 0.22, roughness: 0.78 }),
      warehouseWall: std({ map: makeCorrugatedTexture(0x6f7d72, { seed: 11, ribs: 22, rust: 0.32 }), metalness: 0.12, roughness: 0.85 }),
      containerRed: std({ map: corrugated(0x994634, { seed: 12, ribs: 13, rust: 0.25 }), metalness: 0.16, roughness: 0.74 }),
      containerTeal: std({ map: corrugated(0x3d6f75, { seed: 13, ribs: 13, rust: 0.2 }), metalness: 0.18, roughness: 0.72 }),
      containerOchre: std({ map: corrugated(0xb18a3d, { seed: 14, ribs: 13, rust: 0.24 }), metalness: 0.12, roughness: 0.78 }),
      containerBlue: std({ map: corrugated(0x476376, { seed: 15, ribs: 13, rust: 0.25 }), metalness: 0.16, roughness: 0.74 }),
      wood: std({ map: makeSurfaceTexture(0x8d7047, { seed: 16, noise: 22, streak: 0.1, planks: true }), roughness: 0.9 }),
      woodDark: std({ map: makeSurfaceTexture(0x5e4932, { seed: 17, noise: 22, streak: 0.14, planks: true }), roughness: 0.9 }),
      foliage: std({ color: 0x3d513d, roughness: 0.96, flatShading: true }),
      bark: std({ color: 0x54463a, roughness: 0.98 }),
      rock: std({ color: 0x777a70, roughness: 0.97, flatShading: true }),
      tin: std({ color: 0x343d3a, metalness: 0.42, roughness: 0.52 }),
      white: std({ color: 0xd4cfbf, roughness: 0.86 }),
      orange: std({ color: 0xe26a2f, roughness: 0.78 }),
      lamp: new THREE.MeshStandardMaterial({ color: 0xffdf9d, emissive: 0xffb75e, emissiveIntensity: 2.4, roughness: 0.4 }),
      black: new THREE.MeshStandardMaterial({ color: 0x111616, roughness: 0.82 }),
      water: std({ color: 0x416b79, metalness: 0.3, roughness: 0.25 }),
      rubber: std({ color: 0x181a19, roughness: 0.96 }),
      brass: std({ color: 0xbf9752, metalness: 0.55, roughness: 0.4 }),
      red: std({ color: 0xb84a33, roughness: 0.78 }),
      blue: std({ color: 0x47758e, roughness: 0.78 }),
    };
  }

  buildSky() {
    const skyMaterial = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        topColor: { value: new THREE.Color(0x2b5d8c) },
        horizonColor: { value: new THREE.Color(0xf2b783) },
        lowColor: { value: new THREE.Color(0x8e7b6b) },
        sunColor: { value: new THREE.Color(0xffd2a0) },
        sunDirection: { value: this.sunDir.clone() },
      },
      vertexShader: `
        varying vec3 vWorldDirection;
        void main() {
          vec4 worldPosition = modelMatrix * vec4(position, 1.0);
          vWorldDirection = normalize(worldPosition.xyz);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 topColor;
        uniform vec3 horizonColor;
        uniform vec3 lowColor;
        uniform vec3 sunColor;
        uniform vec3 sunDirection;
        varying vec3 vWorldDirection;
        void main() {
          vec3 dir = normalize(vWorldDirection);
          float h = clamp(dir.y, 0.0, 1.0);
          vec3 col = mix(horizonColor, topColor, pow(h, 0.43));
          col = mix(col, lowColor, smoothstep(0.0, -0.22, dir.y));
          float sd = max(dot(dir, normalize(sunDirection)), 0.0);
          float horizonGlow = pow(1.0 - h, 5.0) * max(dot(normalize(vec3(dir.x, 0.0, dir.z)), normalize(vec3(sunDirection.x, 0.0, sunDirection.z))), 0.0);
          col = mix(col, vec3(1.0, 0.55, 0.3), horizonGlow * 0.22);
          col += sunColor * (pow(sd, 650.0) * 3.4 + pow(sd, 72.0) * 0.22 + pow(sd, 10.0) * 0.07);
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(430, 36, 20), skyMaterial);
    this.sky.frustumCulled = false;
    this.root.add(this.sky);

    // Soft watercolour cloud banks around the sunset side
    const cloudTextures = [makeCloudTexture(1, [255, 233, 214]), makeCloudTexture(2, [255, 213, 192]), makeCloudTexture(3, [255, 225, 207])];
    this.clouds = new THREE.Group();
    const cloudSpecs = [
      [-122, 66, -212, 142, 52, 0], [-12, 82, -260, 156, 56, 1], [98, 61, -230, 134, 48, 2], [-185, 79, -115, 125, 44, 1],
      [166, 88, -170, 148, 53, 0], [-78, 99, -300, 178, 62, 2], [84, 108, -310, 162, 55, 1], [198, 76, 78, 130, 46, 0], [-214, 82, 86, 146, 50, 2],
    ];
    for (const [x, y, z, width, height, variant] of cloudSpecs) {
      const material = new THREE.SpriteMaterial({
        map: cloudTextures[variant],
        color: 0xffffff,
        transparent: true,
        opacity: 0.86,
        depthWrite: false,
        fog: false,
        toneMapped: false,
      });
      const cloud = new THREE.Sprite(material);
      cloud.position.set(x, y, z);
      cloud.scale.set(width, height, 1);
      this.clouds.add(cloud);
    }
    this.root.add(this.clouds);
  }

  buildTerrain() {
    const { texture, canvas } = makeTerrainTexture(this.renderer);
    this.terrainCanvas = canvas;
    const geometry = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, 112, 112);
    geometry.rotateX(-Math.PI / 2);
    const positions = geometry.attributes.position;
    for (let i = 0; i < positions.count; i += 1) {
      const x = positions.getX(i);
      const z = positions.getZ(i);
      positions.setY(i, terrainHeight(x, z));
    }
    positions.needsUpdate = true;
    geometry.computeVertexNormals();
    const material = new THREE.MeshStandardMaterial({ map: texture, roughness: 1, metalness: 0 });
    this.ground = new THREE.Mesh(geometry, material);
    this.ground.receiveShadow = true;
    this.root.add(this.ground);
    this.scene.fog = new THREE.Fog(0xcfae91, 66, 245);
  }

  buildLights() {
    const hemi = new THREE.HemisphereLight(0xb7d4ff, 0x665d43, 1.65);
    this.root.add(hemi);
    this.hemiLight = hemi;
    const sun = new THREE.DirectionalLight(0xffc991, 3.0);
    sun.position.copy(this.sunDir).multiplyScalar(105);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.near = 10;
    sun.shadow.camera.far = 220;
    sun.shadow.camera.left = -76;
    sun.shadow.camera.right = 76;
    sun.shadow.camera.top = 76;
    sun.shadow.camera.bottom = -76;
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.045;
    sun.target.position.set(0, 0, 0);
    this.root.add(sun);
    this.root.add(sun.target);
    this.sunLight = sun;
    const fill = new THREE.DirectionalLight(0x9bc4ee, 0.52);
    fill.position.set(45, 28, 35);
    this.root.add(fill);
    this.fillLight = fill;
  }

  buildMountains() {
    const rng = createRng(4419);
    const matA = new THREE.MeshStandardMaterial({ color: 0x596961, roughness: 1, flatShading: true });
    const matB = new THREE.MeshStandardMaterial({ color: 0x6b716b, roughness: 1, flatShading: true });
    const count = 14;
    for (let i = 0; i < count; i += 1) {
      const angle = (i / count) * TAU + (rng() - 0.5) * 0.3;
      const distance = 165 + rng() * 38;
      const radius = 36 + rng() * 22;
      const height = 46 + rng() * 42;
      const geometry = new THREE.ConeGeometry(radius, height, 7, 3);
      const pos = geometry.attributes.position;
      for (let v = 0; v < pos.count; v += 1) {
        const y = pos.getY(v);
        if (y < height / 2 - 0.5) {
          const wobble = 0.82 + rng() * 0.33;
          pos.setX(v, pos.getX(v) * wobble);
          pos.setZ(v, pos.getZ(v) * wobble);
          pos.setY(v, y + (rng() - 0.5) * height * 0.055);
        }
      }
      geometry.computeVertexNormals();
      const mountain = new THREE.Mesh(geometry, i % 3 === 0 ? matB : matA);
      mountain.position.set(Math.cos(angle) * distance, height / 2 - 8 + terrainHeight(Math.cos(angle) * 138, Math.sin(angle) * 138) * 0.35, Math.sin(angle) * distance);
      mountain.rotation.y = rng() * TAU;
      this.root.add(mountain);
    }
  }

  addCollider(x, z, hx, hz, base, height, rot = 0, options = {}) {
    const collider = {
      x, z, hx, hz, base, height, top: base + height, rot,
      kind: options.kind || 'solid',
      noStand: Boolean(options.noStand),
      rayBlock: options.rayBlock !== false,
    };
    this.colliders.push(collider);
    return collider;
  }

  addBox(x, y, z, width, height, depth, material, options = {}) {
    const mesh = new THREE.Mesh(this.unitBox, material);
    mesh.position.set(x, y, z);
    mesh.scale.set(width, height, depth);
    if (options.rotY) mesh.rotation.y = options.rotY;
    if (options.rotX) mesh.rotation.x = options.rotX;
    if (options.rotZ) mesh.rotation.z = options.rotZ;
    mesh.castShadow = options.cast !== false;
    mesh.receiveShadow = options.receive !== false;
    (options.parent || this.root).add(mesh);
    if (options.collider) {
      const info = options.collider === true ? {} : options.collider;
      this.addCollider(x, z, width / 2, depth / 2, y - height / 2, height, options.rotY || 0, info);
    }
    return mesh;
  }

  addMesh(geometry, material, x, y, z, options = {}) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    if (options.rotX) mesh.rotation.x = options.rotX;
    if (options.rotY) mesh.rotation.y = options.rotY;
    if (options.rotZ) mesh.rotation.z = options.rotZ;
    mesh.castShadow = options.cast !== false;
    mesh.receiveShadow = options.receive !== false;
    (options.parent || this.root).add(mesh);
    return mesh;
  }

  addSign(texture, width, height, x, y, z, rotY = 0) {
    const material = new THREE.MeshBasicMaterial({ map: texture, toneMapped: false, fog: true });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), material);
    mesh.position.set(x, y, z);
    mesh.rotation.y = rotY;
    this.root.add(mesh);
    return mesh;
  }

  addWindow(x, y, z, width, height, rotY, lit = false) {
    this.addBox(x, y, z, width + 0.26, height + 0.24, 0.12, this.materials.windowFrame, { rotY, cast: false });
    const offsetX = Math.sin(rotY) * 0.055;
    const offsetZ = Math.cos(rotY) * 0.055;
    this.addBox(x + offsetX, y, z + offsetZ, width, height, 0.06, lit ? this.materials.glassLit : this.materials.glass, { rotY, cast: false });
    // Cross mullions
    this.addBox(x + offsetX * 1.5, y, z + offsetZ * 1.5, 0.055, height, 0.045, this.materials.darkMetal, { rotY, cast: false });
    this.addBox(x + offsetX * 1.5, y + 0.08, z + offsetZ * 1.5, width, 0.055, 0.045, this.materials.darkMetal, { rotY, cast: false });
    // Sill
    const sillOut = Math.sin(rotY) * 0.16;
    const sillZ = Math.cos(rotY) * 0.16;
    this.addBox(x + sillOut, y - height / 2 - 0.12, z + sillZ, width + 0.42, 0.12, 0.3, this.materials.concreteDark, { rotY, cast: false });
  }

  addBalcony(x, floorY, z, width = 3.1, depth = 1.15) {
    const M = this.materials;
    this.addBox(x, floorY, z + depth / 2, width, 0.18, depth, M.concreteDark, { cast: true });
    const railZ = z + depth;
    this.addBox(x, floorY + 0.6, railZ, width, 0.07, 0.07, M.darkMetal);
    this.addBox(x, floorY + 0.28, railZ, width, 0.045, 0.045, M.darkMetal);
    for (let i = 0; i < 9; i += 1) {
      const px = x - width / 2 + 0.12 + i * ((width - 0.24) / 8);
      this.addBox(px, floorY + 0.42, railZ, 0.055, 0.78, 0.055, M.darkMetal);
    }
    for (const side of [-1, 1]) {
      const sx = x + side * (width / 2 - 0.03);
      this.addBox(sx, floorY + 0.6, z + depth / 2, 0.06, 0.07, depth, M.darkMetal);
      for (let j = 0; j < 4; j += 1) {
        this.addBox(sx, floorY + 0.42, z + 0.12 + j * ((depth - 0.18) / 3), 0.055, 0.78, 0.055, M.darkMetal);
      }
    }
    // A little attempt at a balcony garden adds colour and life
    if (Math.round(floorY * 10) % 3 === 0) {
      const leaf = new THREE.MeshStandardMaterial({ color: 0x5b7547, roughness: 1 });
      this.addBox(x - width * 0.26, floorY + 0.29, z + depth * 0.52, 0.52, 0.24, 0.38, M.rust, { cast: false });
      this.addMesh(new THREE.IcosahedronGeometry(0.35, 1), leaf, x - width * 0.26, floorY + 0.6, z + depth * 0.52, { cast: false });
    }
  }

  buildApartment() {
    const M = this.materials;
    const bx = 0;
    const bz = -32.5;
    // Main four-storey block
    this.addBox(bx, 8.5, bz, 17, 17, 10, M.concrete, { collider: true });
    this.addBox(bx, 0.55, bz, 17.55, 1.1, 10.55, M.concreteDark);
    this.addBox(bx, 1.45, bz, 17.22, 0.3, 10.22, M.concreteLight);
    this.addBox(bx, 5.1, bz, 17.12, 0.19, 10.12, M.concreteLight, { cast: false });
    this.addBox(bx, 8.6, bz, 17.1, 0.19, 10.1, M.concreteLight, { cast: false });
    this.addBox(bx, 12.1, bz, 17.1, 0.19, 10.1, M.concreteLight, { cast: false });
    this.addBox(bx, 15.6, bz, 17.1, 0.19, 10.1, M.concreteLight, { cast: false });

    // Facade windows, front faces south (+z)
    const columns = [-6.25, -2.08, 2.08, 6.25];
    const floors = [3.55, 6.92, 10.28, 13.65];
    for (let row = 0; row < floors.length; row += 1) {
      for (let col = 0; col < columns.length; col += 1) {
        if (row === 0 && (col === 1 || col === 2)) continue;
        const lit = (row * 5 + col * 3) % 7 === 1 || (row === 2 && col === 1);
        this.addWindow(columns[col], floors[row], bz + 5.04, 1.26, 1.5, 0, lit);
        if ((row + col) % 4 === 0) {
          // Air-conditioning condenser below the window
          this.addBox(columns[col] + 0.42, floors[row] - 1.08, bz + 5.22, 0.74, 0.46, 0.4, M.concreteLight, { cast: false });
          for (let j = 0; j < 4; j += 1) this.addBox(columns[col] + 0.42, floors[row] - 1.26 + j * 0.1, bz + 5.425, 0.54, 0.035, 0.025, M.darkMetal, { cast: false });
        }
      }
    }

    // Entrance, canopy and steps
    this.addBox(0, 1.55, bz + 5.03, 2.05, 2.72, 0.17, M.darkMetal, { cast: false });
    this.addBox(0, 1.55, bz + 5.13, 1.45, 2.3, 0.05, M.glass, { cast: false });
    this.addBox(-0.37, 1.48, bz + 5.18, 0.06, 2.35, 0.06, M.trim, { cast: false });
    this.addBox(0.37, 1.48, bz + 5.18, 0.06, 2.35, 0.06, M.trim, { cast: false });
    this.addBox(0, 2.32, bz + 5.19, 1.5, 0.09, 0.07, M.trim, { cast: false });
    this.addBox(0.28, 1.38, bz + 5.2, 0.055, 0.45, 0.08, M.brass, { cast: false });
    this.addBox(0, 3.15, bz + 5.95, 4.6, 0.2, 2.1, M.darkMetal);
    this.addBox(0, 3.25, bz + 6.98, 4.6, 0.08, 0.09, M.orange, { cast: false });
    for (const sx of [-2.05, 2.05]) {
      this.addMesh(new THREE.CylinderGeometry(0.055, 0.055, 3.0, 8), M.rust, sx, 1.5, bz + 6.72);
    }
    this.addBox(0, 0.06, bz + 5.9, 4.2, 0.12, 1.8, M.concreteDark, { collider: { kind: 'step' } });
    this.addBox(0, 0.15, bz + 5.42, 3.5, 0.3, 0.8, M.concreteDark, { collider: { kind: 'step' } });
    for (const sx of [-1.95, 1.95]) {
      this.addBox(sx, 0.45, bz + 6.42, 0.22, 0.9, 0.22, M.concreteLight);
    }
    const sign = makeSignTexture('松林公寓', 'BLOCK 04  ·  RESIDENTIAL', { fontSize: 82 });
    this.addSign(sign, 4.6, 1.15, 0, 4.25, bz + 5.09, 0);
    // Wall-mounted lamps either side of the door
    for (const sx of [-2.55, 2.55]) {
      this.addBox(sx, 2.95, bz + 5.16, 0.22, 0.32, 0.22, M.darkMetal, { cast: false });
      this.addBox(sx, 2.82, bz + 5.29, 0.16, 0.16, 0.1, M.lamp, { cast: false });
    }

    // Balcony stacks on the front elevation
    for (const floorY of [5.58, 12.32]) {
      this.addBalcony(-4.25, floorY, bz + 5.02);
      this.addBalcony(4.25, floorY, bz + 5.02);
    }

    // Side elevation windows
    for (const side of [-1, 1]) {
      for (const wz of [-35.35, -32.5, -29.65]) {
        for (let row = 0; row < floors.length; row += 1) {
          const lit = (row + Math.round(wz) + side) % 9 === 0;
          this.addWindow(side * 8.54, floors[row], wz, 1.3, 1.5, side * Math.PI / 2, lit);
        }
      }
    }
    // Rear fire-escape silhouette for cameras that orbit around
    for (const floorY of [5.58, 8.95, 12.32]) {
      this.addBox(0, floorY, bz - 5.6, 9.2, 0.14, 1.2, M.darkMetal);
      this.addBox(0, floorY + 0.55, bz - 6.17, 9.2, 0.055, 0.055, M.darkMetal);
      for (let i = 0; i < 15; i += 1) this.addBox(-4.45 + i * 0.635, floorY + 0.4, bz - 6.17, 0.04, 0.76, 0.04, M.darkMetal, { cast: false });
    }
    for (let i = 0; i < 25; i += 1) this.addBox(-4.2, 1.2 + i * 0.28, bz - 6.28, 0.08, 0.06, 0.08, M.darkMetal, { cast: false });
    this.addBox(-4.2, 5.58, bz - 6.29, 0.07, 9.8, 0.07, M.darkMetal, { rotX: -0.24, cast: false });
    this.addBox(4.2, 5.58, bz - 6.29, 0.07, 9.8, 0.07, M.darkMetal, { rotX: -0.24, cast: false });

    // Parapet, rooftop utility block, water tank and antenna
    this.addBox(0, 17.28, bz + 4.83, 17.3, 0.65, 0.34, M.concreteDark);
    this.addBox(0, 17.28, bz - 4.83, 17.3, 0.65, 0.34, M.concreteDark);
    this.addBox(-8.33, 17.28, bz, 0.34, 0.65, 10.1, M.concreteDark);
    this.addBox(8.33, 17.28, bz, 0.34, 0.65, 10.1, M.concreteDark);
    this.addBox(3.9, 18.25, bz - 1.85, 4.4, 2.2, 3.5, M.concreteDark);
    this.addBox(3.9, 19.42, bz - 1.85, 4.8, 0.25, 3.9, M.trim);
    this.addBox(1.95, 18.25, bz - 1.85, 0.1, 2.0, 0.9, M.darkMetal);
    for (const tx of [-4.6, -2.6]) {
      this.addMesh(new THREE.CylinderGeometry(0.085, 0.1, 1.8, 8), M.rust, tx, 18.1, bz - 2.8);
      this.addMesh(new THREE.CylinderGeometry(0.085, 0.1, 1.8, 8), M.rust, tx, 18.1, bz - 0.9);
    }
    this.addMesh(new THREE.CylinderGeometry(1.25, 1.25, 2.2, 16), M.tealMetal, -3.6, 19.3, bz - 1.85);
    this.addMesh(new THREE.ConeGeometry(1.36, 0.6, 16), M.roofRust, -3.6, 20.7, bz - 1.85);
    this.addBox(-3.6, 19.3, bz - 1.85, 2.7, 0.1, 0.12, M.darkMetal, { cast: false });
    this.addMesh(new THREE.CylinderGeometry(0.028, 0.045, 4.6, 6), M.darkMetal, 0.2, 19.8, bz + 2.2);
    this.addBox(-0.4, 20.6, bz + 2.2, 1.2, 0.035, 0.035, M.darkMetal, { cast: false });
    this.addBox(0.65, 20.15, bz + 2.2, 0.9, 0.035, 0.035, M.darkMetal, { cast: false });
    const beacon = this.addMesh(new THREE.SphereGeometry(0.09, 8, 8), new THREE.MeshBasicMaterial({ color: 0xff5b3a, toneMapped: false }), 0.2, 22.12, bz + 2.2, { cast: false });
    this.apartmentBeacon = beacon;

    // Drain pipes and wall staining strips
    for (const sx of [-8.42, 8.42]) {
      this.addMesh(new THREE.CylinderGeometry(0.075, 0.075, 16, 8), M.rust, sx, 8.35, bz + 4.8);
    }
    for (const sx of [-7.2, -5.1, 5.1, 7.2]) {
      this.addBox(sx, 14.8, bz + 5.025, 0.35, 2.4, 0.025, M.concreteDark, { cast: false });
    }
  }

  buildWarehouse() {
    const M = this.materials;
    const x0 = -37;
    const x1 = -21;
    const z0 = 1;
    const z1 = 15;
    const cx = (x0 + x1) / 2;
    const cz = (z0 + z1) / 2;
    const wallH = 7.2;
    const t = 0.48;
    const width = x1 - x0;
    const depth = z1 - z0;
    const walls = M.warehouseWall;

    // Interior floor slab (visual only)
    this.addBox(cx, 0.025, cz, width - 0.7, 0.05, depth - 0.7, M.concreteDark, { cast: false });
    // Solid back, south and west walls
    this.addBox(cx, wallH / 2, z0 + t / 2, width + t, wallH, t, walls, { collider: { kind: 'wall' } });
    this.addBox(cx, wallH / 2, z1 - t / 2, width + t, wallH, t, walls, { collider: { kind: 'wall' } });
    this.addBox(x0 + t / 2, wallH / 2, cz, t, wallH, depth, walls, { collider: { kind: 'wall' } });
    // Front east wall with a 4 m wide doorway centred at z=8
    const doorHalf = 2.0;
    const northSeg = 8 - doorHalf - z0;
    const southSeg = z1 - (8 + doorHalf);
    this.addBox(x1 - t / 2, wallH / 2, z0 + northSeg / 2, t, wallH, northSeg, walls, { collider: { kind: 'wall' } });
    this.addBox(x1 - t / 2, wallH / 2, 8 + doorHalf + southSeg / 2, t, wallH, southSeg, walls, { collider: { kind: 'wall' } });
    // Header above the doorway (solid only above head height)
    this.addBox(x1 - t / 2, wallH - 0.55, 8, t, 1.1, doorHalf * 2, M.rust, { collider: { kind: 'header' } });
    this.addBox(x1 - t / 2, 5.9, 8, t + 0.08, 0.24, doorHalf * 2 + 0.5, M.darkMetal);

    // Concrete plinth strips, corner posts and metal uprights
    for (const [px, pz] of [[x0 + 0.18, z0 + 0.18], [x0 + 0.18, z1 - 0.18], [x1 - 0.18, z0 + 0.18], [x1 - 0.18, z1 - 0.18], [x1 - 0.18, 6.05], [x1 - 0.18, 9.95]]) {
      this.addBox(px, wallH / 2, pz, 0.42, wallH, 0.42, M.concreteDark);
    }
    for (let x = x0 + 2.7; x < x1 - 0.8; x += 3.2) {
      this.addBox(x, wallH / 2, z1 + 0.045, 0.16, wallH, 0.09, M.darkMetal, { cast: false });
      this.addBox(x, wallH / 2, z0 - 0.045, 0.16, wallH, 0.09, M.darkMetal, { cast: false });
    }
    // Rolled-up shutter above the doorway
    this.addMesh(new THREE.CylinderGeometry(0.33, 0.33, doorHalf * 2 + 0.1, 14), M.rust, x1 + 0.08, 6.2, 8, { rotX: Math.PI / 2 });
    for (let i = 0; i < 6; i += 1) {
      this.addMesh(new THREE.TorusGeometry(0.342, 0.026, 6, 16), M.darkMetal, x1 + 0.08, 6.2, 6.05 + i * 0.77, { rotY: Math.PI / 2, cast: false });
    }

    // Gabled roof: ridge runs east-west, two sloping panels plus gable ends
    const ridgeY = 10.15;
    const eaveY = 7.3;
    const halfDepth = depth / 2 + 0.4;
    const rise = ridgeY - eaveY;
    const slopeLen = Math.hypot(halfDepth, rise);
    const slopeAngle = Math.atan2(rise, halfDepth);
    const roofX = width + 0.8;
    const northRoof = this.addBox(cx, (ridgeY + eaveY) / 2, cz - halfDepth / 2, roofX, 0.19, slopeLen + 0.15, M.roofRust, { rotX: -slopeAngle });
    const southRoof = this.addBox(cx, (ridgeY + eaveY) / 2, cz + halfDepth / 2, roofX, 0.19, slopeLen + 0.15, M.roofRust, { rotX: slopeAngle });
    this.addBox(cx, ridgeY + 0.07, cz, roofX + 0.08, 0.16, 0.3, M.darkMetal);
    // Roof beam ribs
    for (let i = 0; i < 9; i += 1) {
      const rx = x0 + 0.5 + i * ((width - 1) / 8);
      this.addBox(rx, (ridgeY + eaveY) / 2 + 0.11, cz - halfDepth / 2, 0.11, 0.11, slopeLen, M.darkMetal, { rotX: -slopeAngle, cast: false });
      this.addBox(rx, (ridgeY + eaveY) / 2 + 0.11, cz + halfDepth / 2, 0.11, 0.11, slopeLen, M.darkMetal, { rotX: slopeAngle, cast: false });
    }
    // Gable end triangles (extruded shapes)
    const tri = new THREE.Shape();
    tri.moveTo(-depth / 2, 0);
    tri.lineTo(depth / 2, 0);
    tri.lineTo(0, ridgeY - wallH);
    tri.closePath();
    const gableGeo = new THREE.ExtrudeGeometry(tri, { depth: 0.34, bevelEnabled: false });
    gableGeo.rotateY(Math.PI / 2);
    this.addMesh(gableGeo, M.warehouseWall, x1 - 0.34, wallH - 0.05, cz);
    this.addMesh(gableGeo, M.warehouseWall, x0, wallH - 0.05, cz);
    // Roof colliders keep bullets from passing through the ceiling
    this.addCollider(cx, cz, (width + 0.8) / 2, depth / 2 + 0.2, 7.4, 2.9, 0, { kind: 'roof', noStand: true });

    // Front sign and faded wall paint
    const sign = makeSignTexture('K-7 物流仓', 'CARGO TERMINAL  ·  SECTOR K7', { fontSize: 86 });
    this.addSign(sign, 5.3, 1.32, x1 + 0.03, 6.7, 4.7, Math.PI / 2);
    this.addBox(x1 + 0.02, 5.55, 4.7, 0.05, 0.1, 5.5, M.orange, { cast: false });
    this.addBox(x1 + 0.03, 2.6, 3.5, 0.045, 0.58, 0.58, M.orange, { cast: false }).rotation.x = Math.PI / 4;
    this.addBox(x1 + 0.03, 2.6, 12.3, 0.045, 0.38, 0.38, M.concreteLight, { cast: false }).rotation.x = Math.PI / 4;

    // Interior storage racks along the north wall
    const rackXs = [-33.1, -29.1, -25.1];
    for (const rx of rackXs) {
      this.addBox(rx, 1.25, 2.3, 2.7, 2.3, 0.88, M.tin, { collider: { kind: 'rack' } });
      for (const lvl of [0.72, 1.5, 2.27]) {
        this.addBox(rx, lvl, 1.82, 2.74, 0.09, 0.08, M.darkMetal, { cast: false });
        this.addBox(rx, lvl, 2.78, 2.74, 0.09, 0.08, M.darkMetal, { cast: false });
      }
      // Stored cartons and drums
      for (let k = 0; k < 3; k += 1) {
        const px = rx - 0.82 + k * 0.82;
        const colors = [M.wood, M.tanCrate || M.concreteLight, M.woodDark];
        this.addBox(px, 0.41, 2.3, 0.6, 0.64, 0.64, colors[k % colors.length], { cast: false });
        if ((Math.round(rx) + k) % 2 === 0) this.addBox(px + 0.02, 1.05, 2.3, 0.52, 0.5, 0.56, k === 0 ? M.orange : M.wood, { cast: false, rotY: k * 0.1 - 0.1 });
        if (k === 1) this.addBox(px - 0.02, 1.76, 2.3, 0.66, 0.52, 0.6, M.woodDark, { cast: false });
      }
    }
    // Interior shelving on south wall
    this.addBox(-33.6, 1.2, 13.65, 3.0, 2.2, 0.9, M.tin, { collider: { kind: 'rack' } });
    this.addBox(-30.9, 1.0, 13.2, 0.9, 1.0, 0.9, M.wood, { cast: false });

    // Crate stack inside, used as a jumpable platform and loot pedestal
    this.addBox(-34.25, 0.51, 11.55, 1.28, 1.02, 1.28, M.wood, { collider: { kind: 'crate' } });
    this.addBox(-34.25, 0.36, 11.55, 1.32, 0.11, 1.32, M.woodDark, { cast: false });
    this.addBox(-34.25, 0.68, 11.55, 1.35, 0.09, 1.35, M.woodDark, { cast: false });
    this.addBox(-34.25, 0.94, 11.9, 0.13, 0.88, 0.04, M.woodDark, { cast: false });
    this.addBox(-34.25, 0.94, 11.2, 0.13, 0.88, 0.04, M.woodDark, { cast: false });
    this.addBox(-30.6, 0.46, 12.35, 1.0, 0.92, 1.0, M.woodDark, { collider: { kind: 'crate' } });
    this.addBox(-31.08, 0.4, 12.2, 0.9, 0.8, 0.9, M.wood, { cast: false });

    // Warm hanging industrial lamps (real point lights make the interior moody)
    for (const lx of [-31.8, -26.2]) {
      this.addMesh(new THREE.CylinderGeometry(0.025, 0.025, 1.6, 6), M.darkMetal, lx, 6.4, 8.4, { cast: false });
      this.addMesh(new THREE.ConeGeometry(0.46, 0.34, 12, 1, true), M.darkMetal, lx, 5.6, 8.4, { cast: false });
      const bulb = this.addMesh(new THREE.SphereGeometry(0.13, 10, 8), M.lamp, lx, 5.45, 8.4, { cast: false });
      const light = new THREE.PointLight(0xffc47a, 23, 15, 2);
      light.position.set(lx, 5.25, 8.4);
      this.root.add(light);
    }
    // Loose pallets outside the loading door
    for (let i = 0; i < 3; i += 1) {
      this.addBox(-18.9 + i * 0.03, 0.08 + i * 0.16, 5.2, 1.5, 0.1, 1.1, M.woodDark, { cast: false, rotY: i * 0.08 });
    }
  }

  buildGasStation() {
    const M = this.materials;
    const bx = 28.5;
    const bz = 8;
    const bw = 11;
    const bd = 8;
    const bh = 4.8;
    // Shop building
    this.addBox(bx, bh / 2, bz, bw, bh, bd, M.plasterLight, { collider: { kind: 'building' } });
    this.addBox(bx, 0.5, bz, bw + 0.28, 1.0, bd + 0.28, M.brick);
    this.addBox(bx, 1.22, bz, bw + 0.16, 0.22, bd + 0.16, M.orange, { cast: false });
    this.addBox(bx, 3.35, bz, bw + 0.08, 0.17, bd + 0.08, M.tealMetal, { cast: false });
    this.addBox(bx, bh + 0.16, bz, bw + 0.85, 0.34, bd + 0.85, M.concreteDark);
    this.addBox(bx, bh + 0.52, bz + bd / 2 + 0.2, bw + 0.9, 0.44, 0.3, M.trim);
    this.addBox(bx - 4.6, bh + 0.52, bz, 0.3, 0.44, bd + 0.55, M.trim);
    this.addBox(bx + 4.6, bh + 0.52, bz, 0.3, 0.44, bd + 0.55, M.trim);
    // Roof utilities
    this.addBox(31.3, 5.42, 6.2, 1.8, 0.95, 1.4, M.concreteLight);
    this.addMesh(new THREE.CylinderGeometry(0.14, 0.14, 0.8, 10), M.rust, 25.4, 5.6, 6.1);
    this.addMesh(new THREE.ConeGeometry(0.2, 0.28, 10), M.rust, 25.4, 6.12, 6.1);
    // Storefront glazing (south face, +z)
    const fz = bz + bd / 2 + 0.035;
    this.addBox(25.0, 2.1, fz + 0.04, 2.25, 1.75, 0.1, M.windowFrame, { cast: false });
    this.addBox(25.0, 2.1, fz + 0.1, 2.0, 1.5, 0.05, M.glassLit, { cast: false });
    this.addBox(25.0, 2.1, fz + 0.14, 0.055, 1.5, 0.035, M.darkMetal, { cast: false });
    this.addBox(25.0, 2.2, fz + 0.14, 2.0, 0.055, 0.035, M.darkMetal, { cast: false });
    this.addBox(32.0, 2.1, fz + 0.04, 2.25, 1.75, 0.1, M.windowFrame, { cast: false });
    this.addBox(32.0, 2.1, fz + 0.1, 2.0, 1.5, 0.05, M.glass, { cast: false });
    this.addBox(32.0, 2.1, fz + 0.14, 0.055, 1.5, 0.035, M.darkMetal, { cast: false });
    // Door
    this.addBox(28.4, 1.5, fz + 0.025, 1.62, 2.5, 0.16, M.darkMetal, { cast: false });
    this.addBox(28.4, 1.52, fz + 0.115, 1.22, 2.14, 0.05, M.glass, { cast: false });
    this.addBox(28.4, 1.52, fz + 0.15, 0.055, 2.14, 0.035, M.trim, { cast: false });
    this.addBox(28.92, 1.45, fz + 0.16, 0.045, 0.42, 0.07, M.brass, { cast: false });
    this.addBox(28.4, 2.86, fz + 0.3, 1.8, 0.11, 0.62, M.orange);
    // Corner shop signs and small decal panels
    const sign = makeSignTexture('黎明补给站', 'DAWN MART  ·  OPEN 24H', { fontSize: 84, background: '#1e3d39', accent: '#ffb34c' });
    this.addSign(sign, 5.7, 1.42, bx, 4.03, fz + 0.075, 0);
    this.addBox(20.35, 2.75, fz + 0.035, 4.4, 0.62, 0.07, M.orange, { cast: false });
    const mini = makeSignTexture('冰饮 · 热食 · 弹药', 'COLD DRINKS  /  HOT FOOD', { width: 1024, height: 160, fontSize: 62, background: '#e16b2e', accent: '#f3d999', text: '#1c1c17' });
    this.addSign(mini, 4.1, 0.6, 20.35, 2.75, fz + 0.08, 0);
    // Side window and poster on the west wall, visible from the yard
    this.addBox(22.97, 2.25, 8.3, 0.07, 1.25, 2.6, M.windowFrame, { cast: false });
    this.addBox(22.92, 2.25, 8.3, 0.045, 1.04, 2.36, M.glassLit, { cast: false });
    for (const dz of [7.7, 8.9]) this.addBox(22.89, 2.25, dz, 0.035, 1.04, 0.05, M.darkMetal, { cast: false });
    this.addBox(22.89, 2.25, 8.3, 0.035, 0.05, 2.36, M.darkMetal, { cast: false });
    this.addBox(22.95, 1.9, 5.8, 0.06, 1.25, 0.92, M.blue, { cast: false });

    // Fuel canopy
    const canopyX = 28.5;
    const canopyZ = 18;
    this.addBox(canopyX, 4.56, canopyZ, 15.8, 0.34, 8.8, M.concreteLight);
    this.addBox(canopyX, 4.8, canopyZ, 15.9, 0.16, 8.9, M.trim);
    this.addBox(canopyX, 4.48, canopyZ + 4.43, 15.86, 0.48, 0.14, M.orange, { cast: false });
    this.addBox(canopyX, 4.48, canopyZ - 4.43, 15.86, 0.48, 0.14, M.tealMetal, { cast: false });
    this.addBox(canopyX - 7.93, 4.48, canopyZ, 0.14, 0.48, 8.86, M.tealMetal, { cast: false });
    this.addBox(canopyX + 7.93, 4.48, canopyZ, 0.14, 0.48, 8.86, M.tealMetal, { cast: false });
    this.addCollider(canopyX, canopyZ, 7.9, 4.45, 4.38, 0.5, 0, { kind: 'canopy', noStand: true });
    for (const [px, pz] of [[21.8, 14.5], [35.2, 14.5], [21.8, 21.4], [35.2, 21.4]]) {
      this.addBox(px, 2.2, pz, 0.34, 4.4, 0.34, M.trim, { collider: { kind: 'pillar' } });
      this.addBox(px, 0.2, pz, 0.62, 0.4, 0.62, M.concreteDark);
      this.addBox(px, 4.2, pz, 0.68, 0.18, 0.68, M.darkMetal);
    }
    for (const lx of [24.7, 28.5, 32.3]) {
      this.addBox(lx, 4.36, canopyZ, 2.2, 0.08, 0.52, M.lamp, { cast: false });
      const light = new THREE.PointLight(0xffd299, 11, 11, 2);
      light.position.set(lx, 4.0, canopyZ);
      this.root.add(light);
    }
    // Pump islands and pumps
    for (const px of [24.9, 32.1]) {
      this.addBox(px, 0.11, 18.4, 1.35, 0.22, 3.2, M.concreteDark);
      this.addBox(px, 0.19, 18.4, 1.08, 0.08, 2.9, M.orange, { cast: false });
      this.addBox(px, 1.08, 18.4, 0.88, 1.68, 0.62, M.plasterLight, { collider: { kind: 'pump' } });
      this.addBox(px, 1.72, 18.4, 0.9, 0.42, 0.66, M.orange, { cast: false });
      this.addBox(px, 2.02, 18.4, 0.98, 0.16, 0.72, M.trim, { cast: false });
      this.addBox(px, 1.15, 18.07, 0.56, 0.32, 0.06, M.glass, { cast: false });
      this.addBox(px, 1.15, 18.73, 0.56, 0.32, 0.06, M.glass, { cast: false });
      this.addBox(px - 0.31, 0.87, 18.72, 0.11, 0.36, 0.12, M.red, { cast: false });
      this.addBox(px + 0.31, 0.87, 18.72, 0.11, 0.36, 0.12, M.darkMetal, { cast: false });
      this.addMesh(new THREE.TorusGeometry(0.18, 0.03, 6, 16, Math.PI * 1.15), M.rubber, px + 0.43, 0.76, 18.4, { rotY: Math.PI / 2, rotZ: 0.4, cast: false });
    }
    // Bright roadside price pylon
    const pylonX = 37.0;
    const pylonZ = 21.8;
    this.addBox(pylonX, 2.65, pylonZ, 0.26, 5.3, 0.26, M.darkMetal, { collider: { kind: 'pillar' } });
    this.addBox(pylonX, 5.55, pylonZ, 1.65, 2.05, 0.48, M.trim);
    const pylon = makeSignTexture('24H', '燃油 · 补给', { width: 512, height: 512, fontSize: 155, background: '#e2672f', accent: '#f6dfab', text: '#fff4d6' });
    this.addSign(pylon, 1.45, 1.82, pylonX, 5.58, pylonZ + 0.255, 0);
    this.addBox(pylonX, 0.22, pylonZ, 0.76, 0.44, 0.76, M.concreteDark);
  }

  addContainer(x, z, rotY, material, base = 0, width = 6.4, depth = 2.55, height = 2.65) {
    const M = this.materials;
    const group = new THREE.Group();
    group.position.set(x, base, z);
    group.rotation.y = rotY;
    this.root.add(group);
    this.addBox(0, height / 2, 0, width, height, depth, material, { parent: group });
    // Top and bottom frame rails
    for (const yy of [0.1, height - 0.1]) {
      this.addBox(0, yy, depth / 2 + 0.025, width + 0.06, 0.17, 0.11, M.darkMetal, { parent: group, cast: false });
      this.addBox(0, yy, -depth / 2 - 0.025, width + 0.06, 0.17, 0.11, M.darkMetal, { parent: group, cast: false });
      this.addBox(width / 2 + 0.025, yy, 0, 0.11, 0.17, depth, M.darkMetal, { parent: group, cast: false });
      this.addBox(-width / 2 - 0.025, yy, 0, 0.11, 0.17, depth, M.darkMetal, { parent: group, cast: false });
    }
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        this.addBox(sx * (width / 2 - 0.08), height / 2, sz * (depth / 2 + 0.02), 0.19, height, 0.13, M.darkMetal, { parent: group, cast: false });
      }
    }
    // Door locking bars at both ends
    for (const side of [-1, 1]) {
      for (const zz of [-0.48, 0.48]) {
        this.addBox(side * (width / 2 + 0.055), height / 2, zz, 0.055, height - 0.16, 0.055, M.steelContainer || M.darkMetal, { parent: group, cast: false });
        this.addBox(side * (width / 2 + 0.09), 1.24, zz, 0.09, 0.055, 0.19, M.darkMetal, { parent: group, cast: false });
      }
      this.addBox(side * (width / 2 + 0.055), height / 2, 0, 0.045, height - 0.15, 0.055, M.darkMetal, { parent: group, cast: false });
    }
    // Small stencilled data plate / hazard stripe on the long sides
    for (const side of [-1, 1]) {
      this.addBox(0.7, height * 0.6, side * (depth / 2 + 0.045), 1.2, 0.38, 0.035, M.white, { parent: group, cast: false });
      for (let l = 0; l < 3; l += 1) this.addBox(0.42 + l * 0.32, height * 0.6, side * (depth / 2 + 0.07), 0.16, 0.22, 0.018, M.darkMetal, { parent: group, cast: false });
    }
    this.addCollider(x, z, width / 2, depth / 2, base, height, rotY, { kind: 'container' });
    return group;
  }

  buildContainers() {
    const M = this.materials;
    this.addContainer(24.8, -12, 0.03, M.containerRed);
    this.addContainer(24.8, -12, 0.03, M.containerBlue, 2.72);
    this.addContainer(31.3, -17, 1.14, M.containerOchre);
    this.addContainer(21.6, 26.2, 0.18, M.containerTeal);
    this.addContainer(30.9, 29.7, -0.36, M.containerRed);
    this.addContainer(34.4, -25.2, 1.5, M.containerBlue);
    // A flatbed trailer axle / spool cluster adds silhouette variety near the yard
    this.addBox(25.8, 0.28, -10.8, 3.7, 0.34, 1.65, M.rust);
    this.addBox(25.8, 0.58, -10.8, 2.9, 0.26, 1.32, M.woodDark);
    for (const wx of [24.3, 27.3]) {
      for (const wz of [-9.7, -11.9]) {
        this.addMesh(new THREE.CylinderGeometry(0.46, 0.46, 0.3, 12), M.rubber, wx, 0.46, wz, { rotX: Math.PI / 2, cast: false });
      }
    }
  }

  buildRuins() {
    const M = this.materials;
    const walls = [
      [-25.0, 30.2, 7.6, 1.65, 0.56, 0.12, M.brick],
      [-19.4, 33.2, 0.58, 2.45, 5.1, -0.07, M.brick],
      [-26.2, 37.0, 4.5, 2.05, 0.56, -0.27, M.plaster],
      [-22.7, 38.6, 5.8, 1.16, 0.56, 0.08, M.concreteDark],
      [-29.2, 33.3, 0.6, 1.25, 2.4, 0.16, M.concrete],
    ];
    for (const [x, z, w, h, d, rot, mat] of walls) {
      this.addBox(x, h / 2, z, w, h, d, mat, { rotY: rot, collider: { kind: 'ruin' } });
      this.addBox(x, h + 0.035, z, w + 0.05, 0.09, d + 0.08, M.concreteLight, { rotY: rot, cast: false });
    }
    // Broken upper chunks and rubble
    this.addBox(-27.8, 1.89, 30.01, 1.25, 0.42, 0.56, M.brick, { rotY: 0.12 });
    this.addBox(-22.2, 1.99, 29.77, 0.9, 0.67, 0.54, M.brick, { rotY: 0.12 });
    this.addBox(-19.38, 2.6, 31.25, 0.58, 0.35, 1.1, M.brick, { rotY: -0.07 });
    this.addBox(-26.05, 2.17, 36.68, 1.1, 0.28, 0.55, M.plaster, { rotY: -0.27 });
    const rng = createRng(882);
    for (let i = 0; i < 14; i += 1) {
      const x = -24 + (rng() - 0.5) * 9;
      const z = 34 + (rng() - 0.5) * 7;
      if (this.circleOverlapsAny(x, z, 0.2)) continue;
      const s = 0.17 + rng() * 0.36;
      this.addMesh(new THREE.DodecahedronGeometry(s, 0), i % 3 === 0 ? M.brick : M.concreteDark, x, s * 0.5, z, { rotY: rng() * TAU, cast: false });
    }
    // Sandbag half-wall by the gap
    for (let row = 0; row < 3; row += 1) {
      for (let i = 0; i < 4 - (row % 2); i += 1) {
        const sx = -24.2 + i * 0.62 + row * 0.12;
        const bag = this.addMesh(new THREE.CapsuleGeometry(0.21, 0.34, 3, 7), M.tanCrate || M.plaster, sx, 0.18 + row * 0.29, 33.8, { rotZ: Math.PI / 2, rotY: 0.12, cast: false });
        bag.scale.set(0.82, 1, 0.82);
      }
    }
    // Watchtower base to the south-west
    const tx = -33;
    const tz = 38.2;
    this.addBox(tx, 4.35, tz, 4.4, 8.7, 4.4, M.concrete, { collider: { kind: 'building' } });
    this.addBox(tx, 0.7, tz, 4.7, 1.4, 4.7, M.brick);
    this.addBox(tx, 8.77, tz, 5.0, 0.25, 5.0, M.concreteDark);
    this.addBox(tx, 9.7, tz, 4.3, 1.7, 4.3, M.plaster);
    this.addBox(tx + 2.1, 9.74, tz, 0.09, 0.73, 2.6, M.glass, { cast: false });
    this.addBox(tx - 2.1, 9.74, tz, 0.09, 0.73, 2.6, M.glass, { cast: false });
    this.addBox(tx, 9.74, tz + 2.1, 2.6, 0.73, 0.09, M.glass, { cast: false });
    this.addBox(tx, 9.74, tz - 2.1, 2.6, 0.73, 0.09, M.glass, { cast: false });
    this.addBox(tx, 10.82, tz, 5.4, 0.25, 5.4, M.roofRust);
    this.addBox(tx, 11.28, tz, 2.4, 0.72, 2.4, M.roofRust);
    this.addMesh(new THREE.ConeGeometry(2.2, 1.45, 4), M.roofRust, tx, 12.35, tz, { rotY: Math.PI / 4 });
    this.addMesh(new THREE.CylinderGeometry(0.025, 0.035, 2.3, 6), M.darkMetal, tx + 0.3, 13.9, tz, { cast: false });
    const sign = makeSignTexture('旧哨站', 'OLD OUTPOST  ·  RESTRICTED', { fontSize: 86, background: '#3d342b', accent: '#d78b42' });
    this.addSign(sign, 3.35, 0.86, tx + 2.24, 5.8, tz, Math.PI / 2);
    // Ladder rungs on the east face
    for (let i = 0; i < 16; i += 1) {
      this.addBox(tx + 2.29, 1.4 + i * 0.46, tz + 0.9, 0.07, 0.055, 0.6, M.darkMetal, { cast: false });
    }
    this.addBox(tx + 2.28, 4.9, tz + 0.62, 0.075, 7.8, 0.06, M.darkMetal, { cast: false });
    this.addBox(tx + 2.28, 4.9, tz + 1.18, 0.075, 7.8, 0.06, M.darkMetal, { cast: false });
    // Radio shack beside outpost tower
    this.addBox(-38.0, 1.45, 36.2, 3.4, 2.9, 3.0, M.warehouseWall, { collider: { kind: 'shed' }, rotY: 0.08 });
    this.addBox(-38.0, 2.96, 36.2, 3.9, 0.23, 3.5, M.roofRust, { rotY: 0.08 });
  }

  addBeam(start, end, radius, material, segments = 6, parent = this.root) {
    const direction = new THREE.Vector3().subVectors(end, start);
    const length = direction.length();
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, length, segments), material);
    mesh.position.copy(start).addScaledVector(direction, 0.5);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize());
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    parent.add(mesh);
    return mesh;
  }

  buildSkylines() {
    const M = this.materials;
    // Radio mast to the north-east
    const mx = 43;
    const mz = -40;
    const mastH = 26;
    const baseR = 1.8;
    const topR = 0.28;
    const corners = (y) => {
      const r = lerp(baseR, topR, y / mastH);
      return [0, 1, 2].map((i) => {
        const a = (i / 3) * TAU + Math.PI / 6;
        return new THREE.Vector3(mx + Math.cos(a) * r, y, mz + Math.sin(a) * r);
      });
    };
    for (let leg = 0; leg < 3; leg += 1) {
      for (let seg = 0; seg < 8; seg += 1) {
        const a = corners((seg / 8) * mastH)[leg];
        const b = corners(((seg + 1) / 8) * mastH)[leg];
        this.addBeam(a, b, 0.085, seg % 2 === 0 ? M.red : M.white, 6);
      }
    }
    const levels = [0, 3.4, 6.8, 10.2, 13.6, 17, 20.4, 23.8];
    for (let l = 1; l < levels.length; l += 1) {
      const ring = corners(levels[l]);
      for (let i = 0; i < 3; i += 1) this.addBeam(ring[i], ring[(i + 1) % 3], 0.055, M.darkMetal, 5);
      const lower = corners(levels[l - 1]);
      for (let i = 0; i < 3; i += 1) this.addBeam(lower[i], ring[(i + 1) % 3], 0.035, M.darkMetal, 4);
    }
    this.addBeam(new THREE.Vector3(mx, mastH, mz), new THREE.Vector3(mx, mastH + 3.4, mz), 0.06, M.darkMetal, 6);
    this.mastBeacon = this.addMesh(new THREE.SphereGeometry(0.22, 10, 8), new THREE.MeshBasicMaterial({ color: 0xff5438, toneMapped: false }), mx, mastH + 3.5, mz, { cast: false });
    this.addBox(mx - 1.6, 1.55, mz + 4.6, 4.3, 3.1, 3.1, M.concreteDark, { collider: { kind: 'shed' }, rotY: -0.12 });
    this.addBox(mx - 1.6, 3.22, mz + 4.6, 4.7, 0.2, 3.5, M.roofRust, { rotY: -0.12 });
    const mastSign = makeSignTexture('暮光广播站', 'RADIO RELAY  /  103.7 MHz', { width: 1024, height: 192, fontSize: 62, background: '#254441', accent: '#ff8b44' });
    this.addSign(mastSign, 3.8, 0.72, mx - 1.6, 2.35, mz + 6.18, -0.12);
    // Transmission dish
    const dish = this.addMesh(new THREE.SphereGeometry(1.15, 16, 8, 0, TAU, 0, Math.PI * 0.38), M.white, mx - 0.85, 18.1, mz + 0.5, { rotY: 0.7, rotX: 1.2, cast: false });
    dish.material = M.concreteLight;
    this.addMesh(new THREE.CylinderGeometry(0.08, 0.08, 1.8, 8), M.darkMetal, mx - 0.3, 18.0, mz + 0.15, { rotZ: 1.0, cast: false });

    // Water tower to the north-west
    const wx = -41.5;
    const wz = -35.5;
    const towerTop = 13.4;
    const legBase = [[-2.5, -2.5], [2.5, -2.5], [2.5, 2.5], [-2.5, 2.5]];
    const legTop = [[-1.65, -1.65], [1.65, -1.65], [1.65, 1.65], [-1.65, 1.65]];
    for (let i = 0; i < 4; i += 1) {
      const a = new THREE.Vector3(wx + legBase[i][0], 0, wz + legBase[i][1]);
      const b = new THREE.Vector3(wx + legTop[i][0], towerTop, wz + legTop[i][1]);
      this.addBeam(a, b, 0.17, M.darkMetal, 7);
      const next = (i + 1) % 4;
      for (const frac of [0.34, 0.67, 0.96]) {
        const p1 = new THREE.Vector3(wx + lerp(legBase[i][0], legTop[i][0], frac), frac * towerTop, wz + lerp(legBase[i][1], legTop[i][1], frac));
        const p2 = new THREE.Vector3(wx + lerp(legBase[next][0], legTop[next][0], frac), frac * towerTop, wz + lerp(legBase[next][1], legTop[next][1], frac));
        this.addBeam(p1, p2, 0.075, M.rust, 5);
        const p3 = new THREE.Vector3(wx + lerp(legBase[next][0], legTop[next][0], frac - 0.28), (frac - 0.28) * towerTop, wz + lerp(legBase[next][1], legTop[next][1], frac - 0.28));
        this.addBeam(p2, p3, 0.055, M.rust, 5);
      }
    }
    this.addMesh(new THREE.CylinderGeometry(4.15, 4.15, 5.4, 22), M.tealMetal, wx, towerTop + 2.7, wz);
    for (const yy of [towerTop + 0.7, towerTop + 2.8, towerTop + 4.9]) {
      this.addMesh(new THREE.CylinderGeometry(4.21, 4.21, 0.2, 22), M.rust, wx, yy, wz, { cast: false });
    }
    this.addMesh(new THREE.ConeGeometry(4.5, 1.75, 22), M.roofRust, wx, towerTop + 6.1, wz);
    this.addMesh(new THREE.CylinderGeometry(0.12, 0.12, 1.45, 8), M.darkMetal, wx, towerTop + 7.65, wz);
    this.addBox(wx + 4.17, towerTop + 3.1, wz, 0.1, 0.72, 2.6, M.white, { cast: false });
  }

  buildSupplyDrop() {
    const M = this.materials;
    const group = new THREE.Group();
    group.position.set(1.0, 0, 6.2);
    this.root.add(group);
    this.airdropGroup = group;
    this.addBox(0, 0.08, 0, 2.55, 0.16, 2.55, M.woodDark, { parent: group });
    for (let i = -2; i <= 2; i += 1) {
      this.addBox(i * 0.49, 0.17, 0, 0.14, 0.07, 2.58, M.rust, { parent: group, cast: false });
    }
    this.addBox(0, 0.92, 0, 2.12, 1.5, 2.12, M.tanCrate || M.woodDark, { parent: group });
    this.addBox(0, 0.92, 0, 2.16, 1.1, 2.16, M.tin, { parent: group, cast: false });
    // Metal corners and straps
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        this.addBox(sx * 1.03, 0.9, sz * 1.03, 0.22, 1.58, 0.22, M.darkMetal, { parent: group });
      }
    }
    for (const dx of [-0.66, 0.66]) {
      this.addBox(dx, 1.0, 1.09, 0.16, 1.65, 0.055, M.orange, { parent: group, cast: false });
      this.addBox(dx, 1.0, -1.09, 0.16, 1.65, 0.055, M.orange, { parent: group, cast: false });
    }
    // Yellow stencil plaque
    const plaque = makeSignTexture('空投补给', 'AIRDROP  /  TIER 03', { width: 640, height: 256, fontSize: 76, background: '#2e3832', accent: '#ff8a3d' });
    const plaqueMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.36, 0.54), new THREE.MeshBasicMaterial({ map: plaque, toneMapped: false }));
    plaqueMesh.position.set(0, 1.04, 1.105);
    group.add(plaqueMesh);
    // Tarp lid (opens when looted)
    const lid = new THREE.Group();
    lid.position.set(0, 1.7, -1.075);
    group.add(lid);
    this.airdropLid = lid;
    const tarpMat = new THREE.MeshStandardMaterial({ map: makeCorrugatedTexture(0xa84736, { ribs: 8, rust: 0.12, seed: 76 }), roughness: 0.82 });
    this.addBox(0, 0.22, 1.075, 2.26, 0.5, 2.26, tarpMat, { parent: lid });
    this.addBox(0, 0.5, 1.075, 1.72, 0.26, 1.72, tarpMat, { parent: lid });
    for (const dx of [-0.58, 0.58]) {
      this.addBox(dx, 0.48, 1.075, 0.14, 0.15, 2.3, M.darkMetal, { parent: lid, cast: false });
      this.addBox(dx, 0.25, 2.205, 0.14, 0.5, 0.05, M.darkMetal, { parent: lid, cast: false });
      this.addBox(dx, 0.25, -0.055, 0.14, 0.5, 0.05, M.darkMetal, { parent: lid, cast: false });
    }
    // Red marker lamps on the crate corners
    for (const sx of [-1, 1]) {
      const lamp = this.addMesh(new THREE.SphereGeometry(0.075, 10, 8), new THREE.MeshBasicMaterial({ color: 0xff5b35, toneMapped: false }), sx * 0.96, 1.55, 1.1, { parent: group, cast: false });
      lamp.userData.airdropLamp = true;
    }
    this.addCollider(1.0, 6.2, 1.2, 1.2, 0, 1.98, 0, { kind: 'airdrop' });
    // A tight cluster of orange smoke stacks rising from the tarp
    this.smokeSources = [new THREE.Vector3(1.0, 2.15, 6.2)];
    this.smokeAccum = 0;
  }

  buildLooseProps() {
    const M = this.materials;
    // A warning sign and fuel drums along the approach from the landing field
    for (const [x, z, mat] of [[-5.6, 39.8, M.tanCrate || M.plaster], [-6.8, 40.1, M.red], [-5.8, 41.0, M.tealMetal || M.tin]]) {
      this.addMesh(new THREE.CylinderGeometry(0.44, 0.44, 1.22, 14), M.rust, x, 0.61, z, { rotZ: 0.04 });
      this.addMesh(new THREE.CylinderGeometry(0.46, 0.46, 0.08, 14), mat, x, 0.48, z);
      this.addMesh(new THREE.CylinderGeometry(0.46, 0.46, 0.08, 14), mat, x, 0.88, z);
      this.addCollider(x, z, 0.44, 0.44, 0, 1.26, 0, { kind: 'drum' });
    }
    // Concrete barriers flanking the south road near spawn
    for (const [x, z, rot] of [[9.5, 39.5, 0.12], [10.4, 36.5, -0.08], [0.4, 31.8, -0.25], [-1.4, 29.6, 0.3]]) {
      this.addBox(x, 0.52, z, 2.5, 1.02, 0.48, M.concreteLight, { rotY: rot, collider: { kind: 'barrier' } });
      this.addBox(x, 0.93, z, 2.52, 0.2, 0.34, M.concrete, { rotY: rot, cast: false });
      for (const s of [-0.6, 0.6]) this.addBox(x + Math.cos(rot) * s, 0.62, z - Math.sin(rot) * s, 0.22, 0.18, 0.5, M.orange, { rotY: rot, cast: false });
    }
    // Stray wooden crates around the yard and gas station
    const crates = [
      [18.0, 6.4, 1.3, 0.2, M.wood], [18.9, 6.9, 1.05, -0.1, M.woodDark], [19.2, 13.6, 1.25, 0.14, M.wood],
      [39.0, 14.0, 1.35, 0.3, M.woodDark], [38.2, 15.3, 1.0, -0.18, M.wood], [17.6, -12.6, 1.25, 0.2, M.wood],
      [-13.8, 42.2, 1.35, 0.26, M.woodDark], [-15.2, 41.4, 1.05, -0.1, M.wood], [37.9, 3.4, 1.3, 0.38, M.wood],
    ];
    for (const [x, z, s, rot, mat] of crates) {
      const height = s * 0.92;
      this.addBox(x, height / 2, z, s, height, s, mat, { rotY: rot, collider: { kind: 'crate' } });
      this.addBox(x, height * 0.85, z, s + 0.04, height * 0.11, s + 0.04, M.woodDark, { rotY: rot, cast: false });
      this.addBox(x, height * 0.2, z, s + 0.04, height * 0.1, s + 0.04, M.woodDark, { rotY: rot, cast: false });
    }
    // Street lamps along the main road (self-lit fixtures give warm pools of light)
    for (const [x, z] of [[11.0, 42.0], [10.8, 18.4], [11.4, -5.2], [13.0, 29.5]]) {
      this.addMesh(new THREE.CylinderGeometry(0.085, 0.13, 5.3, 8), M.darkMetal, x, 2.65, z);
      this.addMesh(new THREE.CylinderGeometry(0.055, 0.055, 1.3, 8), M.darkMetal, x - 0.56, 5.32, z, { rotZ: Math.PI / 2 });
      this.addBox(x - 1.15, 5.25, z, 0.42, 0.12, 0.24, M.darkMetal, { cast: false });
      this.addBox(x - 1.15, 5.17, z, 0.32, 0.05, 0.17, M.lamp, { cast: false });
      this.addCollider(x, z, 0.16, 0.16, 0, 5.3, 0, { kind: 'pole' });
    }
    // Low roadside bollards near spawn
    for (let i = 0; i < 6; i += 1) {
      const z = 44.2 - i * 2.3;
      this.addMesh(new THREE.CylinderGeometry(0.11, 0.14, 0.82, 8), M.concreteLight, -1.4, 0.41, z, { cast: true });
      this.addMesh(new THREE.CylinderGeometry(0.115, 0.115, 0.13, 8), M.orange, -1.4, 0.58, z, { cast: false });
    }
  }

  makeLootVisual(type) {
    const M = this.materials;
    const group = new THREE.Group();
    const add = (geometry, material, x, y, z, rx = 0, ry = 0, rz = 0) => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(x, y, z);
      mesh.rotation.set(rx, ry, rz);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      group.add(mesh);
      return mesh;
    };
    const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
    let color = 0xffb55d;
    if (type === 'ammo_ar') {
      color = 0xffb55d;
      const olive = new THREE.MeshStandardMaterial({ color: 0x49513a, roughness: 0.76, metalness: 0.2 });
      add(box(0.5, 0.27, 0.32), olive, 0, 0.145, 0);
      add(box(0.51, 0.055, 0.33), M.brass, 0, 0.13, 0, 0, 0, 0.03);
      add(box(0.13, 0.05, 0.09), M.darkMetal, 0, 0.3, 0);
      add(box(0.16, 0.08, 0.012), M.white, 0.06, 0.16, 0.166);
      add(box(0.1, 0.017, 0.014), M.darkMetal, 0.06, 0.174, 0.174);
      add(box(0.1, 0.017, 0.014), M.darkMetal, 0.06, 0.148, 0.174);
    } else if (type === 'medkit') {
      color = 0x78e7b8;
      const mint = new THREE.MeshStandardMaterial({ color: 0xe5e9dd, roughness: 0.7, metalness: 0.05 });
      add(box(0.44, 0.3, 0.32), mint, 0, 0.16, 0);
      add(box(0.46, 0.055, 0.34), M.darkMetal, 0, 0.085, 0);
      add(box(0.16, 0.048, 0.334), M.red, 0, 0.17, 0);
      add(box(0.048, 0.16, 0.334), M.red, 0, 0.17, 0);
      add(box(0.17, 0.055, 0.335), M.red, 0, 0.312, 0);
      add(box(0.055, 0.17, 0.335), M.red, 0, 0.312, 0);
      add(new THREE.TorusGeometry(0.09, 0.018, 6, 14, Math.PI), M.darkMetal, 0, 0.33, 0, 0, 0, 0);
    } else if (type === 'armor_2') {
      color = 0x78cfff;
      const vest = new THREE.MeshStandardMaterial({ color: 0x3e5549, roughness: 0.86, metalness: 0.05 });
      const webbing = new THREE.MeshStandardMaterial({ color: 0x26352e, roughness: 0.9 });
      add(box(0.44, 0.46, 0.2), vest, 0, 0.28, 0);
      add(box(0.5, 0.12, 0.17), vest, 0, 0.53, 0);
      add(box(0.22, 0.14, 0.07), vest, -0.14, 0.51, 0);
      add(box(0.22, 0.14, 0.07), vest, 0.14, 0.51, 0);
      add(box(0.46, 0.045, 0.215), webbing, 0, 0.24, 0);
      add(box(0.46, 0.045, 0.215), webbing, 0, 0.38, 0);
      for (const x of [-0.13, 0, 0.13]) add(box(0.1, 0.14, 0.05), webbing, x, 0.31, 0.12);
      add(box(0.13, 0.035, 0.012), M.orange, 0.08, 0.45, 0.108);
    }
    const markerMaterial = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.94, toneMapped: false });
    const marker = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0), markerMaterial);
    marker.scale.set(0.72, 1.25, 0.72);
    marker.position.y = 0.92;
    group.add(marker);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.016, 6, 28), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.62, toneMapped: false }));
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.025;
    group.add(ring);
    return { group, marker, ring, color };
  }

  addLoot(type, x, y, z, amount = 1) {
    const id = this.loot.length + 1;
    if (type === 'weapon_m24') {
      const markerGroup = new THREE.Group();
      markerGroup.position.set(1.0, 0, 6.2);
      this.root.add(markerGroup);
      const marker = new THREE.Mesh(new THREE.OctahedronGeometry(0.17, 0), new THREE.MeshBasicMaterial({ color: 0xffb24c, toneMapped: false }));
      marker.position.set(0, 2.95, 0);
      marker.scale.set(0.8, 1.35, 0.8);
      markerGroup.add(marker);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.44, 0.025, 6, 32), new THREE.MeshBasicMaterial({ color: 0xff9a41, transparent: true, opacity: 0.68, toneMapped: false }));
      ring.rotation.x = Math.PI / 2;
      ring.position.set(0, 2.02, 0);
      markerGroup.add(ring);
      const record = { id, type, x: 1.0, y: 0, z: 6.2, amount, group: markerGroup, marker, ring, markerBaseY: 2.95, phase: id * 1.3, taken: false, isAirdrop: true };
      this.loot.push(record);
      this.airdropLoot = record;
      return record;
    }
    const { group, marker, ring, color } = this.makeLootVisual(type);
    group.position.set(x, y, z);
    group.rotation.y = id * 0.83;
    this.root.add(group);
    ring.rotation.z = id * 1.7;
    const record = { id, type, x, y, z, amount, group, marker, ring, color, markerBaseY: 0.92, phase: id * 1.7, taken: false, isAirdrop: false };
    this.loot.push(record);
    return record;
  }

  buildLoot() {
    this.addLoot('ammo_ar', -2.4, 0, 43.25, 30);
    this.addLoot('ammo_ar', -26.7, 0.055, 8.25, 30);
    this.addLoot('medkit', -33.95, 1.02, 11.42, 1);
    this.addLoot('armor_2', 1.1, 0, -23.9, 1);
    this.addLoot('medkit', 24.4, 0, 13.25, 1);
    this.addLoot('ammo_ar', 19.4, 0, 23.0, 30);
    this.addLoot('medkit', -17.6, 0, 31.1, 1);
    this.addLoot('ammo_ar', 21.1, 0, -8.3, 30);
    this.addLoot('medkit', 23.8, 0, 34.6, 1);
    this.addLoot('weapon_m24', 1.0, 0, 6.2, 15);
    this.openedAirdrop = false;
  }

  openAirdrop() {
    this.openedAirdrop = true;
  }

  resetLoot() {
    this.openedAirdrop = false;
    for (const item of this.loot) {
      item.taken = false;
      item.group.visible = true;
      item.marker.visible = true;
      item.ring.visible = true;
      item.group.rotation.x = 0;
    }
    if (this.airdropLid) {
      this.airdropLid.rotation.x = 0;
      this.airdropLid.position.set(0, 1.7, -1.075);
    }
  }

  distanceToPolyline(x, z, points) {
    let best = Infinity;
    const px = x;
    const pz = z;
    for (let i = 0; i < points.length - 1; i += 1) {
      const [ax, az] = points[i];
      const [bx, bz] = points[i + 1];
      const dx = bx - ax;
      const dz = bz - az;
      const len2 = dx * dx + dz * dz;
      const t = len2 > 0 ? clamp(((px - ax) * dx + (pz - az) * dz) / len2, 0, 1) : 0;
      const dist = Math.hypot(px - (ax + dx * t), pz - (az + dz * t));
      if (dist < best) best = dist;
    }
    return best;
  }

  vegetationExclusion(x, z, margin = 0) {
    if (this.distanceToPolyline(x, z, MAIN_ROAD_POINTS) < 4.6 + margin) return true;
    for (const track of ALL_TRACKS) if (this.distanceToPolyline(x, z, track) < 3.0 + margin) return true;
    if (Math.hypot(x - 1, z - 6.2) < 13 + margin) return true;
    // Paved activity areas
    if (x > -40 - margin && x < -18 + margin && z > 0 - margin && z < 18 + margin) return true;
    if (x > 18 - margin && x < 36 + margin && z > 3 - margin && z < 24 + margin) return true;
    if (x > -12 - margin && x < 12 + margin && z > -29 - margin && z < -21 + margin) return true;
    if (x > 15 - margin && x < 38 + margin && z > -29 - margin && z < -4 + margin) return true;
    if (x > -39 - margin && x < -16 + margin && z > 25 - margin && z < 42 + margin) return true;
    if (x > -9 - margin && x < 7 + margin && z > 38 - margin && z < 53 + margin) return true;
    if (Math.hypot(x - 43, z + 40) < 8 + margin) return true;
    if (Math.hypot(x + 41.5, z + 35.5) < 6 + margin) return true;
    for (const bot of BOT_CONFIGS) {
      if (Math.hypot(x - bot.x, z - bot.z) < 2.2 + margin) return true;
      for (const [wx, wz] of bot.waypoints) if (Math.hypot(x - wx, z - wz) < 2.2 + margin) return true;
    }
    return false;
  }

  buildVegetation() {
    const M = this.materials;
    const rng = createRng(20817);
    const treePositions = [];
    let attempts = 0;
    while (treePositions.length < 64 && attempts < 8000) {
      attempts += 1;
      const angle = rng() * TAU;
      const radius = 32 + rng() * 34.5;
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;
      if (this.vegetationExclusion(x, z, 1.2)) continue;
      if (this.circleOverlapsAny(x, z, 1.55)) continue;
      if (treePositions.some((p) => Math.hypot(p.x - x, p.z - z) < 3.8)) continue;
      const scale = 0.85 + rng() * 0.72;
      treePositions.push({ x, z, scale, yaw: rng() * TAU, tone: rng() });
    }
    const count = treePositions.length;
    const trunkGeo = new THREE.CylinderGeometry(0.21, 0.36, 3.5, 7);
    const coneGeo = new THREE.ConeGeometry(1, 1, 8);
    const trunkMesh = new THREE.InstancedMesh(trunkGeo, M.bark, count);
    const tierDefs = [
      { r: 2.0, h: 2.9, y: 3.4, colors: [0x334a3a, 0x3a4f3c, 0x3f543e] },
      { r: 1.56, h: 2.5, y: 4.85, colors: [0x3a523f, 0x425943, 0x475d43] },
      { r: 1.02, h: 2.15, y: 6.15, colors: [0x425b44, 0x4b6247, 0x50674a] },
    ];
    const tiers = tierDefs.map((def, tier) => {
      const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, flatShading: true });
      const mesh = new THREE.InstancedMesh(coneGeo, mat, count);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      return mesh;
    });
    trunkMesh.castShadow = true;
    trunkMesh.receiveShadow = true;
    const dummy = new THREE.Object3D();
    treePositions.forEach((tree, i) => {
      const yBase = terrainHeight(tree.x, tree.z);
      dummy.position.set(tree.x, yBase + 1.72 * tree.scale, tree.z);
      dummy.rotation.set(0, tree.yaw, 0);
      dummy.scale.set(tree.scale, tree.scale, tree.scale);
      dummy.updateMatrix();
      trunkMesh.setMatrixAt(i, dummy.matrix);
      tiers.forEach((mesh, tier) => {
        const def = tierDefs[tier];
        dummy.position.set(tree.x, yBase + def.y * tree.scale, tree.z);
        dummy.rotation.set(0, tree.yaw + tier * 0.7, 0);
        dummy.scale.set(def.r * tree.scale * (0.92 + (tree.tone - 0.5) * 0.18), def.h * tree.scale, def.r * tree.scale * (0.92 + (tree.tone - 0.5) * 0.18));
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
        mesh.setColorAt(i, new THREE.Color(def.colors[i % def.colors.length]));
      });
      this.addCollider(tree.x, tree.z, 0.34 * tree.scale, 0.34 * tree.scale, yBase, 4.8 * tree.scale, 0, { kind: 'tree' });
    });
    trunkMesh.instanceMatrix.needsUpdate = true;
    for (const mesh of tiers) {
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor.needsUpdate = true;
      this.root.add(mesh);
    }
    this.root.add(trunkMesh);

    // Wind-bent grass clumps (InstancedMesh keeps this cheap)
    const grassCount = 1180;
    const grassGeo = new THREE.ConeGeometry(0.16, 0.46, 3);
    const grassMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, flatShading: true });
    const grassMesh = new THREE.InstancedMesh(grassGeo, grassMat, grassCount);
    grassMesh.receiveShadow = true;
    const grassColors = [0x7c894d, 0x8d8e55, 0x6d7f47, 0x989259, 0x5f7646];
    let placed = 0;
    let tries = 0;
    while (placed < grassCount && tries < 10000) {
      tries += 1;
      const angle = rng() * TAU;
      const radius = 4 + Math.sqrt(rng()) * 65;
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;
      if (this.distanceToPolyline(x, z, MAIN_ROAD_POINTS) < 3.6) continue;
      let onTrack = false;
      for (const track of ALL_TRACKS) if (this.distanceToPolyline(x, z, track) < 2.3) onTrack = true;
      if (onTrack) continue;
      if (x > -38 && x < -19 && z > 1 && z < 16) continue;
      if (x > 21 && x < 36 && z > 13 && z < 23) continue;
      const sx = 0.7 + rng() * 0.75;
      const sy = 0.48 + rng() * 0.78;
      dummy.position.set(x, terrainHeight(x, z) + 0.23 * sy, z);
      dummy.rotation.set((rng() - 0.5) * 0.24, rng() * TAU, (rng() - 0.5) * 0.2);
      dummy.scale.set(sx, sy, sx);
      dummy.updateMatrix();
      grassMesh.setMatrixAt(placed, dummy.matrix);
      grassMesh.setColorAt(placed, new THREE.Color(grassColors[Math.floor(rng() * grassColors.length)]));
      placed += 1;
    }
    grassMesh.count = placed;
    grassMesh.instanceMatrix.needsUpdate = true;
    grassMesh.instanceColor.needsUpdate = true;
    this.root.add(grassMesh);

    // Bushes
    const bushDefs = [
      { geo: new THREE.IcosahedronGeometry(1, 1), mat: new THREE.MeshStandardMaterial({ color: 0x455d41, roughness: 1, flatShading: true }) },
      { geo: new THREE.IcosahedronGeometry(1, 1), mat: new THREE.MeshStandardMaterial({ color: 0x5c6e48, roughness: 1, flatShading: true }) },
    ];
    const bushCounts = [22, 18];
    bushCounts.forEach((target, variant) => {
      const mesh = new THREE.InstancedMesh(bushDefs[variant].geo, bushDefs[variant].mat, target);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      let n = 0;
      let t = 0;
      while (n < target && t < 2000) {
        t += 1;
        const angle = rng() * TAU;
        const radius = 10 + rng() * 58;
        const x = Math.cos(angle) * radius;
        const z = Math.sin(angle) * radius;
        if (this.vegetationExclusion(x, z, -0.7)) continue;
        if (this.circleOverlapsAny(x, z, 0.65)) continue;
        const s = 0.55 + rng() * 0.85;
        dummy.position.set(x, terrainHeight(x, z) + s * 0.36, z);
        dummy.rotation.set(0, rng() * TAU, 0);
        dummy.scale.set(s * (0.9 + rng() * 0.5), s * (0.56 + rng() * 0.25), s * (0.9 + rng() * 0.45));
        dummy.updateMatrix();
        mesh.setMatrixAt(n, dummy.matrix);
        n += 1;
      }
      mesh.count = n;
      mesh.instanceMatrix.needsUpdate = true;
      this.root.add(mesh);
    });

    // Scattered boulders, used as readable landmarks and cover
    const rockGeo = new THREE.DodecahedronGeometry(1, 0);
    const rockMesh = new THREE.InstancedMesh(rockGeo, M.rock, 30);
    rockMesh.castShadow = true;
    rockMesh.receiveShadow = true;
    let rockCount = 0;
    let rockTries = 0;
    while (rockCount < 30 && rockTries < 3000) {
      rockTries += 1;
      const angle = rng() * TAU;
      const radius = 16 + rng() * 53;
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;
      if (this.vegetationExclusion(x, z, -0.6)) continue;
      if (this.circleOverlapsAny(x, z, 1.1)) continue;
      const s = 0.34 + rng() * 0.74;
      const sy = s * (0.55 + rng() * 0.4);
      dummy.position.set(x, terrainHeight(x, z) + sy * 0.34, z);
      dummy.rotation.set(rng() * 0.6, rng() * TAU, rng() * 0.4);
      dummy.scale.set(s * (0.8 + rng() * 0.45), sy, s * (0.8 + rng() * 0.45));
      dummy.updateMatrix();
      rockMesh.setMatrixAt(rockCount, dummy.matrix);
      if (s > 0.5) this.addCollider(x, z, s * 0.6, s * 0.58, 0, sy * 0.92, 0, { kind: 'rock' });
      rockCount += 1;
    }
    rockMesh.count = rockCount;
    rockMesh.instanceMatrix.needsUpdate = true;
    this.root.add(rockMesh);
  }

  buildZone() {
    const geometry = new THREE.CylinderGeometry(1, 1, 1, 128, 1, true);
    this.zoneMaterial = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uColor: { value: new THREE.Color(0x32a9ff) },
        uOpacity: { value: 1 },
      },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform vec3 uColor;
        uniform float uOpacity;
        varying vec2 vUv;
        void main() {
          float wave = sin(vUv.y * 170.0 - uTime * 2.6 + sin(vUv.x * 110.0) * 1.5) * 0.5 + 0.5;
          float streak = pow(max(0.0, sin(vUv.x * 380.0 + vUv.y * 14.0 + uTime * 0.3)), 12.0);
          float topFade = 1.0 - smoothstep(0.7, 1.0, vUv.y);
          float baseGlow = pow(1.0 - vUv.y, 4.0) * 0.11;
          float alpha = (0.038 + wave * 0.036 + streak * 0.042 + baseGlow) * topFade * uOpacity;
          vec3 color = uColor * (0.78 + wave * 0.26 + streak * 0.55);
          gl_FragColor = vec4(color, alpha);
        }
      `,
    });
    this.zoneMesh = new THREE.Mesh(geometry, this.zoneMaterial);
    this.zoneMesh.scale.set(64, 48, 64);
    this.zoneMesh.position.set(0, 24, 0);
    this.zoneMesh.frustumCulled = false;
    this.zoneMesh.renderOrder = 4;
    this.root.add(this.zoneMesh);
    const ringMat = new THREE.MeshBasicMaterial({ color: 0x58c5ff, transparent: true, opacity: 0.62, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    this.zoneRing = new THREE.Mesh(new THREE.TorusGeometry(1, 0.012, 6, 140), ringMat);
    this.zoneRing.rotation.x = -Math.PI / 2;
    this.zoneRing.scale.set(64, 64, 1);
    this.zoneRing.position.y = 0.055;
    this.zoneRing.renderOrder = 3;
    this.root.add(this.zoneRing);
    this.setZone(0, 0, 64);
  }

  setZone(cx, cz, radius) {
    if (!this.zoneMesh) return;
    this.zoneMesh.scale.set(radius, 48, radius);
    this.zoneMesh.position.set(cx, 24, cz);
    this.zoneRing.scale.set(radius, radius, 1);
    this.zoneRing.position.set(cx, 0.055, cz);
  }

  buildMinimap() {
    const size = 512;
    const map = makeCanvas(size, size);
    const ctx = map.getContext('2d');
    const sourceSize = (MAP_EXTENT * 2 / WORLD_SIZE) * this.terrainCanvas.width;
    const sourceOffset = ((WORLD_SIZE / 2 - MAP_EXTENT) / WORLD_SIZE) * this.terrainCanvas.width;
    ctx.drawImage(this.terrainCanvas, sourceOffset, sourceOffset, sourceSize, sourceSize, 0, 0, size, size);
    const w2m = (value) => ((value + MAP_EXTENT) / (MAP_EXTENT * 2)) * size;
    ctx.save();
    // Major structures stamped onto the map as simplified footprints
    ctx.fillStyle = 'rgba(25,31,29,0.8)';
    ctx.strokeStyle = 'rgba(242,226,190,0.35)';
    ctx.lineWidth = 1.5;
    const footprint = (x, z, w, d, rot = 0) => {
      ctx.save();
      ctx.translate(w2m(x), w2m(z));
      ctx.rotate(-rot);
      ctx.fillRect((-w / 2 / (MAP_EXTENT * 2)) * size, (-d / 2 / (MAP_EXTENT * 2)) * size, (w / (MAP_EXTENT * 2)) * size, (d / (MAP_EXTENT * 2)) * size);
      ctx.strokeRect((-w / 2 / (MAP_EXTENT * 2)) * size, (-d / 2 / (MAP_EXTENT * 2)) * size, (w / (MAP_EXTENT * 2)) * size, (d / (MAP_EXTENT * 2)) * size);
      ctx.restore();
    };
    footprint(0, -32.5, 17, 10);
    footprint(-29, 8, 16, 14);
    footprint(28.5, 8, 11, 8);
    footprint(28.5, 18, 15.8, 8.8);
    footprint(24.8, -12, 6.4, 2.55, 0.03);
    footprint(24.8, -12, 6.4, 2.55, 0.03);
    footprint(31.3, -17, 6.4, 2.55, 1.14);
    footprint(21.6, 26.2, 6.4, 2.55, 0.18);
    footprint(30.9, 29.7, 6.4, 2.55, -0.36);
    footprint(34.4, -25.2, 6.4, 2.55, 1.5);
    footprint(-33, 38.2, 4.4, 4.4);
    footprint(-25.0, 30.2, 7.6, 0.6, 0.12);
    // Faint grid lines and border ticks
    ctx.strokeStyle = 'rgba(235,236,214,0.08)';
    ctx.lineWidth = 1;
    for (let i = 1; i < 6; i += 1) {
      ctx.beginPath();
      ctx.moveTo((i / 6) * size, 0);
      ctx.lineTo((i / 6) * size, size);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, (i / 6) * size);
      ctx.lineTo(size, (i / 6) * size);
      ctx.stroke();
    }
    ctx.restore();
    this.mapCanvas = map;
  }

  update(dt, time, effects) {
    this.time = time;
    if (this.zoneMaterial) this.zoneMaterial.uniforms.uTime.value = time;
    if (this.clouds) this.clouds.rotation.y += dt * 0.0025;
    if (this.apartmentBeacon) this.apartmentBeacon.material.color.setHex(Math.sin(time * 2.0) > 0.5 ? 0xff5b3a : 0x5b1c13);
    if (this.mastBeacon) this.mastBeacon.visible = Math.sin(time * 2.4) > -0.15;
    for (const item of this.loot) {
      if (item.taken) continue;
      item.marker.position.y = item.markerBaseY + Math.sin(time * 2.2 + item.phase) * 0.075;
      item.marker.rotation.y += dt * (item.isAirdrop ? 0.9 : 1.4);
      if (!item.isAirdrop) item.ring.rotation.z += dt * 0.4;
    }
    if (effects && this.airdropLoot && !this.airdropLoot.taken) {
      this.smokeAccum += dt;
      const interval = 0.07;
      while (this.smokeAccum > interval) {
        this.smokeAccum -= interval;
        for (let i = 0; i < 2; i += 1) {
          const pos = this.smokeSources[i % this.smokeSources.length].clone();
          pos.x += (Math.random() - 0.5) * 0.55;
          pos.y += Math.random() * 0.2;
          pos.z += (Math.random() - 0.5) * 0.55;
          effects.spawnPuff({
            position: pos,
            velocity: new THREE.Vector3((Math.random() - 0.5) * 0.65 + 0.25, 2.0 + Math.random() * 1.15, (Math.random() - 0.5) * 0.65 - 0.17),
            color: i === 0 && Math.random() > 0.35 ? 0xf26042 : 0xd2462e,
            startSize: 0.45 + Math.random() * 0.3,
            endSize: 3.25 + Math.random() * 2.2,
            life: 2.8 + Math.random() * 1.15,
            opacity: 0.43 + Math.random() * 0.17,
            gravity: -0.22,
            drag: 0.19,
            spin: 0.45,
          });
        }
      }
    }
    if (this.openedAirdrop && this.airdropLid) {
      this.airdropLid.rotation.x = lerp(this.airdropLid.rotation.x, -1.08, 1 - Math.exp(-6 * dt));
    }
  }

  /**
   * Transform a world point into a rotated box's local frame.
   */
  _toLocal(x, z, collider) {
    const dx = x - collider.x;
    const dz = z - collider.z;
    if (!collider.rot) return [dx, dz];
    const cs = Math.cos(collider.rot);
    const sn = Math.sin(collider.rot);
    return [dx * cs - dz * sn, dx * sn + dz * cs];
  }

  circleOverlapsCollider(x, z, radius, collider) {
    const [lx, lz] = this._toLocal(x, z, collider);
    const qx = clamp(lx, -collider.hx, collider.hx);
    const qz = clamp(lz, -collider.hz, collider.hz);
    const dx = lx - qx;
    const dz = lz - qz;
    return dx * dx + dz * dz < radius * radius;
  }

  circleOverlapsAny(x, z, radius) {
    for (const collider of this.colliders) {
      if (collider.rayBlock === false) continue;
      if (this.circleOverlapsCollider(x, z, radius, collider)) return true;
    }
    return false;
  }

  collidesCircle(x, z, radius, feetY, height = 1.8, step = STEP_HEIGHT) {
    for (const collider of this.colliders) {
      if (collider.top <= feetY + step + 0.0001) continue;
      if (collider.base >= feetY + height - 0.025) continue;
      if (this.circleOverlapsCollider(x, z, radius, collider)) return true;
    }
    return false;
  }

  moveCircle(x, z, dx, dz, radius, feetY, height = 1.8, step = STEP_HEIGHT) {
    const distance = Math.hypot(dx, dz);
    const steps = Math.max(1, Math.ceil(distance / Math.max(0.08, radius * 0.5)));
    const sx = dx / steps;
    const sz = dz / steps;
    for (let i = 0; i < steps; i += 1) {
      const nx = x + sx;
      if (!this.collidesCircle(nx, z, radius, feetY, height, step)) x = nx;
      const nz = z + sz;
      if (!this.collidesCircle(x, nz, radius, feetY, height, step)) z = nz;
    }
    const radial = Math.hypot(x, z);
    const limit = ARENA_RADIUS - radius;
    if (radial > limit) {
      x *= limit / radial;
      z *= limit / radial;
    }
    return [x, z];
  }

  supportHeight(x, z, radius, maxTop) {
    let highest = terrainHeight(x, z);
    for (const collider of this.colliders) {
      if (collider.noStand) continue;
      if (collider.top > maxTop + 0.0001) continue;
      if (collider.top <= highest) continue;
      if (this.circleOverlapsCollider(x, z, radius * 0.82, collider)) highest = collider.top;
    }
    return highest;
  }

  /**
   * Fast ray intersection against all gameplay colliders plus the local ground
   * plane. Returns the nearest hit or Infinity when entirely unobstructed.
   */
  raycastWorld(origin, direction, maxDistance = 200) {
    let best = maxDistance;
    let hit = null;
    for (const c of this.colliders) {
      if (!c.rayBlock) continue;
      let ox;
      let oz;
      let dx;
      let dz;
      if (!c.rot) {
        ox = origin.x - c.x;
        oz = origin.z - c.z;
        dx = direction.x;
        dz = direction.z;
      } else {
        const cs = Math.cos(c.rot);
        const sn = Math.sin(c.rot);
        const rx = origin.x - c.x;
        const rz = origin.z - c.z;
        ox = rx * cs - rz * sn;
        oz = rx * sn + rz * cs;
        dx = direction.x * cs - direction.z * sn;
        dz = direction.x * sn + direction.z * cs;
      }
      let tmin = 0;
      let tmax = best;
      // X slab
      if (Math.abs(dx) < 1e-7) {
        if (ox < -c.hx || ox > c.hx) continue;
      } else {
        let t1 = (-c.hx - ox) / dx;
        let t2 = (c.hx - ox) / dx;
        if (t1 > t2) [t1, t2] = [t2, t1];
        if (t1 > tmin) tmin = t1;
        if (t2 < tmax) tmax = t2;
        if (tmin > tmax) continue;
      }
      // Z slab
      if (Math.abs(dz) < 1e-7) {
        if (oz < -c.hz || oz > c.hz) continue;
      } else {
        let t1 = (-c.hz - oz) / dz;
        let t2 = (c.hz - oz) / dz;
        if (t1 > t2) [t1, t2] = [t2, t1];
        if (t1 > tmin) tmin = t1;
        if (t2 < tmax) tmax = t2;
        if (tmin > tmax) continue;
      }
      // Y slab
      if (Math.abs(direction.y) < 1e-7) {
        if (origin.y < c.base || origin.y > c.top) continue;
      } else {
        let t1 = (c.base - origin.y) / direction.y;
        let t2 = (c.top - origin.y) / direction.y;
        if (t1 > t2) [t1, t2] = [t2, t1];
        if (t1 > tmin) tmin = t1;
        if (t2 < tmax) tmax = t2;
        if (tmin > tmax) continue;
      }
      if (tmin > 0.005 && tmin < best) {
        best = tmin;
        hit = { t: tmin, collider: c, ground: false };
      }
    }
    if (direction.y < -1e-5) {
      const t = -origin.y / direction.y;
      if (t > 0.005 && t < best) {
        best = t;
        hit = { t, collider: null, ground: true };
      }
    }
    return hit || { t: Infinity, collider: null, ground: false };
  }

  hasLineOfSight(from, to) {
    const delta = to.clone().sub(from);
    const distance = delta.length();
    if (distance < 0.001) return true;
    delta.multiplyScalar(1 / distance);
    const hit = this.raycastWorld(from, delta, distance);
    return hit.t >= distance - 0.18;
  }

  nearestLoot(position, maxDistance = 3.1) {
    let nearest = null;
    let best = maxDistance;
    for (const item of this.loot) {
      if (item.taken) continue;
      const height = item.type === 'weapon_m24' ? 1.1 : item.y + (item.type === 'armor_2' ? 0.25 : 0.12);
      const distance = Math.hypot(position.x - item.x, (position.y - 0.1) - height, position.z - item.z);
      if (distance < best) {
        best = distance;
        nearest = item;
      }
    }
    return nearest;
  }

  applyQuality(level) {
    if (!this.renderer) return;
    const high = level === 'high';
    const low = level === 'low';
    this.sunLight.castShadow = !low;
    const size = high ? 2048 : 1024;
    if (this.sunLight.shadow && this.sunLight.shadow.mapSize.x !== size) {
      this.sunLight.shadow.mapSize.set(size, size);
      if (this.sunLight.shadow.map) {
        this.sunLight.shadow.map.dispose();
        this.sunLight.shadow.map = null;
      }
    }
    this.renderer.shadowMap.needsUpdate = true;
  }
}
