import * as THREE from '../vendor/three.module.min.js';
import { clamp, damp, lerp, makeCanvas } from './utils.js';

/**
 * Weapon tuning. Times are seconds, angles are radians, damages are per pellet.
 */
export const WEAPON_DEFS = {
  ar7: {
    id: 'ar7',
    name: 'AR-7 突击步枪',
    shortName: 'AR-7',
    type: '突击步枪',
    ammoLabel: '5.56 mm',
    auto: true,
    fireRate: 0.098,
    damage: 27,
    headMultiplier: 2.05,
    magSize: 30,
    reserveMax: 210,
    reloadTime: 1.85,
    range: 130,
    hipFov: 76,
    adsFov: 52,
    baseSpread: 0.005,
    moveSpread: 0.019,
    adsSpread: 0.0016,
    recoilPitch: 0.0092,
    recoilYaw: 0.0048,
    tracerColor: 0xffc36a,
    scoped: false,
    hipPos: [0.255, -0.225, -0.56],
    hipRot: [0.018, 0.035, 0.018],
    adsPos: [0, -0.222, -0.335],
    adsRot: [0, 0, 0],
  },
  p1911: {
    id: 'p1911',
    name: 'P1911 手枪',
    shortName: 'P1911',
    type: '手枪',
    ammoLabel: '.45 ACP',
    auto: false,
    fireRate: 0.19,
    damage: 25,
    headMultiplier: 1.85,
    magSize: 7,
    reserveMax: 70,
    reloadTime: 1.35,
    range: 80,
    hipFov: 76,
    adsFov: 62,
    baseSpread: 0.008,
    moveSpread: 0.018,
    adsSpread: 0.0032,
    recoilPitch: 0.021,
    recoilYaw: 0.007,
    tracerColor: 0xffd080,
    scoped: false,
    hipPos: [0.23, -0.235, -0.52],
    hipRot: [0.025, 0.04, -0.022],
    adsPos: [0, -0.118, -0.39],
    adsRot: [0, 0, 0],
  },
  m24: {
    id: 'm24',
    name: 'M24 精确射手步枪',
    shortName: 'M24',
    type: '精确射手步枪',
    ammoLabel: '7.62 mm',
    auto: false,
    fireRate: 0.82,
    damage: 78,
    headMultiplier: 2.2,
    magSize: 5,
    reserveMax: 35,
    reloadTime: 2.45,
    range: 180,
    hipFov: 76,
    adsFov: 23,
    baseSpread: 0.012,
    moveSpread: 0.035,
    adsSpread: 0.00025,
    recoilPitch: 0.038,
    recoilYaw: 0.009,
    tracerColor: 0xffe1a1,
    scoped: true,
    hipPos: [0.265, -0.24, -0.58],
    hipRot: [0.028, 0.052, 0.026],
    adsPos: [0, -0.187, -0.32],
    adsRot: [0, 0, 0],
  },
};

function makeFlashTexture() {
  const canvas = makeCanvas(128, 128);
  const ctx = canvas.getContext('2d');
  ctx.translate(64, 64);
  const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, 62);
  glow.addColorStop(0, 'rgba(255,255,235,1)');
  glow.addColorStop(0.18, 'rgba(255,225,154,0.98)');
  glow.addColorStop(0.42, 'rgba(255,139,48,0.7)');
  glow.addColorStop(1, 'rgba(255,90,20,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(-64, -64, 128, 128);
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 9; i += 1) {
    ctx.save();
    ctx.rotate((i / 9) * Math.PI * 2 + (i % 2) * 0.17);
    const length = i % 2 ? 52 : 61;
    const width = i % 2 ? 5 : 8;
    const ray = ctx.createLinearGradient(0, 0, length, 0);
    ray.addColorStop(0, 'rgba(255,250,220,0.95)');
    ray.addColorStop(0.45, 'rgba(255,180,75,0.7)');
    ray.addColorStop(1, 'rgba(255,110,30,0)');
    ctx.fillStyle = ray;
    ctx.beginPath();
    ctx.moveTo(0, -width);
    ctx.lineTo(length, 0);
    ctx.lineTo(0, width);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function createMaterials() {
  return {
    gunmetal: new THREE.MeshStandardMaterial({ color: 0x515b62, metalness: 0.32, roughness: 0.42 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x252b2e, metalness: 0.24, roughness: 0.52 }),
    polymer: new THREE.MeshStandardMaterial({ color: 0x4d5549, metalness: 0.06, roughness: 0.78 }),
    polymerLight: new THREE.MeshStandardMaterial({ color: 0x68705f, metalness: 0.04, roughness: 0.8 }),
    stock: new THREE.MeshStandardMaterial({ color: 0x3a4339, metalness: 0.05, roughness: 0.84 }),
    tan: new THREE.MeshStandardMaterial({ color: 0xac9873, metalness: 0.05, roughness: 0.76 }),
    tanDark: new THREE.MeshStandardMaterial({ color: 0x79664d, metalness: 0.08, roughness: 0.74 }),
    steel: new THREE.MeshStandardMaterial({ color: 0xb9bcb6, metalness: 0.46, roughness: 0.32 }),
    wood: new THREE.MeshStandardMaterial({ color: 0x805a3a, metalness: 0.02, roughness: 0.7 }),
    rubber: new THREE.MeshStandardMaterial({ color: 0x272b2c, metalness: 0.02, roughness: 0.93 }),
    lens: new THREE.MeshStandardMaterial({ color: 0x164654, metalness: 0.45, roughness: 0.12, transparent: true, opacity: 0.42, emissive: 0x44bfe0, emissiveIntensity: 0.35, depthWrite: false }),
    optic: new THREE.MeshStandardMaterial({ color: 0x0e2029, metalness: 0.6, roughness: 0.16, emissive: 0x174a5e, emissiveIntensity: 0.6 }),
    dot: new THREE.MeshBasicMaterial({ color: 0xff4c32, toneMapped: false }),
    brass: new THREE.MeshStandardMaterial({ color: 0xc9a456, metalness: 0.58, roughness: 0.3 }),
  };
}

function buildAR7(M, flashTexture) {
  const g = new THREE.Group();
  const add = (geometry, material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.rotation.set(rx, ry, rz);
    g.add(mesh);
    return mesh;
  };
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  const cyl = (rt, rb, h, seg = 12) => new THREE.CylinderGeometry(rt, rb, h, seg);
  // Receiver, upper and rails
  add(box(0.128, 0.12, 0.46), M.gunmetal, 0, 0.015, -0.17);
  add(box(0.112, 0.075, 0.43), M.dark, 0, 0.094, -0.205);
  add(box(0.06, 0.026, 0.46), M.gunmetal, 0, 0.146, -0.21);
  for (let i = 0; i < 11; i += 1) add(box(0.066, 0.014, 0.02), M.dark, 0, 0.166, -0.02 - i * 0.037);
  // Handguard, barrel and muzzle device
  add(box(0.122, 0.112, 0.35), M.tan, 0, 0.035, -0.52);
  add(box(0.128, 0.042, 0.3), M.tanDark, 0, 0.002, -0.515);
  for (let i = 0; i < 5; i += 1) {
    add(box(0.008, 0.036, 0.047), M.dark, 0.064, 0.046, -0.405 - i * 0.058);
    add(box(0.008, 0.036, 0.047), M.dark, -0.064, 0.046, -0.405 - i * 0.058);
  }
  add(cyl(0.018, 0.018, 0.49, 12), M.steel, 0, 0.043, -0.89, Math.PI / 2);
  add(cyl(0.034, 0.03, 0.105, 8), M.dark, 0, 0.043, -1.145, Math.PI / 2);
  add(box(0.055, 0.07, 0.07), M.gunmetal, 0, 0.062, -0.73);
  // Angled foregrip and hand stop
  add(box(0.055, 0.145, 0.068), M.polymer, 0, -0.07, -0.5, -0.27);
  add(box(0.06, 0.036, 0.09), M.polymer, 0, -0.14, -0.52, -0.15);
  add(box(0.064, 0.05, 0.075), M.gunmetal, 0, -0.03, -0.75);
  // Stock
  add(cyl(0.03, 0.03, 0.25, 12), M.dark, 0, 0.04, 0.165, Math.PI / 2);
  add(box(0.084, 0.12, 0.28), M.polymer, 0, 0.005, 0.34);
  add(box(0.072, 0.044, 0.205), M.stock, 0, 0.073, 0.285, -0.03);
  add(box(0.098, 0.205, 0.052), M.rubber, 0, -0.045, 0.495, 0.08);
  add(box(0.1, 0.034, 0.07), M.polymerLight, 0, -0.018, 0.38);
  // Pistol grip and trigger group
  add(box(0.074, 0.18, 0.085), M.polymer, 0, -0.145, 0.055, -0.25);
  add(box(0.079, 0.025, 0.1), M.rubber, 0, -0.221, 0.081, -0.25);
  add(box(0.03, 0.022, 0.115), M.dark, 0, -0.062, -0.018);
  add(box(0.015, 0.057, 0.016), M.steel, 0, -0.084, -0.027, -0.3);
  add(box(0.01, 0.012, 0.18), M.steel, 0.068, 0.052, -0.16);
  add(box(0.02, 0.024, 0.043), M.gunmetal, 0.078, 0.041, -0.08);
  // Curved magazine
  add(box(0.086, 0.19, 0.118), M.dark, 0, -0.15, -0.13, 0.1);
  add(box(0.078, 0.105, 0.108), M.gunmetal, 0, -0.275, -0.163, 0.26);
  add(box(0.086, 0.028, 0.116), M.rubber, 0, -0.23, -0.168, 0.2);
  add(box(0.092, 0.018, 0.124), M.dark, 0, -0.052, -0.135, 0.05);
  // Holographic sight
  add(box(0.086, 0.03, 0.1), M.dark, 0, 0.181, -0.055);
  add(box(0.018, 0.084, 0.048), M.gunmetal, -0.042, 0.227, -0.063);
  add(box(0.018, 0.084, 0.048), M.gunmetal, 0.042, 0.227, -0.063);
  add(box(0.1, 0.018, 0.052), M.gunmetal, 0, 0.273, -0.063);
  add(box(0.016, 0.048, 0.015), M.gunmetal, 0, 0.205, -0.064);
  add(box(0.064, 0.07, 0.003), M.lens, 0, 0.226, -0.087);
  add(new THREE.SphereGeometry(0.0042, 8, 8), M.dot, 0, 0.222, -0.092);
  // Front and rear iron sights
  add(box(0.023, 0.08, 0.028), M.dark, 0, 0.1, -0.665);
  add(box(0.012, 0.032, 0.018), M.gunmetal, 0, 0.146, -0.665);
  add(box(0.04, 0.024, 0.022), M.dark, 0, 0.157, 0.045);
  // Sling loops
  add(new THREE.TorusGeometry(0.025, 0.007, 6, 12), M.steel, 0.07, -0.01, -0.72, 0, Math.PI / 2);
  add(new THREE.TorusGeometry(0.022, 0.006, 6, 12), M.steel, -0.068, 0.028, 0.02, 0, Math.PI / 2);
  return g;
}

function buildP1911(M) {
  const g = new THREE.Group();
  const add = (geometry, material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.rotation.set(rx, ry, rz);
    g.add(mesh);
    return mesh;
  };
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  const cyl = (rt, rb, h, seg = 12) => new THREE.CylinderGeometry(rt, rb, h, seg);
  add(box(0.056, 0.072, 0.28), M.gunmetal, 0, 0.052, -0.265);
  add(box(0.061, 0.026, 0.265), M.steel, 0, 0.092, -0.27);
  add(box(0.057, 0.025, 0.065), M.dark, 0, 0.058, -0.105);
  add(cyl(0.015, 0.015, 0.092, 10), M.dark, 0, 0.05, -0.437, Math.PI / 2);
  add(cyl(0.021, 0.021, 0.03, 10), M.gunmetal, 0, 0.05, -0.482, Math.PI / 2);
  add(box(0.052, 0.05, 0.21), M.polymer, 0, -0.012, -0.255);
  add(box(0.049, 0.1, 0.09), M.dark, 0, -0.095, -0.16, -0.18);
  add(box(0.076, 0.18, 0.102), M.wood, 0, -0.158, -0.125, -0.22);
  add(box(0.084, 0.052, 0.11), M.tanDark, 0, -0.18, -0.102, -0.22);
  add(box(0.071, 0.022, 0.113), M.rubber, 0, -0.245, -0.08, -0.22);
  add(box(0.011, 0.012, 0.15), M.steel, 0.012, 0.034, -0.245);
  add(box(0.018, 0.02, 0.025), M.steel, 0.023, 0.026, -0.32);
  for (let i = 0; i < 5; i += 1) add(box(0.059, 0.036, 0.012), M.dark, 0, 0.059, -0.175 - i * 0.032);
  add(box(0.019, 0.019, 0.025), M.gunmetal, 0, 0.108, -0.42);
  add(box(0.037, 0.018, 0.022), M.gunmetal, 0, 0.111, -0.145);
  add(box(0.015, 0.024, 0.018), M.dark, 0, 0.125, -0.145);
  add(box(0.034, 0.014, 0.038), M.steel, 0, 0.081, -0.135);
  add(new THREE.TorusGeometry(0.037, 0.008, 6, 14, Math.PI * 1.35), M.dark, 0, -0.064, -0.2, 0, Math.PI / 2, -1.8);
  add(cyl(0.011, 0.011, 0.06, 8), M.steel, 0, 0.028, -0.06, Math.PI / 2);
  return g;
}

function buildM24(M) {
  const g = new THREE.Group();
  const add = (geometry, material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.rotation.set(rx, ry, rz);
    g.add(mesh);
    return mesh;
  };
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  const cyl = (rt, rb, h, seg = 14) => new THREE.CylinderGeometry(rt, rb, h, seg);
  // Long barrelled action
  add(cyl(0.023, 0.026, 0.79, 14), M.gunmetal, 0, 0.055, -0.79, Math.PI / 2);
  add(cyl(0.035, 0.028, 0.085, 10), M.dark, 0, 0.055, -1.205, Math.PI / 2);
  add(box(0.094, 0.09, 0.32), M.gunmetal, 0, 0.052, -0.25);
  add(box(0.08, 0.08, 0.34), M.dark, 0, 0.055, -0.54);
  // Stock and fore-end
  add(box(0.097, 0.115, 0.59), M.polymer, 0, 0.012, -0.545);
  add(box(0.108, 0.088, 0.5), M.polymerLight, 0, -0.032, -0.46, -0.012);
  add(box(0.115, 0.165, 0.4), M.polymer, 0, -0.025, 0.1);
  add(box(0.115, 0.2, 0.16), M.polymer, 0, -0.06, 0.35);
  add(box(0.126, 0.07, 0.31), M.tanDark, 0, 0.065, 0.235);
  add(box(0.13, 0.23, 0.055), M.rubber, 0, -0.06, 0.47);
  add(box(0.085, 0.028, 0.28), M.rubber, 0, 0.106, 0.2);
  add(box(0.076, 0.13, 0.085), M.dark, 0, -0.16, 0.03, -0.26);
  add(box(0.091, 0.035, 0.07), M.dark, 0, -0.208, -0.008, -0.1);
  add(box(0.054, 0.085, 0.115), M.gunmetal, 0, -0.085, -0.09);
  add(box(0.05, 0.025, 0.083), M.dark, 0, -0.135, -0.098);
  add(box(0.034, 0.026, 0.09), M.steel, 0, -0.076, -0.025);
  add(new THREE.TorusGeometry(0.035, 0.007, 6, 12, Math.PI * 1.4), M.gunmetal, 0, -0.039, -0.046, 0, Math.PI / 2, -1.8);
  // Bolt assembly
  add(cyl(0.018, 0.018, 0.135, 10), M.steel, 0.075, 0.065, 0.04, 0, 0, Math.PI / 2);
  add(new THREE.SphereGeometry(0.028, 12, 10), M.gunmetal, 0.15, 0.05, 0.04);
  add(cyl(0.03, 0.03, 0.035, 12), M.steel, 0.025, 0.052, -0.07, Math.PI / 2);
  // Scope, rings and large objective
  add(cyl(0.043, 0.043, 0.36, 18), M.dark, 0, 0.187, -0.105, Math.PI / 2);
  add(cyl(0.068, 0.047, 0.16, 18), M.gunmetal, 0, 0.187, -0.31, Math.PI / 2);
  add(cyl(0.052, 0.043, 0.13, 18), M.gunmetal, 0, 0.187, 0.11, Math.PI / 2);
  add(cyl(0.074, 0.074, 0.025, 18), M.rubber, 0, 0.187, -0.396, Math.PI / 2);
  add(cyl(0.058, 0.058, 0.03, 18), M.rubber, 0, 0.187, 0.184, Math.PI / 2);
  add(cyl(0.061, 0.061, 0.006, 18), M.optic, 0, 0.187, -0.413, Math.PI / 2);
  add(cyl(0.049, 0.049, 0.006, 18), M.optic, 0, 0.187, 0.202, Math.PI / 2);
  add(box(0.035, 0.068, 0.047), M.gunmetal, 0, 0.133, -0.23);
  add(box(0.035, 0.068, 0.047), M.gunmetal, 0, 0.133, 0.035);
  add(cyl(0.024, 0.024, 0.046, 12), M.gunmetal, 0, 0.246, -0.085);
  add(cyl(0.021, 0.021, 0.038, 12), M.gunmetal, 0.057, 0.187, -0.085, 0, 0, Math.PI / 2);
  add(cyl(0.018, 0.018, 0.034, 12), M.gunmetal, -0.056, 0.187, -0.085, 0, 0, Math.PI / 2);
  // Folded bipod and front sight
  add(box(0.014, 0.16, 0.022), M.dark, -0.065, -0.025, -0.81, -0.15, 0, 0.1);
  add(box(0.014, 0.16, 0.022), M.dark, 0.065, -0.025, -0.81, -0.15, 0, -0.1);
  add(box(0.03, 0.027, 0.046), M.dark, 0, 0.103, -0.62);
  add(box(0.017, 0.037, 0.024), M.dark, 0, 0.135, -0.62);
  return g;
}

function addMuzzleFlash(group, position, texture, scale = 0.2) {
  const material = new THREE.SpriteMaterial({
    map: texture,
    color: 0xffe4b5,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });
  const sprite = new THREE.Sprite(material);
  sprite.position.set(position[0], position[1], position[2]);
  sprite.scale.setScalar(scale);
  sprite.visible = false;
  group.add(sprite);
  group.userData.flash = sprite;
  group.userData.flashScale = scale;
}

/**
 * First-person weapon renderer and animation rig.
 */
export class WeaponSystem {
  constructor() {
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(66, 1, 0.01, 12);
    this.scene.add(this.camera);
    this.rig = new THREE.Group();
    this.camera.add(this.rig);

    this.scene.add(new THREE.AmbientLight(0xfff3e5, 1.15));
    const key = new THREE.DirectionalLight(0xffe5c8, 2.7);
    key.position.set(-1.8, 2.8, 1.6);
    this.scene.add(key);
    const rim = new THREE.DirectionalLight(0xb0d4ff, 1.35);
    rim.position.set(2.5, 0.4, -1.2);
    this.scene.add(rim);
    const bounce = new THREE.PointLight(0xffc28f, 0.7, 5, 2);
    bounce.position.set(0.4, -0.5, 0.2);
    this.scene.add(bounce);

    const M = createMaterials();
    const flashTexture = makeFlashTexture();
    this.models = {};
    this.models.ar7 = buildAR7(M, flashTexture);
    addMuzzleFlash(this.models.ar7, [0, 0.045, -1.205], flashTexture, 0.24);
    this.models.p1911 = buildP1911(M, flashTexture);
    addMuzzleFlash(this.models.p1911, [0, 0.05, -0.52], flashTexture, 0.16);
    this.models.m24 = buildM24(M, flashTexture);
    addMuzzleFlash(this.models.m24, [0, 0.055, -1.28], flashTexture, 0.27);
    for (const model of Object.values(this.models)) {
      model.visible = false;
      this.rig.add(model);
    }

    this.currentId = null;
    this.pendingId = null;
    this.ads = 0;
    this.switchTimer = 0;
    this.switchDuration = 0.36;
    this.reloadTimer = 0;
    this.reloadDuration = 1.8;
    this.flashTimer = 0;
    this.kick = 0;
    this.kickStrength = 0.75;
    this.swayX = 0;
    this.swayY = 0;
    this.bobPhase = 0;
    this.time = 0;
    this.scopedHidden = false;
  }

  resize(aspect) {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  equipNow(id) {
    for (const [key, model] of Object.entries(this.models)) {
      model.visible = key === id;
      if (model.visible) {
        model.userData.flash.visible = false;
        model.userData.flash.material.opacity = 0;
      }
    }
    this.currentId = id;
    this.pendingId = null;
    this.switchTimer = 0;
    this.kick = 0;
    this.flashTimer = 0;
  }

  startSwitch(id) {
    if (id === this.currentId) return;
    this.pendingId = id;
    this.switchTimer = this.switchDuration;
    this.reloadTimer = 0;
    this.flashTimer = 0;
  }

  startReload(duration) {
    this.cancelReload();
    this.reloadTimer = duration;
    this.reloadDuration = duration;
  }

  cancelReload() {
    this.reloadTimer = 0;
  }

  get isReloading() {
    return this.reloadTimer > 0;
  }

  get isSwitching() {
    return this.switchTimer > 0;
  }

  get reloadProgress() {
    if (this.reloadTimer <= 0) return 0;
    return 1 - this.reloadTimer / this.reloadDuration;
  }

  fire(id) {
    const model = this.models[id];
    if (!model) return;
    const flash = model.userData.flash;
    this.flashTimer = id === 'm24' ? 0.075 : 0.048;
    flash.visible = true;
    flash.material.opacity = 1;
    flash.material.rotation = Math.random() * Math.PI * 2;
    const randomScale = model.userData.flashScale * (0.82 + Math.random() * 0.38);
    flash.scale.setScalar(randomScale);
    this.kickStrength = id === 'm24' ? 1.6 : id === 'p1911' ? 1.15 : 0.72;
    this.kick = Math.min(1.6, this.kick + this.kickStrength);
  }

  update(dt, info) {
    this.time += dt;
    const id = this.currentId;
    const def = WEAPON_DEFS[id] || WEAPON_DEFS.ar7;
    const targetAds = info.ads ? 1 : 0;
    this.ads = damp(this.ads, targetAds, 13, dt);
    this.swayX = damp(this.swayX, clamp((info.lookDx || 0) * 0.00065, -0.038, 0.038), 10, dt);
    this.swayY = damp(this.swayY, clamp((info.lookDy || 0) * 0.00065, -0.03, 0.03), 10, dt);
    this.kick = damp(this.kick, 0, id === 'm24' ? 7 : 11, dt);

    if (this.flashTimer > 0) {
      this.flashTimer -= dt;
      const flash = this.models[id]?.userData.flash;
      if (flash) {
        flash.material.opacity = clamp(this.flashTimer / 0.035, 0, 1);
        if (this.flashTimer <= 0) flash.visible = false;
      }
    }

    if (this.switchTimer > 0) {
      this.switchTimer = Math.max(0, this.switchTimer - dt);
      const progress = 1 - this.switchTimer / this.switchDuration;
      if (this.pendingId && progress >= 0.5) {
        const next = this.pendingId;
        this.pendingId = null;
        this.equipNow(next);
        // equipNow clears switchTimer; restore the tail of the animation.
        this.switchTimer = this.switchDuration * 0.5;
        this.switchDuration = this.switchDuration;
      }
      if (this.switchTimer <= 0.0001) this.switchTimer = 0;
    }
    if (this.reloadTimer > 0) {
      this.reloadTimer = Math.max(0, this.reloadTimer - dt);
    }

    const poseId = this.currentId || 'ar7';
    const poseDef = WEAPON_DEFS[poseId];
    const ads = this.ads;
    const pos = new THREE.Vector3().fromArray(poseDef.hipPos).lerp(new THREE.Vector3().fromArray(poseDef.adsPos), ads);
    const rot = new THREE.Vector3().fromArray(poseDef.hipRot).lerp(new THREE.Vector3().fromArray(poseDef.adsRot), ads);

    // Walk bob and idle breathing
    const moving = clamp(info.speedRatio || 0, 0, 1.35);
    const bobAmount = (0.006 + moving * 0.012) * (1 - ads * 0.72);
    const phase = info.bobPhase || 0;
    const bobX = Math.sin(phase) * bobAmount;
    const bobY = -Math.abs(Math.cos(phase)) * bobAmount * 0.8 + Math.sin(this.time * 1.65) * 0.0018;
    pos.x += bobX + this.swayX * (1 - ads * 0.55);
    pos.y += bobY - this.swayY * (1 - ads * 0.55) + ads * 0.002;
    rot.y += this.swayX * 2.2 * (1 - ads * 0.5);
    rot.x += this.swayY * 1.8 * (1 - ads * 0.5) + Math.cos(phase * 2) * 0.004 * moving * (1 - ads * 0.75);
    rot.z += -this.swayX * 1.4 - Math.sin(phase) * 0.012 * moving * (1 - ads * 0.6);

    // Sprint carry pose
    const sprint = (info.sprinting ? 1 : 0) * (1 - ads);
    pos.x -= sprint * 0.035;
    pos.y -= sprint * 0.035;
    rot.y += sprint * 0.32;
    rot.x -= sprint * 0.08;
    rot.z += sprint * 0.08;

    // Recoil kick: weapon pushes toward the camera and the muzzle climbs.
    const kick = this.kick * (poseId === 'm24' ? 1.35 : poseId === 'p1911' ? 1.05 : 0.68);
    pos.z += kick * 0.052;
    pos.y += kick * 0.012;
    rot.x += kick * 0.075;
    rot.z += (Math.random() - 0.5) * 0.004 * kick;

    // Reload choreography
    if (this.reloadTimer > 0) {
      const p = this.reloadProgress;
      const arc = Math.sin(Math.PI * clamp(p, 0, 1));
      const dip = Math.sin(Math.PI * clamp(p * 1.06, 0, 1));
      pos.y -= dip * 0.145;
      pos.x -= arc * 0.035;
      rot.z += arc * 0.48;
      rot.x += arc * 0.36;
      rot.y += arc * 0.15;
      // Small magazine seating jolt around 65% of the animation.
      const seat = Math.exp(-Math.pow((p - 0.64) / 0.035, 2));
      pos.y += seat * 0.035;
      rot.x -= seat * 0.08;
    }

    // Switching lowers the old weapon, swaps at halfway, then raises the new one.
    let switchLift = 0;
    if (this.switchTimer > 0) {
      const p = 1 - this.switchTimer / this.switchDuration;
      // After equipNow resets the timer to 0.5 of the duration, this maps the raise phase cleanly.
      switchLift = Math.sin(Math.PI * clamp(p, 0, 1));
      pos.y -= switchLift * 0.28;
      rot.z += switchLift * 0.42;
      rot.x -= switchLift * 0.28;
    }

    // Healing lowers the weapon slightly
    if (info.healing) {
      pos.y -= 0.09;
      rot.z += 0.3;
    }

    this.rig.position.copy(pos);
    this.rig.rotation.set(rot.x, rot.y, rot.z);
    this.scopedHidden = poseDef.scoped && ads > 0.86;
    this.rig.visible = !this.scopedHidden;
  }
}
