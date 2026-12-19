import * as THREE from '../vendor/three.module.min.js';
import { TAU, clamp, damp, angleDelta, makeCanvas, makeSoftCircleTexture } from './utils.js';

const PALETTES = [
  { shirt: 0x566149, pants: 0x343f35, vest: 0x394239, helmet: 0x49543f, pack: 0x6d6048, accent: 0xc74f37, skin: 0xb18a6d, mask: 0x222825 },
  { shirt: 0x897a5f, pants: 0x4b4b3f, vest: 0x444b40, helmet: 0x655b4a, pack: 0x3e463e, accent: 0xd49349, skin: 0xa77e62, mask: 0x2c302c },
  { shirt: 0x4b5c64, pants: 0x303a3f, vest: 0x303e42, helmet: 0x3e4c50, pack: 0x575343, accent: 0xd16837, skin: 0xb38c70, mask: 0x20272a },
  { shirt: 0x676044, pants: 0x3e3c30, vest: 0x494530, helmet: 0x58523d, pack: 0x5e5845, accent: 0xc45132, skin: 0xaa8162, mask: 0x2a2924 },
  { shirt: 0x4b4a4e, pants: 0x2c2b31, vest: 0x39373d, helmet: 0x424146, pack: 0x584b40, accent: 0xdb7439, skin: 0xb99070, mask: 0x1c1d22 },
  { shirt: 0x7e806a, pants: 0x43483d, vest: 0x4d5245, helmet: 0x6c6d5d, pack: 0x555b4b, accent: 0xbe5536, skin: 0xa98162, mask: 0x272d28 },
  { shirt: 0x5c503c, pants: 0x35332b, vest: 0x433b2e, helmet: 0x514938, pack: 0x635843, accent: 0xd48a40, skin: 0xb18a69, mask: 0x29231e },
  { shirt: 0x4a5c4f, pants: 0x313e36, vest: 0x344339, helmet: 0x3e4e41, pack: 0x5c5544, accent: 0xd65b38, skin: 0xb0896a, mask: 0x202923 },
];

function makeBotFlashTexture() {
  const canvas = makeCanvas(128, 128);
  const ctx = canvas.getContext('2d');
  ctx.translate(64, 64);
  const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, 62);
  glow.addColorStop(0, 'rgba(255,255,225,1)');
  glow.addColorStop(0.22, 'rgba(255,220,140,0.95)');
  glow.addColorStop(0.52, 'rgba(255,130,45,0.55)');
  glow.addColorStop(1, 'rgba(255,80,20,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(-64, -64, 128, 128);
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 6; i += 1) {
    ctx.save();
    ctx.rotate((i / 6) * TAU);
    ctx.fillStyle = 'rgba(255,220,155,0.6)';
    ctx.beginPath();
    ctx.moveTo(0, -6);
    ctx.lineTo(60, 0);
    ctx.lineTo(0, 6);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

let flashTexture = null;
const BOT_BOX = new THREE.BoxGeometry(1, 1, 1);
const UP = new THREE.Vector3(0, 1, 0);

export class Bot {
  constructor(config, index, world, effects, audio, callbacks = {}) {
    this.config = config;
    this.index = index;
    this.world = world;
    this.effects = effects;
    this.audio = audio;
    this.callbacks = callbacks;
    this.scene = world.scene;
    this.x = config.x;
    this.z = config.z;
    this.y = 0;
    this.yaw = 0;
    this.radius = 0.36;
    this.eyeHeight = 1.64;
    this.state = 'patrol';
    this.group = new THREE.Group();
    this.group.name = config.name;
    this.scene.add(this.group);
    if (!flashTexture) flashTexture = makeBotFlashTexture();
    this.buildModel();
    this.buildHealthBar();
    this.hitSpheres = [
      { y: 1.72, radius: 0.255, head: true },
      { y: 1.35, radius: 0.355, head: false },
      { y: 1.0, radius: 0.365, head: false },
      { y: 0.64, radius: 0.325, head: false },
      { y: 0.3, radius: 0.27, head: false },
    ];
    this.lastKnown = new THREE.Vector2(config.x, config.z);
    this._eye = new THREE.Vector3();
    this._target = new THREE.Vector3();
    this._muzzle = new THREE.Vector3();
    this._end = new THREE.Vector3();
    this.reset();
  }

  buildModel() {
    const palette = PALETTES[this.config.palette % PALETTES.length];
    const mat = (color, roughness = 0.86, metalness = 0.02) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
    const M = {
      shirt: mat(palette.shirt, 0.92),
      pants: mat(palette.pants, 0.93),
      vest: mat(palette.vest, 0.82, 0.06),
      helmet: mat(palette.helmet, 0.72, 0.12),
      pack: mat(palette.pack, 0.91),
      accent: mat(palette.accent, 0.8),
      skin: mat(palette.skin, 0.8),
      mask: mat(palette.mask, 0.92),
      rubber: mat(0x191b1a, 0.95),
      webbing: mat(0x252b26, 0.9),
      gunmetal: mat(0x262b2d, 0.48, 0.42),
      dark: mat(0x121617, 0.58, 0.3),
      lens: new THREE.MeshStandardMaterial({ color: 0x152a32, roughness: 0.16, metalness: 0.55, emissive: 0x234c5c, emissiveIntensity: 0.45 }),
    };
    this.materials = M;
    const add = (parent, geometry, material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(x, y, z);
      mesh.rotation.set(rx, ry, rz);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      parent.add(mesh);
      return mesh;
    };
    const cuboid = (parent, material, w, h, d, x, y, z, rx = 0, ry = 0, rz = 0) => {
      const mesh = new THREE.Mesh(BOT_BOX, material);
      mesh.scale.set(w, h, d);
      mesh.position.set(x, y, z);
      mesh.rotation.set(rx, ry, rz);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      parent.add(mesh);
      return mesh;
    };
    const capsule = (radius, length) => new THREE.CapsuleGeometry(radius, length, 4, 8);

    const root = this.group;
    // Legs with pivots at the hips
    this.legs = [];
    for (const side of [-1, 1]) {
      const leg = new THREE.Group();
      leg.position.set(side * 0.155, 0.84, 0);
      root.add(leg);
      add(leg, capsule(0.112, 0.53), M.pants, 0, -0.37, 0);
      cuboid(leg, M.pants, 0.225, 0.2, 0.23, 0, -0.66, 0);
      cuboid(leg, M.rubber, 0.205, 0.17, 0.34, 0, -0.775, -0.055);
      cuboid(leg, M.webbing, 0.24, 0.09, 0.25, 0, -0.69, 0);
      cuboid(leg, M.vest, 0.235, 0.15, 0.07, 0, -0.48, 0.12);
      this.legs.push(leg);
    }
    // Hips, torso, vest and webbing
    cuboid(root, M.pants, 0.44, 0.2, 0.27, 0, 0.87, 0);
    add(root, capsule(0.24, 0.4), M.shirt, 0, 1.19, 0);
    cuboid(root, M.vest, 0.495, 0.43, 0.325, 0, 1.2, 0);
    cuboid(root, M.webbing, 0.52, 0.055, 0.345, 0, 1.06, 0);
    cuboid(root, M.webbing, 0.515, 0.045, 0.345, 0, 1.3, 0);
    for (const x of [-0.165, 0, 0.165]) {
      cuboid(root, M.webbing, 0.135, 0.165, 0.085, x, 1.17, -0.185);
      cuboid(root, M.vest, 0.11, 0.12, 0.035, x, 1.17, -0.234);
    }
    // Simple red unit patch and shoulder tabs
    cuboid(root, M.accent, 0.15, 0.072, 0.026, -0.13, 1.37, -0.171);
    cuboid(root, M.accent, 0.08, 0.025, 0.26, 0.265, 1.485, 0);
    // Backpack with bedroll
    cuboid(root, M.pack, 0.39, 0.49, 0.23, 0, 1.2, 0.245);
    cuboid(root, M.webbing, 0.41, 0.06, 0.25, 0, 1.03, 0.245);
    cuboid(root, M.webbing, 0.41, 0.06, 0.25, 0, 1.34, 0.245);
    add(root, new THREE.CylinderGeometry(0.11, 0.11, 0.43, 10), M.pack, 0, 1.49, 0.24, 0, 0, Math.PI / 2);
    cuboid(root, M.webbing, 0.06, 0.13, 0.265, -0.12, 1.49, 0.24);
    cuboid(root, M.webbing, 0.06, 0.13, 0.265, 0.12, 1.49, 0.24);
    // Neck, head, balaclava, goggles and helmet
    add(root, new THREE.CylinderGeometry(0.092, 0.11, 0.16, 10), M.mask, 0, 1.56, 0);
    this.head = add(root, new THREE.SphereGeometry(0.168, 14, 11), M.skin, 0, 1.715, -0.005);
    cuboid(root, M.mask, 0.237, 0.12, 0.13, 0, 1.662, -0.102);
    cuboid(root, M.webbing, 0.255, 0.07, 0.085, 0, 1.751, -0.145);
    cuboid(root, M.lens, 0.215, 0.042, 0.018, 0, 1.751, -0.194);
    cuboid(root, M.webbing, 0.32, 0.045, 0.09, 0, 1.766, -0.1);
    const helmetDome = new THREE.SphereGeometry(0.208, 14, 9, 0, TAU, 0, Math.PI * 0.61);
    add(root, helmetDome, M.helmet, 0, 1.772, 0.006, -0.05, 0, 0);
    cuboid(root, M.accent, 0.075, 0.025, 0.02, 0.075, 1.895, -0.13);
    add(root, new THREE.TorusGeometry(0.162, 0.022, 6, 14), M.webbing, 0, 1.735, 0.002, Math.PI / 2, 0, 0);
    for (const side of [-1, 1]) {
      cuboid(root, M.webbing, 0.075, 0.16, 0.13, side * 0.176, 1.746, 0.01);
      add(root, new THREE.CylinderGeometry(0.056, 0.056, 0.048, 10), M.dark, side * 0.212, 1.744, 0.01, 0, 0, Math.PI / 2);
    }
    // Right arm reaches down to the grip, left arm supports the handguard.
    this.arms = [];
    const rightArm = new THREE.Group();
    rightArm.position.set(0.315, 1.435, 0);
    rightArm.rotation.set(1.18, 0, 0.1);
    root.add(rightArm);
    add(rightArm, capsule(0.085, 0.41), M.shirt, 0, -0.265, 0);
    add(rightArm, BOT_BOX, M.accent, 0, -0.12, 0).scale.set(0.19, 0.075, 0.19);
    add(rightArm, new THREE.SphereGeometry(0.085, 10, 8), M.webbing, 0, -0.515, 0);
    this.arms.push(rightArm);
    const leftArm = new THREE.Group();
    leftArm.position.set(-0.315, 1.435, 0);
    leftArm.rotation.set(1.36, 0, -0.34);
    root.add(leftArm);
    add(leftArm, capsule(0.085, 0.43), M.shirt, 0, -0.27, 0);
    add(leftArm, BOT_BOX, M.webbing, 0, -0.48, 0).scale.set(0.18, 0.075, 0.19);
    add(leftArm, new THREE.SphereGeometry(0.085, 10, 8), M.webbing, 0, -0.54, 0);
    this.arms.push(leftArm);
    // Rifle
    const gun = new THREE.Group();
    gun.position.set(0.235, 1.285, -0.23);
    gun.rotation.set(-0.035, -0.045, 0);
    root.add(gun);
    this.gun = gun;
    const cyl = (rt, rb, len, seg = 10) => new THREE.CylinderGeometry(rt, rb, len, seg);
    cuboid(gun, M.gunmetal, 0.075, 0.1, 0.42, 0, 0.015, 0);
    cuboid(gun, M.dark, 0.07, 0.075, 0.32, 0, 0.025, -0.315);
    cuboid(gun, M.pack, 0.075, 0.07, 0.26, 0, 0.075, 0.02);
    cuboid(gun, M.dark, 0.066, 0.19, 0.095, 0, -0.13, -0.075, 0.2, 0, 0);
    cuboid(gun, M.gunmetal, 0.05, 0.17, 0.078, 0, -0.11, 0.09, -0.24, 0, 0);
    cuboid(gun, M.dark, 0.078, 0.12, 0.25, 0, 0.0, 0.31);
    cuboid(gun, M.rubber, 0.09, 0.155, 0.045, 0, -0.02, 0.445);
    add(gun, cyl(0.022, 0.022, 0.42, 10), M.gunmetal, 0, 0.032, -0.62, Math.PI / 2);
    add(gun, cyl(0.035, 0.035, 0.095, 8), M.dark, 0, 0.032, -0.86, Math.PI / 2);
    cuboid(gun, M.dark, 0.036, 0.072, 0.032, 0, 0.09, -0.58);
    cuboid(gun, M.gunmetal, 0.072, 0.038, 0.105, 0, 0.145, -0.045);
    cuboid(gun, M.dark, 0.036, 0.055, 0.06, 0, 0.155, -0.045);
    cuboid(gun, M.accent, 0.083, 0.022, 0.14, 0, 0.015, 0.13);
    const flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: flashTexture, color: 0xffe0a8, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    flash.position.set(0, 0.032, -0.955);
    flash.scale.setScalar(0.4);
    flash.visible = false;
    gun.add(flash);
    this.gunFlash = flash;
    this.gunFlashTimer = 0;
    root.traverse((child) => {
      if (child.isMesh) {
        child.castShadow = true;
        child.receiveShadow = true;
      }
    });
  }

  buildHealthBar() {
    this.healthBar = new THREE.Group();
    const bgMat = new THREE.MeshBasicMaterial({ color: 0x0e1312, transparent: true, opacity: 0.8, depthWrite: false, toneMapped: false });
    const fillMat = new THREE.MeshBasicMaterial({ color: 0x8ee3ae, depthWrite: false, toneMapped: false });
    this.healthFillMat = fillMat;
    const bg = new THREE.Mesh(new THREE.PlaneGeometry(1.08, 0.115), bgMat);
    bg.renderOrder = 10;
    this.healthBar.add(bg);
    const border = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 0.06), new THREE.MeshBasicMaterial({ color: 0x1c2421, depthWrite: false, toneMapped: false }));
    border.position.z = 0.001;
    border.renderOrder = 11;
    this.healthBar.add(border);
    this.healthFill = new THREE.Mesh(new THREE.PlaneGeometry(0.96, 0.045), fillMat);
    this.healthFill.position.z = 0.002;
    this.healthFill.renderOrder = 12;
    this.healthBar.add(this.healthFill);
    this.healthBar.visible = false;
    this.scene.add(this.healthBar);
  }

  reset() {
    const c = this.config;
    this.x = c.x;
    this.z = c.z;
    this.y = 0;
    const first = c.waypoints[0];
    this.yaw = Math.atan2(-(first[0] - c.x), -(first[1] - c.z));
    this.waypointIndex = 0;
    this.hp = 100;
    this.state = 'patrol';
    this.lastSeen = -100;
    this.alertTimer = 0;
    this.searchTimer = 0;
    this.searchingAtPoint = false;
    this.lastKnown.set(c.x, c.z);
    this.burstRemaining = 0;
    this.burstCooldown = 0.55 + this.index * 0.07;
    this.shotTimer = 0;
    this.strafeDir = this.index % 2 === 0 ? 1 : -1;
    this.strafeTimer = 1.1 + this.index * 0.17;
    this.deadTime = -100;
    this.deathDir = 1;
    this.hitFlash = 0;
    this.walkPhase = this.index * 1.2;
    this.walkBlend = 0;
    this.speed = 0;
    this.group.visible = true;
    this.group.position.set(this.x, 0, this.z);
    this.group.rotation.set(0, this.yaw, 0);
    this.healthBar.visible = false;
    this.gunFlash.visible = false;
    this.gunFlashTimer = 0;
    this.reactionDelay = 0.48 + (this.index % 3) * 0.07;
    this.setHealthBar();
  }

  get alive() {
    return this.state !== 'dead';
  }

  get eyePoint() {
    return this._eye.set(this.x, this.y + this.eyeHeight, this.z);
  }

  setHealthBar() {
    const ratio = clamp(this.hp / 100, 0, 1);
    this.healthFill.scale.x = Math.max(0.0001, ratio);
    this.healthFill.position.x = -(1 - ratio) * 0.48;
    this.healthFillMat.color.setHex(ratio > 0.5 ? 0x8ee3ae : ratio > 0.25 ? 0xffc26a : 0xff655d);
  }

  hear(x, z, time, radius = 56) {
    if (!this.alive) return;
    const dist = Math.hypot(this.x - x, this.z - z);
    if (dist > radius) return;
    this.lastKnown.set(x, z);
    if (this.state === 'engage') return;
    if (this.state === 'patrol' || this.state === 'search') {
      this.state = 'alert';
      this.alertTimer = 0.55 + Math.random() * 0.22;
      this.burstCooldown = Math.min(this.burstCooldown, 0.45);
    } else if (this.state === 'alert') {
      this.alertTimer = Math.max(this.alertTimer, 0.4);
    }
  }

  alertAt(x, z, time) {
    if (!this.alive) return;
    this.lastKnown.set(x, z);
    if (this.state !== 'engage') {
      this.state = 'alert';
      this.alertTimer = Math.min(this.state === 'alert' ? this.alertTimer : 1, 0.28);
    }
  }

  canSeePlayer(player, time) {
    const dx = player.x - this.x;
    const dz = player.z - this.z;
    const horizontal = Math.hypot(dx, dz);
    if (horizontal > 85) return { visible: false, distance: horizontal };
    const aware = this.state === 'engage' || this.state === 'alert';
    const range = this.config.detect + (aware ? 5 : 0);
    if (horizontal > range) return { visible: false, distance: horizontal };
    if (this.state === 'patrol') {
      const fx = -Math.sin(this.yaw);
      const fz = -Math.cos(this.yaw);
      const dot = (dx * fx + dz * fz) / Math.max(horizontal, 0.001);
      if (horizontal > 7.5 && dot < 0.32) return { visible: false, distance: horizontal };
    }
    this._eye.set(this.x, this.y + this.eyeHeight, this.z);
    this._target.set(player.x, player.feetY + (player.crouching ? 0.94 : 1.32), player.z);
    const visible = this.world.hasLineOfSight(this._eye, this._target);
    return { visible, distance: horizontal };
  }

  takeDamage(amount, headshot, time, player) {
    if (!this.alive) return { dealt: 0, killed: false, headshot };
    const before = this.hp;
    this.hp = Math.max(0, this.hp - amount);
    const dealt = before - this.hp;
    this.hitFlash = 0.3;
    this.setHealthBar();
    this.lastKnown.set(player.x, player.z);
    this.lastSeen = time;
    if (this.hp <= 0) {
      this.die(time);
      return { dealt, killed: true, headshot };
    }
    if (this.state === 'patrol' || this.state === 'search') {
      this.state = 'alert';
      this.alertTimer = 0.2;
    } else if (this.state === 'alert') {
      this.alertTimer = Math.min(this.alertTimer, 0.18);
    }
    this.burstCooldown = Math.min(this.burstCooldown, 0.32);
    return { dealt, killed: false, headshot };
  }

  applyZoneDamage(amount, time) {
    if (!this.alive) return { dealt: 0, killed: false };
    const before = this.hp;
    this.hp = Math.max(0, this.hp - amount);
    this.setHealthBar();
    if (this.hp <= 0) {
      this.die(time);
      return { dealt: before, killed: true };
    }
    return { dealt: before - this.hp, killed: false };
  }

  die(time) {
    this.state = 'dead';
    this.deadTime = time;
    this.deathDir = Math.random() > 0.5 ? 1 : -1;
    this.burstRemaining = 0;
    this.hp = 0;
    this.healthBar.visible = false;
    this.gunFlash.visible = false;
    this.gunFlashTimer = 0;
  }

  shoot(player, time, distance) {
    const fx = -Math.sin(this.yaw);
    const fz = -Math.cos(this.yaw);
    const rx = Math.cos(this.yaw);
    const rz = -Math.sin(this.yaw);
    const start = this._muzzle.set(this.x + fx * 0.79 + rx * 0.235, this.y + 1.3, this.z + fz * 0.79 + rz * 0.235);
    const aim = this._end.set(player.x, player.feetY + (player.crouching ? 0.87 : 1.2), player.z);
    let chance = this.config.accuracy * clamp(1.16 - distance / 72, 0.26, 1);
    if (player.sprinting && player.speed > 5.8) chance *= 0.68;
    else if (player.speed > 1.3) chance *= 0.83;
    if (player.crouching) chance *= 0.8;
    if (!player.grounded) chance *= 0.68;
    chance = clamp(chance, 0.04, 0.76);
    const hit = Math.random() < chance;
    const end = new THREE.Vector3().copy(aim);
    if (hit) {
      end.x += (Math.random() - 0.5) * 0.14;
      end.y += (Math.random() - 0.5) * 0.24;
      end.z += (Math.random() - 0.5) * 0.14;
    } else {
      const spread = 0.45 + Math.random() * 0.95;
      const angle = Math.random() * TAU;
      end.x += rx * Math.cos(angle) * spread + (Math.random() - 0.5) * 0.3;
      end.y += Math.sin(angle) * spread + 0.1;
      end.z += rz * Math.cos(angle) * spread + (Math.random() - 0.5) * 0.3;
      const dir = end.clone().sub(start).normalize();
      end.copy(start).addScaledVector(dir, Math.min(78, distance + 12));
    }
    this.effects.tracer(start, end, 0xff9b52, 0.032, 0.085);
    this.gunFlash.visible = true;
    this.gunFlash.material.opacity = 1;
    this.gunFlash.material.rotation = Math.random() * TAU;
    this.gunFlash.scale.setScalar(0.34 + Math.random() * 0.17);
    this.gunFlashTimer = 0.06;
    this.audio.enemyShot(distance);
    if (Math.random() < 0.5) this.effects.muzzleSmoke(start, new THREE.Vector3(fx, 0.12, fz));
    if (hit) {
      const damage = this.config.damage + Math.random() * 1.1;
      this.callbacks.onPlayerHit?.(damage, this, time);
    }
  }

  turnToward(targetX, targetZ, dt, rate = 7) {
    const desired = Math.atan2(-(targetX - this.x), -(targetZ - this.z));
    this.yaw += angleDelta(this.yaw, desired) * (1 - Math.exp(-rate * dt));
  }

  update(dt, time, player, zone, camera) {
    if (this.hitFlash > 0) this.hitFlash = Math.max(0, this.hitFlash - dt);
    if (this.gunFlashTimer > 0) {
      this.gunFlashTimer -= dt;
      this.gunFlash.material.opacity = clamp(this.gunFlashTimer / 0.04, 0, 1);
      if (this.gunFlashTimer <= 0) this.gunFlash.visible = false;
    }
    if (this.state === 'dead') {
      const t = clamp((time - this.deadTime) / 0.62, 0, 1);
      const ease = 1 - Math.pow(1 - t, 3);
      this.group.rotation.x = this.deathDir * ease * (Math.PI / 2 - 0.045);
      this.group.position.y = this.y + Math.sin(t * Math.PI) * 0.038;
      this.healthBar.visible = false;
      return;
    }

    const dx = player.x - this.x;
    const dz = player.z - this.z;
    const distance = Math.hypot(dx, dz);
    const vision = this.canSeePlayer(player, time);
    const sees = vision.visible && player.health > 0;
    if (sees) {
      this.lastSeen = time;
      this.lastKnown.set(player.x, player.z);
    }

    const zoneDx = this.x - zone.center.x;
    const zoneDz = this.z - zone.center.z;
    const zoneDist = Math.hypot(zoneDx, zoneDz);
    const outsideZone = zoneDist > zone.radius - 1.25;
    const urgentZone = zoneDist > zone.radius + 0.1;
    let moveX = 0;
    let moveZ = 0;
    let moveSpeed = 0;
    let faceX = null;
    let faceZ = null;
    let faceRate = 7;

    if (this.state === 'patrol') {
      if (sees) {
        this.state = 'alert';
        this.alertTimer = this.reactionDelay;
        this.callbacks.onAlert?.(this);
      } else {
        const waypoint = this.config.waypoints[this.waypointIndex];
        let tx = waypoint[0];
        let tz = waypoint[1];
        if (outsideZone) {
          tx = zone.center.x;
          tz = zone.center.z;
        }
        const tdx = tx - this.x;
        const tdz = tz - this.z;
        const td = Math.hypot(tdx, tdz);
        if (td < 0.62 && !outsideZone) {
          this.waypointIndex = (this.waypointIndex + 1) % this.config.waypoints.length;
        } else if (td > 0.08) {
          moveX = tdx / td;
          moveZ = tdz / td;
          moveSpeed = outsideZone ? 2.55 : 1.48;
          faceX = tx;
          faceZ = tz;
          faceRate = 5.6;
        }
      }
    }

    if (this.state === 'alert') {
      if (sees) {
        faceX = player.x;
        faceZ = player.z;
        this.alertTimer -= dt;
        if (this.alertTimer <= 0) {
          this.state = 'engage';
          this.burstCooldown = Math.min(this.burstCooldown, 0.26 + Math.random() * 0.22);
          this.shotTimer = 0;
        }
      } else {
        this.alertTimer -= dt * 0.8;
        faceX = this.lastKnown.x;
        faceZ = this.lastKnown.y;
        if (this.alertTimer <= 0) {
          this.state = 'search';
          this.searchTimer = 6.5;
          this.searchingAtPoint = false;
        }
      }
      if (outsideZone) {
        const zdx = zone.center.x - this.x;
        const zdz = zone.center.z - this.z;
        const zl = Math.hypot(zdx, zdz) || 1;
        moveX = zdx / zl;
        moveZ = zdz / zl;
        moveSpeed = 2.5;
      }
    } else if (this.state === 'engage') {
      faceX = player.x;
      faceZ = player.z;
      if (time - this.lastSeen > 2.4 || !sees) {
        if (time - this.lastSeen > 1.15) {
          this.state = 'search';
          this.searchTimer = 6.5;
          this.searchingAtPoint = false;
          this.burstRemaining = 0;
          this.burstCooldown = 0.5;
        }
      }
      if (outsideZone) {
        const zdx = zone.center.x - this.x;
        const zdz = zone.center.z - this.z;
        const zl = Math.hypot(zdx, zdz) || 1;
        moveX = zdx / zl;
        moveZ = zdz / zl;
        moveSpeed = 2.7;
      } else {
        const nx = dx / Math.max(distance, 0.001);
        const nz = dz / Math.max(distance, 0.001);
        const rx = Math.cos(this.yaw);
        const rz = -Math.sin(this.yaw);
        this.strafeTimer -= dt;
        if (this.strafeTimer <= 0) {
          this.strafeDir *= -1;
          this.strafeTimer = 1.25 + Math.random() * 1.85;
        }
        let approach = 0;
        if (distance > 22) approach = 1;
        else if (distance > 14) approach = 0.35;
        else if (distance < 7) approach = -0.9;
        const strafeWeight = approach === 0 ? 0.92 : 0.62;
        moveX = nx * approach + rx * this.strafeDir * strafeWeight;
        moveZ = nz * approach + rz * this.strafeDir * strafeWeight;
        const len = Math.hypot(moveX, moveZ) || 1;
        moveX /= len;
        moveZ /= len;
        moveSpeed = 2.05;
      }
      // Burst fire state machine
      if (sees && player.health > 0) {
        if (this.burstRemaining > 0) {
          this.shotTimer -= dt;
          if (this.shotTimer <= 0) {
            this.shoot(player, time, distance);
            this.burstRemaining -= 1;
            this.shotTimer = 0.13 + Math.random() * 0.035;
            if (this.burstRemaining === 0) this.burstCooldown = 0.86 + Math.random() * 0.62;
          }
        } else {
          this.burstCooldown -= dt;
          if (this.burstCooldown <= 0) {
            const [minShots, maxShots] = this.config.burst;
            this.burstRemaining = minShots + Math.floor(Math.random() * (maxShots - minShots + 1));
            this.shotTimer = 0;
          }
        }
      } else {
        this.burstRemaining = 0;
        this.burstCooldown = Math.max(this.burstCooldown, 0.35);
      }
    } else if (this.state === 'search') {
      this.burstRemaining = 0;
      if (sees) {
        this.state = 'alert';
        this.alertTimer = 0.18;
        this.callbacks.onAlert?.(this);
      } else {
        this.searchTimer -= dt;
        const sdx = this.lastKnown.x - this.x;
        const sdz = this.lastKnown.y - this.z;
        const sd = Math.hypot(sdx, sdz);
        if (outsideZone) {
          const zdx = zone.center.x - this.x;
          const zdz = zone.center.z - this.z;
          const zl = Math.hypot(zdx, zdz) || 1;
          moveX = zdx / zl;
          moveZ = zdz / zl;
          moveSpeed = 2.55;
          faceX = this.x + moveX;
          faceZ = this.z + moveZ;
        } else if (sd > 1.15) {
          moveX = sdx / sd;
          moveZ = sdz / sd;
          moveSpeed = 2.0;
          faceX = this.lastKnown.x;
          faceZ = this.lastKnown.y;
        } else {
          this.searchingAtPoint = true;
          this.yaw += Math.sin(time * 1.9 + this.index) * dt * 0.85;
          faceRate = 0;
        }
        if (this.searchTimer <= 0) {
          this.state = 'patrol';
          this.searchingAtPoint = false;
        }
      }
    }

    const moving = moveSpeed > 0.05;
    if (moving) {
      const [nx, nz] = this.world.moveCircle(this.x, this.z, moveX * moveSpeed * dt, moveZ * moveSpeed * dt, this.radius, this.y, 1.8, 0.25);
      const actual = Math.hypot(nx - this.x, nz - this.z);
      this.x = nx;
      this.z = nz;
      this.y = terrainHeightSafe(nx, nz);
      this.speed = dt > 0 ? actual / dt : 0;
    } else {
      this.speed = 0;
    }
    if (faceX !== null && faceRate > 0) this.turnToward(faceX, faceZ, dt, faceRate);
    else if (moving && this.state === 'patrol') {
      const desired = Math.atan2(-moveX, -moveZ);
      this.yaw += angleDelta(this.yaw, desired) * (1 - Math.exp(-6.5 * dt));
    }

    this.walkBlend = damp(this.walkBlend, moving ? 1 : 0, 10, dt);
    if (moving) this.walkPhase += dt * (this.speed * 4.6 + 2.0);
    const swing = Math.sin(this.walkPhase) * 0.58 * this.walkBlend;
    this.legs[0].rotation.x = swing;
    this.legs[1].rotation.x = -swing;
    this.group.position.set(this.x, this.y + Math.abs(Math.sin(this.walkPhase)) * 0.022 * this.walkBlend, this.z);
    this.group.rotation.set(0, this.yaw, 0);
    // Keep the gun slightly raised and steady in a firing stance
    this.gun.rotation.x = -0.035 + Math.sin(this.walkPhase * 2) * 0.014 * this.walkBlend;
    this.arms[0].rotation.x = 1.18 + Math.sin(this.walkPhase * 2) * 0.02 * this.walkBlend;
    this.arms[1].rotation.x = 1.36 - Math.sin(this.walkPhase * 2) * 0.018 * this.walkBlend;

    const showBar = this.hp < 100 || this.hitFlash > 0 || (this.state === 'engage' && time - this.lastSeen < 1.5);
    this.healthBar.visible = showBar;
    if (showBar && camera) {
      this.healthBar.position.set(this.x, this.y + 2.13, this.z);
      this.healthBar.quaternion.copy(camera.quaternion);
    }
  }
}

function terrainHeightSafe(x, z) {
  const r = Math.hypot(x, z);
  return r <= 78 ? 0 : 0;
}

/**
 * Nearest enemy hit along a hitscan ray. Each soldier is approximated by a
 * stack of overlapping spheres; the helmet sphere counts as a headshot.
 */
export function raycastBots(bots, origin, direction, maxDistance) {
  let best = maxDistance;
  let result = null;
  for (const bot of bots) {
    if (!bot.alive) continue;
    // Cheap broad-phase reject against the whole silhouette
    const cx = origin.x - bot.x;
    const cz = origin.z - bot.z;
    const tClosest = -(cx * direction.x + cz * direction.z);
    if (tClosest < -2 || tClosest > best + 1.5) continue;
    const px = origin.x + direction.x * clamp(tClosest, 0, best) - bot.x;
    const pz = origin.z + direction.z * clamp(tClosest, 0, best) - bot.z;
    if (px * px + pz * pz > 1.4) continue;
    for (const sphere of bot.hitSpheres) {
      const oy = origin.y - (bot.y + sphere.y);
      const b = cx * direction.x + oy * direction.y + cz * direction.z;
      const c = cx * cx + cz * cz + oy * oy - sphere.radius * sphere.radius;
      const disc = b * b - c;
      if (disc < 0) continue;
      const t = -b - Math.sqrt(disc);
      if (t > 0.02 && t < best) {
        best = t;
        result = { bot, head: sphere.head, t };
      }
    }
  }
  if (result) result.point = new THREE.Vector3(origin.x + direction.x * best, origin.y + direction.y * best, origin.z + direction.z * best);
  return result;
}
