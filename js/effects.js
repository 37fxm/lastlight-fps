import * as THREE from '../vendor/three.module.min.js';
import { clamp, lerp, makeSoftCircleCanvasTexture } from './utils.js';

/**
 * Pooled tracers and billboard particles. No allocations happen during combat.
 */
export class Effects {
  constructor(scene) {
    this.scene = scene;
    this.softTexture = makeSoftCircleCanvasTexture(THREE);
    this.puffs = [];
    this.tracers = [];
    this.tracerGeometry = new THREE.BoxGeometry(1, 1, 1);
  }

  _acquirePuff() {
    let puff = this.puffs.find((item) => !item.active);
    if (!puff) {
      const material = new THREE.SpriteMaterial({
        map: this.softTexture,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        toneMapped: false,
      });
      const sprite = new THREE.Sprite(material);
      sprite.frustumCulled = false;
      sprite.visible = false;
      this.scene.add(sprite);
      puff = { sprite, active: false, age: 0, life: 1, velocity: new THREE.Vector3(), startSize: 0.2, endSize: 1, opacity: 1, gravity: 0, drag: 0, spin: 0 };
      this.puffs.push(puff);
    }
    return puff;
  }

  spawnPuff({
    position,
    velocity = new THREE.Vector3(),
    color = 0xd9c7a3,
    startSize = 0.25,
    endSize = 1.1,
    life = 0.65,
    opacity = 0.5,
    gravity = 0.2,
    drag = 0.8,
    additive = false,
    spin = 0.3,
  }) {
    const puff = this._acquirePuff();
    puff.active = true;
    puff.age = 0;
    puff.life = life;
    puff.startSize = startSize;
    puff.endSize = endSize;
    puff.opacity = opacity;
    puff.gravity = gravity;
    puff.drag = drag;
    puff.spin = (Math.random() - 0.5) * spin;
    puff.velocity.copy(velocity);
    puff.sprite.visible = true;
    puff.sprite.position.copy(position);
    puff.sprite.material.map = this.softTexture;
    puff.sprite.material.color.setHex(color);
    puff.sprite.material.opacity = opacity;
    puff.sprite.material.rotation = Math.random() * Math.PI * 2;
    puff.sprite.material.blending = additive ? THREE.AdditiveBlending : THREE.NormalBlending;
    puff.sprite.material.needsUpdate = true;
    puff.sprite.scale.setScalar(startSize);
    return puff;
  }

  muzzleSmoke(position, forward) {
    const p = position.clone().addScaledVector(forward, 0.25);
    this.spawnPuff({
      position: p,
      velocity: forward.clone().multiplyScalar(1.2).add(new THREE.Vector3(0, 0.45, 0)),
      color: 0xd7d0c0,
      startSize: 0.13,
      endSize: 0.65,
      life: 0.5,
      opacity: 0.15,
      gravity: -0.05,
      drag: 1.8,
    });
  }

  impact(position, kind = 'dust', color = 0xc7b28c) {
    if (kind === 'spark') {
      for (let i = 0; i < 5; i += 1) {
        const vel = new THREE.Vector3((Math.random() - 0.5) * 3.4, Math.random() * 2.4 + 0.4, (Math.random() - 0.5) * 3.4);
        this.spawnPuff({
          position,
          velocity: vel,
          color: i % 2 ? 0xffdf9f : 0xff9b43,
          startSize: 0.045,
          endSize: 0.02,
          life: 0.22 + Math.random() * 0.2,
          opacity: 0.95,
          gravity: 5,
          drag: 1.3,
          additive: true,
          spin: 0,
        });
      }
      return;
    }
    for (let i = 0; i < 4; i += 1) {
      const vel = new THREE.Vector3((Math.random() - 0.5) * 1.1, Math.random() * 0.8 + 0.15, (Math.random() - 0.5) * 1.1);
      this.spawnPuff({
        position: position.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.15, 0.04, (Math.random() - 0.5) * 0.15)),
        velocity: vel,
        color: i === 0 ? 0xf2dfb8 : color,
        startSize: 0.12,
        endSize: 0.55 + Math.random() * 0.35,
        life: 0.42 + Math.random() * 0.35,
        opacity: 0.45,
        gravity: -0.1,
        drag: 2.1,
      });
    }
  }

  _acquireTracer() {
    let tracer = this.tracers.find((item) => !item.active);
    if (!tracer) {
      const material = new THREE.MeshBasicMaterial({
        color: 0xffd080,
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
      });
      const mesh = new THREE.Mesh(this.tracerGeometry, material);
      mesh.frustumCulled = false;
      mesh.visible = false;
      this.scene.add(mesh);
      tracer = { mesh, active: false, life: 0.06, age: 0, opacity: 0.9 };
      this.tracers.push(tracer);
    }
    return tracer;
  }

  tracer(start, end, color = 0xffc36a, width = 0.025, life = 0.055) {
    const tracer = this._acquireTracer();
    const direction = end.clone().sub(start);
    const distance = direction.length();
    if (distance < 0.15) return;
    tracer.active = true;
    tracer.age = 0;
    tracer.life = life;
    tracer.opacity = 0.9;
    tracer.mesh.visible = true;
    tracer.mesh.position.copy(start).addScaledVector(direction, 0.5);
    tracer.mesh.lookAt(end);
    tracer.mesh.scale.set(width, width, distance);
    tracer.mesh.material.color.setHex(color);
    tracer.mesh.material.opacity = 0.9;
  }

  update(dt) {
    for (const puff of this.puffs) {
      if (!puff.active) continue;
      puff.age += dt;
      const t = puff.age / puff.life;
      if (t >= 1) {
        puff.active = false;
        puff.sprite.visible = false;
        continue;
      }
      puff.velocity.y -= puff.gravity * dt;
      puff.velocity.multiplyScalar(Math.exp(-puff.drag * dt));
      puff.sprite.position.addScaledVector(puff.velocity, dt);
      const eased = 1 - (1 - t) * (1 - t);
      const size = lerp(puff.startSize, puff.endSize, eased);
      puff.sprite.scale.setScalar(Math.max(0.005, size));
      puff.sprite.material.opacity = puff.opacity * clamp(Math.pow(1 - t, 1.3) * (0.75 + 0.25 * (1 - t)), 0, 1);
      puff.sprite.material.rotation += puff.spin * dt;
    }
    for (const tracer of this.tracers) {
      if (!tracer.active) continue;
      tracer.age += dt;
      const t = tracer.age / tracer.life;
      if (t >= 1) {
        tracer.active = false;
        tracer.mesh.visible = false;
        continue;
      }
      tracer.mesh.material.opacity = tracer.opacity * (1 - t) * (1 - t);
    }
  }

  clear() {
    for (const puff of this.puffs) {
      puff.active = false;
      puff.sprite.visible = false;
    }
    for (const tracer of this.tracers) {
      tracer.active = false;
      tracer.mesh.visible = false;
    }
  }
}
