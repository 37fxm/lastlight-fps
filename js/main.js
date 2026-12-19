import * as THREE from '../vendor/three.module.min.js';
import { World, BOT_CONFIGS, STEP_HEIGHT, MAP_EXTENT } from './world.js';
import { WeaponSystem, WEAPON_DEFS } from './weapons.js';
import { Bot, raycastBots } from './actors.js';
import { Effects } from './effects.js';
import { AudioEngine } from './audio.js';
import { clamp, lerp, damp, TAU, formatTime } from './utils.js';

const $ = (id) => document.getElementById(id);

const ZONE_STAGES = [
  { wait: 28, shrink: 18, radius: 42, cx: 2.5, cz: 3.5, dps: 2 },
  { wait: 20, shrink: 15, radius: 25, cx: 1.5, cz: 5.5, dps: 3 },
  { wait: 16, shrink: 14, radius: 9.5, cx: 1.5, cz: 5.5, dps: 5 },
];
const INITIAL_ZONE_RADIUS = 64;
const PLAYER_BASE_SENSITIVITY = 0.00215;
const SETTINGS_KEY = 'lastlight.settings.v1';

const WEAPON_SVGS = {
  ar7: `<svg viewBox="0 0 320 96" aria-hidden="true"><g fill="currentColor"><path d="M13 32h43v15H13z"/><path d="M50 22h107v27H50z"/><path d="M58 48h28l9 19H61z"/><path d="M82 48h22v34H82z"/><path d="M112 48h14v10h-14z"/><path d="M157 34h88v9h-88z"/><path d="M245 37h55v6h-55z"/><path d="M286 32h12v17h-12z"/><path d="M106 20h65v6h-65z"/><path d="M117 12h30v8h-30z"/><path d="M154 42h10v14h-10z"/><path d="M72 56h15v8H72z"/><path d="M207 47h23l7 17h-30z"/><path d="M35 40l16 8H35z"/></g></svg>`,
  p1911: `<svg viewBox="0 0 320 96" aria-hidden="true"><g fill="currentColor"><path d="M89 20h160v29H89z"/><path d="M96 49h56l-11 42H98z"/><path d="M139 49h26v31h-26z"/><path d="M156 50h26v8h-26z"/><path d="M97 25h136v7H97z"/><path d="M225 22h12v8h-12z"/><path d="M98 23h10v6H98z"/><path d="M110 77h13l-4 13h-13z"/></g></svg>`,
  m24: `<svg viewBox="0 0 320 96" aria-hidden="true"><g fill="currentColor"><path d="M4 38h78l19 11H4z"/><path d="M72 30h121v18H72z"/><path d="M99 48h29l8 25h-30z"/><path d="M90 48h22l-8 30H81z"/><path d="M191 35h123v7H191z"/><path d="M129 16h72v11h-72z"/><path d="M108 22h11v9h-11z"/><path d="M228 22h11v9h-11z"/><path d="M161 42h16v14h-16z"/><path d="M116 32l-13-10h13z"/><path d="M286 32h9v15h-9z"/></g></svg>`,
};

const el = {
  canvas: $('game-canvas'), hud: $('hud'), menu: $('menu'), pause: $('pause'), result: $('result'), mapModal: $('map-modal'),
  boot: $('boot'), fatal: $('fatal'), fatalMessage: $('fatal-message'),
  aliveCount: $('alive-count'), kills: $('kills'), compass: $('compass'), minimap: $('minimap'), menuMap: $('menu-map'), bigMap: $('big-map'), bigMapStatus: $('big-map-status'),
  zonePill: $('zone-pill'), zoneLabel: $('zone-label'), zoneTime: $('zone-time'), zoneWarning: $('zone-warning'), zoneDps: $('zone-dps'), threat: $('threat-indicator'), toast: $('toast'),
  minimapCoords: $('minimap-coords'), killfeed: $('killfeed'), hitmarker: $('hitmarker'), damageDir: $('damage-dir'), damageLayer: $('damage-layer'), killBanner: $('kill-banner'),
  actionProgress: $('action-progress'), actionText: $('action-text'), actionTime: $('action-time'), actionFill: $('action-fill'),
  interactPrompt: $('interact-prompt'), interactText: $('interact-text'), crosshair: $('crosshair'),
  healthFill: $('health-fill'), healthValue: $('health-value'), armorLabel: $('armor-label'), armorFill: $('armor-fill'), armorValue: $('armor-value'), medkitsLabel: $('medkits-label'), healthTrack: $('health-fill').parentElement, armorTrack: $('armor-fill').parentElement,
  slot1: $('slot-1'), slot2: $('slot-2'), slot2Name: $('slot2-name'), weaponType: $('weapon-type'), weaponName: $('weapon-name'), fireMode: $('fire-mode'), weaponSilhouette: $('weapon-silhouette'), ammoBox: $('ammo-mag').parentElement, ammoMag: $('ammo-mag'), ammoReserve: $('ammo-reserve'),
  scopeOverlay: $('scope-overlay'), scopeRange: $('scope-range'), hurtVignette: $('hurt-vignette'), zoneTint: $('zone-tint'), lowHealth: $('low-health'), deployCurtain: $('deploy-curtain'),
  menuSensitivity: $('menu-sensitivity'), menuSensValue: $('menu-sens-value'), pauseSensitivity: $('pause-sensitivity'), pauseSensValue: $('pause-sens-value'), menuQuality: $('menu-quality'), pauseQuality: $('pause-quality'),
  pauseNote: $('pause-note'), resultTitle: $('result-title'), resultKicker: $('result-kicker'), resultSubtitle: $('result-subtitle'), resultBadge: $('result-badge'), resultTopline: $('result-topline'), resultRank: $('result-rank'),
  statKills: $('stat-kills'), statAccuracy: $('stat-accuracy'), statDamage: $('stat-damage'), statTime: $('stat-time'),
};

const state = {
  phase: 'loading',
  time: 0,
  playTime: 0,
  elapsed: 0,
  kills: 0,
  remaining: BOT_CONFIGS.length,
  shotsFired: 0,
  shotsHit: 0,
  damageDealt: 0,
  damageTaken: 0,
  headshots: 0,
  sensitivity: 1,
  quality: 'balanced',
  pointerLocked: false,
  victoryCountdown: 0,
  resultCause: '',
  scoped: false,
  aiming: false,
};

const input = {
  keys: new Set(),
  fireHeld: false,
  adsHeld: false,
  lookDx: 0,
  lookDy: 0,
};

const player = {
  x: 0, z: 48.5, feetY: 0, vy: 0, grounded: true,
  yaw: 0, pitch: -0.025, recoilPitch: 0, recoilYaw: 0,
  vx: 0, vz: 0, speed: 0, sprinting: false, crouching: false, radius: 0.38,
  eyeHeight: 1.68, height: 1.8, bobPhase: 0, bobAmount: 0, stepDistance: 0, strafeInput: 0, strafeTilt: 0,
  health: 100, armor: { tier: 1, name: '一级防弹衣', durability: 80, maxDurability: 80, reduction: 0.3 }, medkits: 2,
  healing: 0, healDuration: 2.4, nextDryFire: 0,
};

let renderer;
let scene;
let camera;
let world;
let effects;
let audio;
let weapons;
let bots = [];
let slots = [];
let currentSlot = 0;
let zone;
let lastTimestamp = 0;
let nextFireTime = 0;
let pendingReloadSlot = null;
let wasReloading = false;
let landingDip = 0;
let hurtFlash = 0;
let zoneHurtFlash = 0;
let damageDirAngle = 0;
let toastTimer = 0;
let killBannerTimer = 0;
let deployTimer = 0;
let zoneWarningCooldown = 0;
let lastZoneDpsTick = 0;
let debugGodMode = false;
let menuMapDrawn = false;

function init() {
  try {
    renderer = new THREE.WebGLRenderer({ canvas: el.canvas, antialias: true, powerPreference: 'high-performance' });
  } catch (error) {
    el.boot.classList.add('hidden');
    el.fatal.classList.remove('hidden');
    el.fatalMessage.textContent = '无法创建 WebGL 渲染环境。请使用最新版 Chrome 或 Edge，并确认浏览器已开启硬件加速。';
    console.error(error);
    return;
  }
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(76, window.innerWidth / window.innerHeight, 0.045, 520);
  camera.rotation.order = 'YXZ';
  scene.add(camera);

  world = new World(scene, renderer);
  effects = new Effects(scene);
  audio = new AudioEngine();
  weapons = new WeaponSystem();
  bots = BOT_CONFIGS.map((config, index) => new Bot(config, index, world, effects, audio, {
    onPlayerHit: handleBotHit,
    onAlert: () => {},
  }));

  loadSettings();
  setupEvents();
  applyQuality(state.quality);
  resize();
  resetGame();
  drawMenuMap();
  state.phase = 'menu';
  lastTimestamp = performance.now();
  el.boot.classList.add('hidden');
  installDebugApi();
  requestAnimationFrame(frame);
}

/* ------------------------------------------------------------------ */
/*  Settings                                                            */
/* ------------------------------------------------------------------ */
function loadSettings() {
  try {
    const saved = JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}');
    if (typeof saved.sensitivity === 'number' && saved.sensitivity >= 0.4 && saved.sensitivity <= 3) state.sensitivity = saved.sensitivity;
    if (['low', 'balanced', 'high'].includes(saved.quality)) state.quality = saved.quality;
  } catch (error) {
    // Private browsing can block localStorage; defaults still work.
  }
  syncSettingsUI();
}

function saveSettings() {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify({ sensitivity: state.sensitivity, quality: state.quality }));
  } catch (error) {
    // Ignore storage restrictions.
  }
}

function syncSettingsUI() {
  const text = state.sensitivity.toFixed(1);
  for (const [inputEl, out] of [[el.menuSensitivity, el.menuSensValue], [el.pauseSensitivity, el.pauseSensValue]]) {
    inputEl.value = String(state.sensitivity);
    out.textContent = text;
  }
  el.menuQuality.value = state.quality;
  el.pauseQuality.value = state.quality;
}

function setSensitivity(value) {
  state.sensitivity = clamp(Number(value) || 1, 0.4, 3);
  syncSettingsUI();
  saveSettings();
}

function setQuality(value) {
  if (!['low', 'balanced', 'high'].includes(value)) return;
  state.quality = value;
  syncSettingsUI();
  saveSettings();
  applyQuality(value);
}

function applyQuality(value) {
  if (!renderer) return;
  const dpr = window.devicePixelRatio || 1;
  const ratio = value === 'high' ? Math.min(dpr, 1.5) : value === 'low' ? Math.min(dpr, 0.78) : Math.min(dpr, 1);
  renderer.setPixelRatio(ratio);
  if (world) world.applyQuality(value);
  resize();
}

function resize() {
  if (!renderer) return;
  const width = window.innerWidth;
  const height = window.innerHeight;
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  weapons.resize(width / height);
}

/* ------------------------------------------------------------------ */
/*  Events                                                              */
/* ------------------------------------------------------------------ */
function setupEvents() {
  window.addEventListener('resize', resize);
  window.addEventListener('contextmenu', (event) => event.preventDefault());
  document.addEventListener('pointerlockchange', onPointerLockChange);
  document.addEventListener('pointerlockerror', onPointerLockError);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && state.phase === 'playing') pauseGame();
  });
  window.addEventListener('blur', () => {
    if (state.phase === 'playing') pauseGame();
  });
  document.addEventListener('mousemove', (event) => {
    if (state.phase !== 'playing' || !state.pointerLocked) return;
    const scale = state.sensitivity * (camera.fov / 76);
    const dx = clamp(event.movementX || 0, -350, 350);
    const dy = clamp(event.movementY || 0, -350, 350);
    player.yaw -= dx * PLAYER_BASE_SENSITIVITY * scale;
    player.pitch = clamp(player.pitch - dy * PLAYER_BASE_SENSITIVITY * scale, -1.42, 1.42);
    input.lookDx += dx;
    input.lookDy += dy;
  });
  document.addEventListener('mousedown', (event) => {
    if (state.phase !== 'playing' || !state.pointerLocked) return;
    if (event.button === 0) {
      input.fireHeld = true;
      fireWeapon();
    } else if (event.button === 2) {
      input.adsHeld = true;
    }
    event.preventDefault();
  });
  document.addEventListener('mouseup', (event) => {
    if (event.button === 0) input.fireHeld = false;
    if (event.button === 2) input.adsHeld = false;
  });
  document.addEventListener('keydown', onKeyDown);
  document.addEventListener('keyup', onKeyUp);

  $('btn-deploy').addEventListener('click', () => beginSession());
  $('btn-resume').addEventListener('click', resumeFromPause);
  $('btn-pause-restart').addEventListener('click', restartFromPause);
  $('btn-to-menu').addEventListener('click', returnToMenu);
  $('btn-result-restart').addEventListener('click', () => beginSession());
  $('btn-result-menu').addEventListener('click', returnToMenu);
  for (const [rangeEl, outEl] of [[el.menuSensitivity, el.menuSensValue], [el.pauseSensitivity, el.pauseSensValue]]) {
    rangeEl.addEventListener('input', () => setSensitivity(rangeEl.value));
  }
  for (const selectEl of [el.menuQuality, el.pauseQuality]) {
    selectEl.addEventListener('change', () => {
      setQuality(selectEl.value);
      audio?.uiClick();
      showToast(`画质已切换为「${selectEl.options[selectEl.selectedIndex].text.split(' · ')[0]}」`);
    });
  }
  for (const button of document.querySelectorAll('button')) {
    button.addEventListener('pointerdown', () => audio?.uiClick());
  }
}

function onPointerLockChange() {
  const locked = document.pointerLockElement === el.canvas;
  state.pointerLocked = locked;
  if (!locked) {
    input.fireHeld = false;
    input.adsHeld = false;
    input.keys.clear();
    if (state.phase === 'playing') {
      pauseGame('鼠标已释放。调整设置或稍作休整，然后继续战斗。');
    }
  }
}

function onPointerLockError() {
  if (state.phase === 'playing') {
    pauseGame('浏览器暂时未能锁定鼠标，请稍等片刻后点击“继续行动”。');
  } else if (state.phase === 'paused') {
    el.pauseNote.textContent = '请稍等片刻，再次点击“继续行动”以锁定鼠标。';
    el.pauseNote.classList.add('error');
  }
}

function requestGameLock() {
  try {
    const result = el.canvas.requestPointerLock();
    if (result && typeof result.catch === 'function') {
      result.catch(() => {
        if (state.phase === 'playing') pauseGame('浏览器暂时未能锁定鼠标，请稍等片刻后点击“继续行动”。');
      });
    }
  } catch (error) {
    if (state.phase === 'playing') pauseGame('浏览器暂时未能锁定鼠标，请稍等片刻后点击“继续行动”。');
  }
}

function onKeyDown(event) {
  const code = event.code;
  if (state.phase === 'paused') {
    if (code === 'Enter') {
      event.preventDefault();
      resumeFromPause();
    } else if (code === 'Escape') {
      event.preventDefault();
    }
    return;
  }
  if (state.phase !== 'playing') return;
  const controlled = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight', 'Space', 'KeyC', 'KeyR', 'KeyF', 'KeyH', 'Digit1', 'Digit2', 'Tab', 'Escape'];
  if (controlled.includes(code)) event.preventDefault();
  if (code === 'Escape') {
    pauseGame();
    return;
  }
  if (code === 'Tab') {
    if (!el.mapModal.classList.contains('show')) el.mapModal.classList.add('show');
    return;
  }
  input.keys.add(code);
  if (event.repeat) return;
  if (code === 'KeyR') startReload();
  else if (code === 'Digit1') selectSlot(0);
  else if (code === 'Digit2') selectSlot(1);
  else if (code === 'KeyF') pickupNearest();
  else if (code === 'KeyH') startHeal();
  else if (code === 'KeyC') {
    if (player.healing <= 0) player.crouching = !player.crouching;
  } else if (code === 'Space') tryJump();
}

function onKeyUp(event) {
  if (event.code === 'Tab') {
    el.mapModal.classList.remove('show');
    if (state.phase === 'playing') event.preventDefault();
  }
  input.keys.delete(event.code);
}

/* ------------------------------------------------------------------ */
/*  Session lifecycle                                                   */
/* ------------------------------------------------------------------ */
function createZoneState() {
  return {
    center: { x: 0, z: 0 }, radius: INITIAL_ZONE_RADIUS,
    stageIndex: 0, stage: ZONE_STAGES[0], state: 'waiting', timer: ZONE_STAGES[0].wait, dps: 2,
    startRadius: INITIAL_ZONE_RADIUS, startX: 0, startZ: 0, shrinkDuration: 1,
  };
}

function resetGame() {
  state.playTime = 0;
  state.elapsed = 0;
  state.kills = 0;
  state.remaining = bots.length;
  state.shotsFired = 0;
  state.shotsHit = 0;
  state.damageDealt = 0;
  state.damageTaken = 0;
  state.headshots = 0;
  state.victoryCountdown = 0;
  state.resultCause = '';
  state.scoped = false;
  state.aiming = false;
  state.pointerLocked = document.pointerLockElement === el.canvas;

  player.x = 0;
  player.z = 48.5;
  player.feetY = 0;
  player.vy = 0;
  player.grounded = true;
  player.yaw = 0;
  player.pitch = -0.025;
  player.recoilPitch = 0;
  player.recoilYaw = 0;
  player.vx = 0;
  player.vz = 0;
  player.speed = 0;
  player.sprinting = false;
  player.crouching = false;
  player.eyeHeight = 1.68;
  player.bobPhase = 0;
  player.bobAmount = 0;
  player.stepDistance = 0;
  player.strafeInput = 0;
  player.strafeTilt = 0;
  player.health = 100;
  player.armor = { tier: 1, name: '一级防弹衣', durability: 80, maxDurability: 80, reduction: 0.3 };
  player.medkits = 2;
  player.healing = 0;
  player.healDuration = 2.4;
  player.nextDryFire = 0;

  input.keys.clear();
  input.fireHeld = false;
  input.adsHeld = false;
  input.lookDx = 0;
  input.lookDy = 0;
  nextFireTime = 0;
  pendingReloadSlot = null;
  wasReloading = false;
  landingDip = 0;
  hurtFlash = 0;
  zoneHurtFlash = 0;
  damageDirAngle = 0;
  lastZoneDpsTick = 0;

  slots = [
    { id: 'ar7', mag: WEAPON_DEFS.ar7.magSize, reserve: 90 },
    { id: 'p1911', mag: WEAPON_DEFS.p1911.magSize, reserve: 21 },
  ];
  currentSlot = 0;
  weapons.equipNow('ar7');
  weapons.ads = 0;
  weapons.switchTimer = 0;
  weapons.pendingId = null;
  weapons.reloadTimer = 0;
  weapons.kick = 0;
  weapons.flashTimer = 0;
  weapons.time = 0;

  zone = createZoneState();
  world.setZone(0, 0, INITIAL_ZONE_RADIUS);
  world.resetLoot();
  effects.clear();
  for (const bot of bots) bot.reset();

  camera.fov = 76;
  camera.rotation.set(player.pitch, player.yaw, 0);
  camera.position.set(player.x, player.feetY + player.eyeHeight, player.z);
  camera.updateProjectionMatrix();

  el.killfeed.replaceChildren();
  el.damageLayer.replaceChildren();
  el.scopeOverlay.classList.remove('active');
  el.hud.classList.remove('scoped', 'aiming');
  el.zoneWarning.classList.remove('show');
  el.interactPrompt.classList.remove('show');
  el.actionProgress.classList.remove('show');
  el.threat.classList.remove('show');
  el.toast.classList.remove('show');
  el.killBanner.classList.remove('show');
  el.hitmarker.classList.remove('show', 'head', 'kill');
  el.mapModal.classList.remove('show');
  el.hurtVignette.style.opacity = '0';
  el.zoneTint.style.opacity = '0';
  el.lowHealth.style.opacity = '0';
  el.damageDir.style.opacity = '0';
  clearTimeout(toastTimer);
  clearTimeout(killBannerTimer);
  updateWeaponHud();
  updateHud();
  if (world.mapCanvas && el.compass) {
    drawCompass(0);
    drawTacticalMap(el.minimap, false);
  }
}

function beginSession() {
  audio.init();
  audio.uiClick();
  resetGame();
  state.phase = 'playing';
  el.menu.classList.add('hidden');
  el.pause.classList.add('hidden');
  el.result.classList.add('hidden');
  el.mapModal.classList.remove('show');
  el.hud.classList.add('visible');
  el.hud.setAttribute('aria-hidden', 'false');
  audio.deploy();
  playDeployCurtain();
  lastTimestamp = performance.now();
  requestGameLock();
}

function playDeployCurtain() {
  clearTimeout(deployTimer);
  el.deployCurtain.classList.remove('run');
  void el.deployCurtain.offsetWidth;
  el.deployCurtain.classList.add('run');
  deployTimer = setTimeout(() => el.deployCurtain.classList.remove('run'), 1120);
}

function resumeFromPause() {
  if (state.phase !== 'paused') return;
  audio.init();
  audio.uiClick();
  state.phase = 'playing';
  el.pause.classList.add('hidden');
  el.hud.classList.add('visible');
  el.hud.setAttribute('aria-hidden', 'false');
  el.pauseNote.classList.remove('error');
  input.keys.clear();
  input.fireHeld = false;
  input.adsHeld = false;
  input.lookDx = 0;
  input.lookDy = 0;
  lastTimestamp = performance.now();
  requestGameLock();
}

function restartFromPause() {
  if (state.phase !== 'paused') return;
  audio.init();
  resetGame();
  state.phase = 'playing';
  el.pause.classList.add('hidden');
  el.hud.classList.add('visible');
  el.hud.setAttribute('aria-hidden', 'false');
  el.pauseNote.classList.remove('error');
  audio.deploy();
  playDeployCurtain();
  lastTimestamp = performance.now();
  requestGameLock();
}

function pauseGame(note = '') {
  if (state.phase !== 'playing') return;
  state.phase = 'paused';
  input.keys.clear();
  input.fireHeld = false;
  input.adsHeld = false;
  el.mapModal.classList.remove('show');
  el.hud.classList.remove('visible');
  el.hud.setAttribute('aria-hidden', 'true');
  el.pause.classList.remove('hidden');
  el.pauseNote.textContent = note || '鼠标已释放。调整设置或稍作休整，然后继续战斗。';
  el.pauseNote.classList.toggle('error', Boolean(note));
  syncSettingsUI();
  if (document.pointerLockElement) document.exitPointerLock();
}

function returnToMenu() {
  if (document.pointerLockElement) document.exitPointerLock();
  audio?.uiClick();
  clearTimeout(deployTimer);
  el.deployCurtain.classList.remove('run');
  state.phase = 'menu';
  state.pointerLocked = false;
  input.keys.clear();
  input.fireHeld = false;
  input.adsHeld = false;
  resetGame();
  el.hud.classList.remove('visible');
  el.hud.setAttribute('aria-hidden', 'true');
  el.pause.classList.add('hidden');
  el.result.classList.add('hidden');
  el.mapModal.classList.remove('show');
  el.menu.classList.remove('hidden');
  el.pauseNote.classList.remove('error');
  camera.near = 0.045;
  camera.updateProjectionMatrix();
}

/* ------------------------------------------------------------------ */
/*  Player actions                                                      */
/* ------------------------------------------------------------------ */
function tryJump() {
  if (state.phase !== 'playing' || !player.grounded) return;
  player.crouching = false;
  player.vy = 6.0;
  player.grounded = false;
  player.feetY += 0.012;
  audio.jump();
}

function getActiveDef() {
  return WEAPON_DEFS[slots[currentSlot].id];
}

function startReload(fromEmpty = false) {
  if (state.phase !== 'playing' || weapons.isSwitching || weapons.isReloading || player.healing > 0) return;
  const slot = slots[currentSlot];
  const def = WEAPON_DEFS[slot.id];
  if (slot.mag >= def.magSize) {
    if (!fromEmpty) showToast('弹匣已满');
    return;
  }
  if (slot.reserve <= 0) {
    if (!fromEmpty) {
      audio.deny();
      showToast('备用弹药不足 · 寻找弹药箱或空投补给');
    }
    return;
  }
  pendingReloadSlot = currentSlot;
  weapons.startReload(def.reloadTime);
  input.fireHeld = false;
  audio.reload(def.reloadTime, def.id);
}

function selectSlot(index) {
  if (state.phase !== 'playing' || index === currentSlot || weapons.isSwitching) return;
  if (index < 0 || index >= slots.length) return;
  if (player.healing > 0) {
    showToast('正在使用急救包，无法切换武器');
    return;
  }
  currentSlot = index;
  pendingReloadSlot = null;
  input.fireHeld = false;
  input.adsHeld = false;
  weapons.startSwitch(slots[index].id);
  audio.switchWeapon();
  updateWeaponHud();
}

function startHeal() {
  if (state.phase !== 'playing' || player.healing > 0 || weapons.isSwitching) return;
  if (player.health >= 100) {
    showToast('生命值已满');
    return;
  }
  if (player.medkits <= 0) {
    audio.deny();
    showToast('没有急救包了 · 搜索室内与补给站');
    return;
  }
  weapons.cancelReload();
  pendingReloadSlot = null;
  input.fireHeld = false;
  input.adsHeld = false;
  player.healing = player.healDuration;
  audio.heal();
}

function lootLabel(item) {
  switch (item.type) {
    case 'ammo_ar': return `5.56 mm 弹药 ×${item.amount}`;
    case 'medkit': return `急救包 ×${item.amount}`;
    case 'armor_2': return '二级防弹衣';
    case 'weapon_m24': return 'M24 精确射手步枪 · 7.62 mm';
    default: return '物资';
  }
}

function nearestLoot() {
  return world.nearestLoot({ x: player.x, y: player.feetY + 0.85, z: player.z }, 3.05);
}

function pickupNearest() {
  if (state.phase !== 'playing') return;
  const item = nearestLoot();
  if (!item) return;
  let picked = false;
  if (item.type === 'ammo_ar') {
    const slot = slots[0];
    const def = WEAPON_DEFS.ar7;
    if (slot.reserve >= def.reserveMax) {
      audio.deny();
      showToast('5.56 mm 弹药已达携带上限');
      return;
    }
    const added = Math.min(item.amount, def.reserveMax - slot.reserve);
    slot.reserve += added;
    showToast(`获得 5.56 mm 弹药 ×${added}`);
    addFeed([{ tag: true, cls: 'loot', text: '补给' }, { text: `你 获得 5.56 mm 弹药 ×${added}` }]);
    picked = true;
  } else if (item.type === 'medkit') {
    if (player.medkits >= 5) {
      audio.deny();
      showToast('急救包已达携带上限（5）');
      return;
    }
    const added = Math.min(item.amount, 5 - player.medkits);
    player.medkits += added;
    showToast(`获得 急救包 ×${added}`);
    addFeed([{ tag: true, cls: 'loot', text: '补给' }, { text: `你 获得 急救包 ×${added}` }]);
    picked = true;
  } else if (item.type === 'armor_2') {
    if (player.armor.tier === 2 && player.armor.durability >= 100) {
      audio.deny();
      showToast('二级防弹衣状态已满');
      return;
    }
    player.armor = { tier: 2, name: '二级防弹衣', durability: 100, maxDurability: 100, reduction: 0.4 };
    showToast('已装备 二级防弹衣 · 伤害减免 40%');
    addFeed([{ tag: true, cls: 'loot', text: '装备' }, { text: '你 装备了 二级防弹衣' }]);
    picked = true;
  } else if (item.type === 'weapon_m24') {
    const hasM24 = slots.some((slot) => slot.id === 'm24');
    if (hasM24) {
      const sniper = slots.find((slot) => slot.id === 'm24');
      const max = WEAPON_DEFS.m24.reserveMax;
      if (sniper.reserve >= max) {
        audio.deny();
        showToast('7.62 mm 弹药已满');
        return;
      }
      const added = Math.min(item.amount, max - sniper.reserve);
      sniper.reserve += added;
      showToast(`获得 7.62 mm 弹药 ×${added}`);
      addFeed([{ tag: true, cls: 'loot', text: '补给' }, { text: `你 获得 7.62 mm 弹药 ×${added}` }]);
    } else {
      slots[1] = { id: 'm24', mag: WEAPON_DEFS.m24.magSize, reserve: item.amount };
      if (currentSlot === 1) {
        weapons.equipNow('m24');
        weapons.ads = 0;
        input.adsHeld = false;
      }
      showToast('获得 M24 精确射手步枪 · 已替换副武器');
      addFeed([{ tag: true, cls: 'loot', text: '空投' }, { text: '你 获得了 M24 精确射手步枪' }]);
    }
    world.openAirdrop();
    picked = true;
  }
  if (!picked) return;
  audio.pickup();
  item.taken = true;
  item.group.visible = false;
  updateWeaponHud();
  updateHud();
}

/* ------------------------------------------------------------------ */
/*  Combat                                                              */
/* ------------------------------------------------------------------ */
function currentSpread() {
  const def = getActiveDef();
  const speedRatio = clamp(player.speed / 8.1, 0, 1.15);
  let spread = lerp(def.baseSpread + speedRatio * def.moveSpread, def.adsSpread + speedRatio * def.moveSpread * 0.35, weapons.ads);
  if (!player.grounded) spread += 0.028;
  if (player.crouching) spread *= 0.64;
  return Math.max(0, spread);
}

function resolveShot(origin, direction, maxRange) {
  const wh = world.raycastWorld(origin, direction, maxRange);
  let bestT = wh.t;
  let kind = wh.t < Infinity ? 'world' : 'none';
  let bot = null;
  let head = false;
  const bh = raycastBots(bots, origin, direction, Math.min(bestT, maxRange));
  if (bh && bh.t < bestT) {
    bestT = bh.t;
    kind = 'bot';
    bot = bh.bot;
    head = bh.head;
  }
  const distance = bestT < Infinity ? bestT : maxRange;
  const point = origin.clone().addScaledVector(direction, distance);
  return { kind, t: distance, point, bot, head, collider: wh.collider || null, ground: wh.ground };
}

function fireWeapon() {
  if (state.phase !== 'playing' || player.health <= 0) return false;
  if (weapons.isSwitching || weapons.isReloading || player.healing > 0) return false;
  if (weapons.currentId !== slots[currentSlot].id) return false;
  if (state.playTime < nextFireTime) return false;
  const slot = slots[currentSlot];
  const def = WEAPON_DEFS[slot.id];
  if (slot.mag <= 0) {
    if (state.playTime >= player.nextDryFire) {
      player.nextDryFire = state.playTime + 0.32;
      audio.empty();
      if (slot.reserve > 0) startReload(true);
    }
    return false;
  }
  slot.mag -= 1;
  state.shotsFired += 1;
  nextFireTime = state.playTime + def.fireRate;

  const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
  const right = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
  const up = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
  const spread = currentSpread();
  const radius = Math.sqrt(Math.random()) * Math.tan(spread);
  const angle = Math.random() * TAU;
  const direction = forward.clone().addScaledVector(right, Math.cos(angle) * radius).addScaledVector(up, Math.sin(angle) * radius).normalize();
  const origin = camera.position.clone();
  const hit = resolveShot(origin, direction, def.range);

  const muzzle = origin.clone().addScaledVector(forward, 0.72).addScaledVector(right, lerp(0.205, 0.008, weapons.ads)).addScaledVector(up, lerp(-0.165, -0.108, weapons.ads));
  effects.tracer(muzzle, hit.point, def.tracerColor, def.id === 'm24' ? 0.035 : 0.023, def.id === 'm24' ? 0.11 : 0.06);
  effects.muzzleSmoke(muzzle, forward);
  weapons.fire(def.id);
  audio.gunshot(def.id);

  const adsMul = lerp(1, 0.7, weapons.ads);
  const stanceMul = player.crouching ? 0.82 : 1;
  player.recoilPitch = Math.min(0.26, player.recoilPitch + def.recoilPitch * adsMul * stanceMul * (0.86 + Math.random() * 0.28));
  player.recoilYaw += (Math.random() * 2 - 1) * def.recoilYaw * adsMul * stanceMul;

  for (const bot of bots) {
    if (bot.alive) bot.hear(player.x, player.z, state.playTime, 56);
  }

  if (hit.kind === 'bot' && hit.bot) {
    const raw = def.damage * (hit.head ? def.headMultiplier : 1);
    const result = hit.bot.takeDamage(raw, hit.head, state.playTime, player);
    state.damageDealt += result.dealt;
    state.shotsHit += 1;
    spawnDamageNumber(result.dealt, hit.head, result.killed);
    showHitmarker(hit.head, result.killed);
    audio.hitmarker(hit.head);
    effects.impact(hit.point, 'spark', 0xffbd86);
    if (result.killed) handleBotKilled(hit.bot, { byZone: false, headshot: hit.head, weapon: def });
  } else if (hit.kind === 'world') {
    const metalKinds = ['container', 'canopy', 'pillar', 'pump', 'shed', 'pole', 'airdrop'];
    const isMetal = hit.collider && metalKinds.includes(hit.collider.kind);
    if (isMetal) effects.impact(hit.point, 'spark', 0xffc58b);
    else effects.impact(hit.point, 'dust', hit.ground ? 0xbda987 : 0xbeb39e);
  }
  updateHud();
  return true;
}

function handleBotHit(rawDamage, bot, time) {
  if (state.phase !== 'playing') return;
  if (bot) {
    const attackerBearing = Math.atan2(bot.x - player.x, -(bot.z - player.z));
    damageDirAngle = attackerBearing + player.yaw + player.recoilYaw;
  }
  damagePlayer(rawDamage, bot, { isZone: false });
}

function damagePlayer(raw, attacker, options = {}) {
  if (state.phase !== 'playing' || player.health <= 0) return 0;
  if (debugGodMode && !options.isZone) return 0;
  const isZone = Boolean(options.isZone);
  let damage = raw;
  const armorWasAlive = player.armor.durability > 0;
  if (!isZone && player.armor.durability > 0) {
    const absorbed = damage * player.armor.reduction;
    player.armor.durability = Math.max(0, player.armor.durability - absorbed * 0.72);
    damage -= absorbed;
  }
  player.health = Math.max(0, player.health - damage);
  state.damageTaken += damage;
  if (isZone) {
    zoneHurtFlash = Math.min(1, zoneHurtFlash + raw * 0.22);
    if (state.playTime >= lastZoneDpsTick) {
      audio.zoneHurt();
      lastZoneDpsTick = state.playTime + 0.85;
    }
  } else {
    hurtFlash = Math.min(1, hurtFlash + 0.46 + raw * 0.022);
    audio.hurt();
    if (armorWasAlive && player.armor.durability <= 0) showToast('防弹衣已损坏 · 尽快搜索新的护甲');
  }
  updateHud();
  if (player.health <= 0) {
    endGame(false, isZone ? 'zone' : attacker?.config?.name || '敌人');
  }
  return raw;
}

function handleBotKilled(bot, info) {
  state.remaining = Math.max(0, state.remaining - 1);
  if (info.byZone) {
    addFeed([{ tag: true, cls: 'zone', text: '电磁禁区' }, { text: `吞噬了 ${bot.config.name}` }]);
  } else {
    state.kills += 1;
    if (info.headshot) state.headshots += 1;
    addFeed([{ text: '你' }, { tag: true, cls: info.headshot ? 'head' : '', text: info.headshot ? '爆头' : (info.weapon?.shortName || '击杀') }, { text: `淘汰 ${bot.config.name}` }]);
    audio.killed();
    showKillBanner();
  }
  updateHud();
  if (state.remaining === 0) {
    state.victoryCountdown = 0.95;
    showToast('战区已肃清 · 正在确认战果…');
  }
}

function showHitmarker(headshot, killed) {
  el.hitmarker.classList.remove('show', 'head', 'kill');
  void el.hitmarker.offsetWidth;
  el.hitmarker.classList.add('show');
  if (headshot) el.hitmarker.classList.add('head');
  if (killed) el.hitmarker.classList.add('kill');
}

function spawnDamageNumber(amount, headshot, killed) {
  const node = document.createElement('span');
  node.className = `damage-number${headshot ? ' head' : ''}${killed ? ' kill' : ''}`;
  node.textContent = String(Math.round(amount));
  node.style.setProperty('--dx', `${Math.round((Math.random() - 0.5) * 62)}px`);
  node.style.marginTop = `${Math.round((Math.random() - 0.5) * 15)}px`;
  el.damageLayer.appendChild(node);
  while (el.damageLayer.children.length > 14) el.damageLayer.firstElementChild.remove();
  setTimeout(() => node.remove(), 900);
}

function showKillBanner() {
  el.killBanner.classList.remove('show');
  void el.killBanner.offsetWidth;
  el.killBanner.classList.add('show');
  clearTimeout(killBannerTimer);
  killBannerTimer = setTimeout(() => el.killBanner.classList.remove('show'), 1700);
}

function showToast(text) {
  el.toast.textContent = text;
  el.toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.toast.classList.remove('show'), 2600);
}

function addFeed(parts, duration = 5000) {
  const entry = document.createElement('div');
  entry.className = 'feed-entry';
  for (const part of parts) {
    const span = document.createElement('span');
    if (part.tag) span.className = `feed-tag ${part.cls || ''}`.trim();
    span.textContent = part.text;
    entry.appendChild(span);
  }
  el.killfeed.appendChild(entry);
  while (el.killfeed.children.length > 5) el.killfeed.firstElementChild.remove();
  setTimeout(() => {
    if (!entry.isConnected) return;
    entry.classList.add('out');
    setTimeout(() => entry.remove(), 380);
  }, duration);
}

function endGame(victory, cause = 'combat') {
  if (state.phase !== 'playing') return;
  state.phase = victory ? 'victory' : 'defeat';
  state.resultCause = cause;
  input.keys.clear();
  input.fireHeld = false;
  input.adsHeld = false;
  el.mapModal.classList.remove('show');
  el.hud.classList.remove('visible', 'scoped', 'aiming');
  el.hud.setAttribute('aria-hidden', 'true');
  el.scopeOverlay.classList.remove('active');
  if (document.pointerLockElement) document.exitPointerLock();

  const accuracy = state.shotsFired > 0 ? Math.round((state.shotsHit / state.shotsFired) * 100) : 0;
  let rating = 'C';
  let rankLabel = '仍需磨炼';
  if (victory) {
    if (accuracy >= 42 && state.kills >= 5) {
      rating = 'S';
      rankLabel = '战区传说';
    } else if (accuracy >= 30) {
      rating = 'A';
      rankLabel = '精英干员';
    } else {
      rating = 'B';
      rankLabel = '最后的幸存者';
    }
  } else if (state.kills >= 4) {
    rating = 'B';
    rankLabel = '顽强抵抗';
  } else if (state.kills >= 2) {
    rating = 'C';
    rankLabel = '合格战士';
  }

  el.result.classList.toggle('defeat', !victory);
  el.resultTopline.textContent = victory ? 'AFTER ACTION REPORT · VICTORY' : 'AFTER ACTION REPORT · KIA';
  el.resultKicker.textContent = victory ? 'MISSION COMPLETE · LAST ONE STANDING' : 'OPERATION FAILED · SIGNAL LOST';
  el.resultTitle.textContent = victory ? '胜者为王' : '行动失败';
  if (victory) {
    el.resultSubtitle.textContent = '暮光岛演习完成，你是最后的幸存者。电磁风暴退去，撤离直升机已抵达。';
  } else if (cause === 'zone') {
    el.resultSubtitle.textContent = '你被电磁禁区吞噬了。留意顶部的缩圈倒计时，下一次提前向白色安全区转移。';
  } else {
    el.resultSubtitle.textContent = '你倒在了暮光岛上。利用掩体、急救包和空投补给，再战一局。';
  }
  el.statKills.textContent = String(state.kills);
  el.statAccuracy.textContent = `${accuracy}%`;
  el.statDamage.textContent = String(Math.round(state.damageDealt));
  el.statTime.textContent = formatTime(state.elapsed);
  el.resultRank.innerHTML = `<span>作战评级</span><b>${rating}</b><small>${rankLabel}</small>`;
  el.result.classList.remove('hidden');
  if (victory) audio.victory();
  else audio.defeat();
}

/* ------------------------------------------------------------------ */
/*  Simulation                                                          */
/* ------------------------------------------------------------------ */
function updateHealing(dt) {
  if (player.healing <= 0) return;
  player.healing -= dt;
  if (player.healing <= 0) {
    player.healing = 0;
    const missing = 100 - player.health;
    const healed = Math.min(55, missing);
    player.medkits = Math.max(0, player.medkits - 1);
    player.health = Math.min(100, player.health + 55);
    showToast(`已使用急救包 · 生命值 +${Math.round(healed)}`);
  }
}

function updatePlayer(dt) {
  const keys = input.keys;
  const forwardInput = ((keys.has('KeyW') || keys.has('ArrowUp')) ? 1 : 0) - ((keys.has('KeyS') || keys.has('ArrowDown')) ? 1 : 0);
  const strafeInput = ((keys.has('KeyD') || keys.has('ArrowRight')) ? 1 : 0) - ((keys.has('KeyA') || keys.has('ArrowLeft')) ? 1 : 0);
  const len = Math.hypot(forwardInput, strafeInput);
  const iz = len > 0 ? forwardInput / len : 0;
  const ix = len > 0 ? strafeInput / len : 0;
  const wantsAds = input.adsHeld && player.healing <= 0 && player.health > 0;
  const wantsSprint = (keys.has('ShiftLeft') || keys.has('ShiftRight')) && forwardInput > 0.1 && !wantsAds && !player.crouching && player.healing <= 0;
  let targetSpeed = player.crouching ? 2.25 : wantsSprint ? 8.1 : wantsAds ? 3.3 : 5.15;
  if (player.healing > 0) targetSpeed *= 0.55;
  if (!player.grounded) targetSpeed *= 0.94;
  const sinY = Math.sin(player.yaw);
  const cosY = Math.cos(player.yaw);
  const wishX = (-sinY) * iz + cosY * ix;
  const wishZ = (-cosY) * iz + (-sinY) * ix;
  const accel = player.grounded ? (len > 0 ? 15 : 18) : 4.2;
  player.vx = damp(player.vx, wishX * targetSpeed, accel, dt);
  player.vz = damp(player.vz, wishZ * targetSpeed, accel, dt);
  if (Math.hypot(player.vx, player.vz) < 0.015) {
    player.vx = 0;
    player.vz = 0;
  }
  const oldX = player.x;
  const oldZ = player.z;
  const bodyHeight = player.crouching ? 1.28 : 1.8;
  const [nx, nz] = world.moveCircle(player.x, player.z, player.vx * dt, player.vz * dt, player.radius, player.feetY, bodyHeight, STEP_HEIGHT);
  player.x = nx;
  player.z = nz;
  const movedX = nx - oldX;
  const movedZ = nz - oldZ;
  const actualSpeed = Math.hypot(movedX, movedZ) / Math.max(dt, 0.0001);
  player.speed = actualSpeed;
  player.sprinting = wantsSprint && actualSpeed > 5.5;

  let ground = world.supportHeight(player.x, player.z, player.radius, player.feetY + STEP_HEIGHT + 0.02);
  if (player.grounded) {
    if (ground >= player.feetY - 0.09 && ground - player.feetY <= STEP_HEIGHT + 0.02) {
      player.feetY = ground;
      player.vy = 0;
    } else {
      player.grounded = false;
    }
  }
  if (!player.grounded) {
    player.vy -= 16.5 * dt;
    player.feetY += player.vy * dt;
    if (player.vy <= 0 && player.feetY <= ground) {
      const impact = -player.vy;
      player.feetY = ground;
      player.vy = 0;
      player.grounded = true;
      if (impact > 2.4) {
        audio.land(clamp(impact * 0.018, 0.06, 0.19));
        landingDip = Math.min(0.1, impact * 0.014);
      }
    }
  }
  if (player.feetY < 0) {
    player.feetY = 0;
    player.vy = 0;
    player.grounded = true;
  }
  player.eyeHeight = damp(player.eyeHeight, player.crouching ? 1.1 : 1.68, 13, dt);
  if (player.grounded && actualSpeed > 0.7) {
    player.bobPhase += dt * (player.sprinting ? 13 : Math.max(7, actualSpeed * 1.75));
    player.bobAmount = damp(player.bobAmount, player.crouching ? 0.35 : wantsAds ? 0.28 : player.sprinting ? 1.2 : 0.8, 10, dt);
  } else {
    player.bobAmount = damp(player.bobAmount, 0, 9, dt);
  }
  if (player.grounded && actualSpeed > 1.2) {
    player.stepDistance += actualSpeed * dt;
    const stride = player.crouching ? 2.55 : player.sprinting ? 3.0 : 2.2;
    if (player.stepDistance > stride) {
      player.stepDistance = 0;
      audio.footstep(player.crouching ? 0.032 : player.sprinting ? 0.105 : 0.07);
    }
  } else {
    player.stepDistance = Math.min(player.stepDistance, 1.0);
  }
  player.strafeInput = ix;
  player.strafeTilt = damp(player.strafeTilt, -ix * 0.012 * clamp(actualSpeed / 5.15, 0, 1), 9, dt);
  player.recoilPitch = damp(player.recoilPitch, 0, 5.4, dt);
  player.recoilYaw = damp(player.recoilYaw, 0, 5.4, dt);
  landingDip = damp(landingDip, 0, 11, dt);
  hurtFlash = Math.max(0, hurtFlash - dt * 1.9);
  zoneHurtFlash = Math.max(0, zoneHurtFlash - dt * 1.6);
}

function updateZone(dt) {
  if (zone.state === 'waiting') {
    zone.timer -= dt;
    if (zone.timer <= 0) {
      zone.state = 'shrinking';
      zone.startRadius = zone.radius;
      zone.startX = zone.center.x;
      zone.startZ = zone.center.z;
      zone.shrinkDuration = zone.stage.shrink;
      zone.timer = zone.stage.shrink;
      zone.dps = zone.stage.dps;
    }
  } else if (zone.state === 'shrinking') {
    zone.timer -= dt;
    const progress = clamp(1 - zone.timer / zone.shrinkDuration, 0, 1);
    const eased = progress * progress * (3 - 2 * progress);
    zone.radius = lerp(zone.startRadius, zone.stage.radius, eased);
    zone.center.x = lerp(zone.startX, zone.stage.cx, eased);
    zone.center.z = lerp(zone.startZ, zone.stage.cz, eased);
    if (zone.timer <= 0) {
      zone.radius = zone.stage.radius;
      zone.center.x = zone.stage.cx;
      zone.center.z = zone.stage.cz;
      zone.stageIndex += 1;
      if (zone.stageIndex < ZONE_STAGES.length) {
        zone.stage = ZONE_STAGES[zone.stageIndex];
        zone.state = 'waiting';
        zone.timer = zone.stage.wait;
      } else {
        zone.state = 'final';
        zone.timer = 0;
      }
    }
  }
  world.setZone(zone.center.x, zone.center.z, zone.radius);
}

function updateWeaponsAndCamera(dt) {
  const def = getActiveDef();
  const speedRatio = clamp(player.speed / 5.15, 0, 1.3);
  const reloadingBefore = weapons.isReloading;
  weapons.update(dt, {
    ads: input.adsHeld && player.healing <= 0 && player.health > 0,
    lookDx: input.lookDx,
    lookDy: input.lookDy,
    speedRatio,
    sprinting: player.sprinting,
    bobPhase: player.bobPhase,
    healing: player.healing > 0,
  });
  input.lookDx = 0;
  input.lookDy = 0;

  if (reloadingBefore && !weapons.isReloading && pendingReloadSlot !== null && !weapons.isSwitching && weapons.currentId === slots[pendingReloadSlot].id) {
    const slot = slots[pendingReloadSlot];
    const loadedDef = WEAPON_DEFS[slot.id];
    const needed = loadedDef.magSize - slot.mag;
    const taken = Math.min(needed, slot.reserve);
    slot.mag += taken;
    slot.reserve -= taken;
    pendingReloadSlot = null;
    updateWeaponHud();
  }

  const targetFov = lerp(def.hipFov, def.adsFov, weapons.ads);
  camera.fov = damp(camera.fov, targetFov, 12, dt);
  camera.updateProjectionMatrix();
  const camYaw = player.yaw + player.recoilYaw;
  const rightX = Math.cos(camYaw);
  const rightZ = -Math.sin(camYaw);
  const bobAmount = player.bobAmount * (player.grounded ? 1 : 0.25);
  const bobY = Math.sin(player.bobPhase * 2) * 0.02 * bobAmount;
  const bobX = Math.sin(player.bobPhase) * 0.013 * bobAmount;
  camera.position.set(player.x + rightX * bobX, player.feetY + player.eyeHeight + bobY - landingDip, player.z + rightZ * bobX);
  camera.rotation.set(
    player.pitch + player.recoilPitch + Math.cos(player.bobPhase * 2) * 0.0018 * bobAmount,
    camYaw,
    player.strafeTilt + Math.sin(player.bobPhase) * 0.002 * bobAmount,
  );
  camera.updateMatrixWorld();

  const scoped = def.scoped && weapons.ads > 0.84 && weapons.currentId === def.id && !weapons.isSwitching;
  const aiming = weapons.ads > 0.52 && !scoped;
  if (scoped !== state.scoped || aiming !== state.aiming) {
    state.scoped = scoped;
    state.aiming = aiming;
    el.scopeOverlay.classList.toggle('active', scoped);
    el.hud.classList.toggle('scoped', scoped);
    el.hud.classList.toggle('aiming', aiming);
  }
  if (scoped) {
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
    const hit = resolveShot(camera.position, forward, 180);
    el.scopeRange.textContent = hit.kind === 'none' ? 'RANGE  --- m' : `RANGE  ${Math.round(hit.t).toString().padStart(3, '0')} m`;
  }
}

function simulate(dt) {
  state.playTime += dt;
  state.elapsed += dt;
  updateZone(dt);
  updateHealing(dt);
  updatePlayer(dt);
  updateWeaponsAndCamera(dt);
  if (input.fireHeld && getActiveDef().auto) fireWeapon();
  for (const bot of bots) {
    if (state.phase !== 'playing') break;
    bot.update(dt, state.playTime, player, zone, camera);
  }
  if (state.phase !== 'playing') return;
  const dist = Math.hypot(player.x - zone.center.x, player.z - zone.center.z);
  const outside = dist > zone.radius - 0.08;
  if (outside) {
    damagePlayer(zone.dps * dt, null, { isZone: true });
    if (state.phase !== 'playing') return;
  }
  for (const bot of bots) {
    if (!bot.alive) continue;
    if (Math.hypot(bot.x - zone.center.x, bot.z - zone.center.z) > zone.radius + 0.12) {
      const result = bot.applyZoneDamage(zone.dps * dt * 1.35, state.playTime);
      if (result.killed) handleBotKilled(bot, { byZone: true });
    }
  }
  if (state.phase === 'playing' && state.remaining === 0) {
    state.victoryCountdown -= dt;
    if (state.victoryCountdown <= 0) {
      endGame(true, 'victory');
      return;
    }
  }
  updateHud();
}

/* ------------------------------------------------------------------ */
/*  HUD rendering                                                       */
/* ------------------------------------------------------------------ */
function updateWeaponHud() {
  const slot = slots[currentSlot];
  const def = WEAPON_DEFS[slot.id];
  el.weaponName.textContent = def.name;
  el.weaponType.textContent = `${def.type} · ${def.ammoLabel}`;
  el.fireMode.textContent = def.auto ? '全自动' : '单发';
  el.weaponSilhouette.innerHTML = WEAPON_SVGS[slot.id] || WEAPON_SVGS.ar7;
  el.slot1.classList.toggle('active', currentSlot === 0);
  el.slot2.classList.toggle('active', currentSlot === 1);
  el.slot2Name.textContent = WEAPON_DEFS[slots[1].id].shortName;
  el.ammoMag.textContent = String(slot.mag);
  el.ammoReserve.textContent = String(slot.reserve);
  el.ammoBox.classList.toggle('low', slot.mag <= Math.ceil(def.magSize * 0.25));
}

function formatCoord(value) {
  const rounded = Math.round(value);
  return `${rounded < 0 ? '-' : '+'}${String(Math.abs(rounded)).padStart(2, '0')}`;
}

function updateHud() {
  if (!world || !zone) return;
  el.aliveCount.textContent = String(state.remaining).padStart(2, '0');
  el.kills.textContent = String(state.kills);

  const health = clamp(player.health, 0, 100);
  el.healthFill.style.width = `${health}%`;
  el.healthFill.classList.toggle('low', health <= 30);
  el.healthTrack.classList.toggle('low', health <= 30);
  el.healthValue.textContent = String(Math.max(0, Math.ceil(health)));
  el.armorLabel.textContent = player.armor.durability > 0 ? player.armor.name : '防弹衣已损坏';
  el.armorLabel.classList.toggle('broken', player.armor.durability <= 0);
  const armorRatio = clamp(player.armor.durability / player.armor.maxDurability, 0, 1);
  el.armorFill.style.width = `${armorRatio * 100}%`;
  el.armorTrack.classList.toggle('empty', player.armor.durability <= 0);
  el.armorValue.textContent = player.armor.durability > 0 ? `护甲 ${Math.ceil(player.armor.durability)} / ${player.armor.maxDurability}` : '护甲已损坏';
  el.medkitsLabel.textContent = String(player.medkits);

  const slot = slots[currentSlot];
  const def = WEAPON_DEFS[slot.id];
  el.ammoMag.textContent = String(slot.mag);
  el.ammoReserve.textContent = String(slot.reserve);
  el.ammoBox.classList.toggle('low', slot.mag <= Math.ceil(def.magSize * 0.25) || weapons.isReloading);

  const bearing = ((-(player.yaw + player.recoilYaw) * 180) / Math.PI % 360 + 360) % 360;
  drawCompass(bearing);
  drawTacticalMap(el.minimap, false);
  if (el.mapModal.classList.contains('show')) drawTacticalMap(el.bigMap, true);

  if (zone.state === 'waiting') {
    el.zonePill.classList.remove('shrinking');
    el.zoneLabel.textContent = zone.stageIndex === 0 ? '首次缩圈倒计时' : `第 ${zone.stageIndex + 1} 阶段 · 缩圈倒计时`;
    el.zoneTime.textContent = formatTime(zone.timer);
  } else if (zone.state === 'shrinking') {
    el.zonePill.classList.add('shrinking');
    el.zoneLabel.textContent = '电磁禁区正在收缩';
    el.zoneTime.textContent = formatTime(zone.timer);
  } else {
    el.zonePill.classList.remove('shrinking');
    el.zoneLabel.textContent = '安全区已锁定 · 最终决战';
    el.zoneTime.textContent = 'FINAL';
  }
  const outside = Math.hypot(player.x - zone.center.x, player.z - zone.center.z) > zone.radius - 0.08;
  el.zoneWarning.classList.toggle('show', outside && state.phase === 'playing');
  el.zoneDps.textContent = `-${zone.dps} / 秒`;
  el.threat.classList.toggle('show', bots.some((bot) => bot.alive && bot.state === 'engage'));
  el.minimapCoords.textContent = `X ${formatCoord(player.x)} · Z ${formatCoord(player.z)}`;
  if (el.mapModal.classList.contains('show')) el.bigMapStatus.textContent = `${el.zoneLabel.textContent} · ${el.zoneTime.textContent} · 存活 ${state.remaining}`;

  el.hurtVignette.style.opacity = clamp(hurtFlash, 0, 1).toFixed(3);
  el.zoneTint.style.opacity = outside ? clamp(0.52 + Math.sin(state.time * 2.3) * 0.08 + zoneHurtFlash * 0.26, 0, 1).toFixed(3) : '0';
  const lowOpacity = player.health > 0 && player.health < 35 ? 0.28 + (1 - player.health / 35) * 0.36 + Math.sin(state.time * 5.2) * 0.06 : 0;
  el.lowHealth.style.opacity = clamp(lowOpacity, 0, 1).toFixed(3);
  el.damageDir.style.opacity = clamp(hurtFlash * 0.95, 0, 1).toFixed(3);
  el.damageDir.style.transform = `rotate(${damageDirAngle}rad)`;

  const spread = currentSpread();
  const gap = clamp(4 + spread * 850, 3.5, 28);
  el.hud.style.setProperty('--c-gap', `${gap.toFixed(1)}px`);

  const near = nearestLoot();
  if (near) {
    el.interactText.textContent = `${near.type === 'weapon_m24' ? '开启空投补给 · ' : '拾取 '}${lootLabel(near)}`;
    el.interactPrompt.classList.add('show');
  } else {
    el.interactPrompt.classList.remove('show');
  }

  if (weapons.isReloading) {
    el.actionProgress.classList.add('show');
    el.actionText.textContent = '换弹中';
    el.actionTime.textContent = `${weapons.reloadTimer.toFixed(1)}s`;
    el.actionFill.style.width = `${clamp(weapons.reloadProgress * 100, 0, 100)}%`;
  } else if (player.healing > 0) {
    el.actionProgress.classList.add('show');
    el.actionText.textContent = '使用急救包';
    el.actionTime.textContent = `${player.healing.toFixed(1)}s`;
    el.actionFill.style.width = `${clamp((1 - player.healing / player.healDuration) * 100, 0, 100)}%`;
  } else {
    el.actionProgress.classList.remove('show');
  }

  if (state.phase !== 'playing') {
    el.scopeOverlay.classList.remove('active');
    el.hurtVignette.style.opacity = '0';
    el.zoneTint.style.opacity = '0';
    el.lowHealth.style.opacity = '0';
    el.damageDir.style.opacity = '0';
  }
}

function drawCompass(bearingDeg) {
  const canvas = el.compass;
  const ctx = canvas.getContext('2d');
  const W = canvas.width;
  const H = canvas.height;
  ctx.clearRect(0, 0, W, H);
  const ppd = W / 112;
  const cx = W / 2;
  const cardinals = { 0: '北', 45: '东北', 90: '东', 135: '东南', 180: '南', 225: '西南', 270: '西', 315: '西北' };
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let deg = 0; deg < 360; deg += 5) {
    const delta = ((deg - bearingDeg + 540) % 360) - 180;
    if (Math.abs(delta) > 56) continue;
    const x = cx + delta * ppd;
    const fade = clamp(1 - (Math.abs(delta) - 40) / 16, 0, 1);
    const cardinal = deg % 45 === 0;
    const major = deg % 15 === 0;
    ctx.globalAlpha = fade;
    ctx.strokeStyle = cardinal ? 'rgba(255,144,85,.96)' : major ? 'rgba(246,239,221,.85)' : 'rgba(219,222,206,.45)';
    ctx.lineWidth = deg === 0 ? 5 : cardinal ? 3.6 : major ? 2.4 : 1.5;
    ctx.beginPath();
    const tickHeight = cardinal ? 32 : major ? 24 : 13;
    ctx.moveTo(x, H - 20);
    ctx.lineTo(x, H - 20 - tickHeight);
    ctx.stroke();
    if (cardinal) {
      ctx.font = `700 ${deg % 90 === 0 ? 40 : 33}px "Microsoft YaHei UI","Microsoft YaHei",sans-serif`;
      ctx.fillStyle = deg % 90 === 0 ? '#f7efda' : '#e7bd99';
      ctx.shadowColor = 'rgba(0,0,0,.9)';
      ctx.shadowBlur = 8;
      ctx.fillText(cardinals[deg], x, 47);
      ctx.shadowBlur = 0;
    } else if (major) {
      ctx.font = '500 23px "Bahnschrift","Consolas",monospace';
      ctx.fillStyle = 'rgba(232,232,216,.84)';
      ctx.shadowColor = 'rgba(0,0,0,.85)';
      ctx.shadowBlur = 6;
      ctx.fillText(String(deg).padStart(3, '0'), x, 51);
      ctx.shadowBlur = 0;
    }
  }
  ctx.globalAlpha = 1;
  const grad = ctx.createLinearGradient(0, 0, 0, 30);
  grad.addColorStop(0, '#ffc18b');
  grad.addColorStop(1, '#ff6b2c');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(cx - 10, 2);
  ctx.lineTo(cx + 10, 2);
  ctx.lineTo(cx, 23);
  ctx.closePath();
  ctx.fill();
  ctx.shadowColor = 'rgba(0,0,0,.5)';
  ctx.shadowBlur = 5;
  ctx.fillStyle = 'rgba(255,125,64,.92)';
  ctx.fillRect(cx - 3, H - 31, 6, 15);
  ctx.shadowBlur = 0;
}

function drawTacticalMap(canvas, big) {
  const ctx = canvas.getContext('2d');
  const S = canvas.width;
  ctx.clearRect(0, 0, S, S);
  ctx.drawImage(world.mapCanvas, 0, 0, S, S);
  ctx.save();
  const scale = S / (MAP_EXTENT * 2);
  const mx = (x) => (x + MAP_EXTENT) * scale;
  const mz = (z) => (z + MAP_EXTENT) * scale;

  // A faint coordinate grid gives the tactical map a printed navigation feel.
  ctx.strokeStyle = big ? 'rgba(246,237,214,0.12)' : 'rgba(246,237,214,0.07)';
  ctx.lineWidth = big ? 1.4 : 1;
  for (let g = -60; g <= 60; g += 20) {
    ctx.beginPath();
    ctx.moveTo(mx(g), 0);
    ctx.lineTo(mx(g), S);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, mz(g));
    ctx.lineTo(S, mz(g));
    ctx.stroke();
  }

  // Outside the blue wall
  const zx = mx(zone.center.x);
  const zy = mz(zone.center.z);
  const zr = Math.max(0.5, zone.radius * scale);
  ctx.fillStyle = big ? 'rgba(26,133,246,0.25)' : 'rgba(26,133,246,0.22)';
  ctx.beginPath();
  ctx.rect(0, 0, S, S);
  ctx.arc(zx, zy, zr, 0, TAU, true);
  ctx.fill('evenodd');
  ctx.strokeStyle = 'rgba(90,199,255,0.98)';
  ctx.lineWidth = big ? 4.5 : 3.2;
  ctx.shadowColor = 'rgba(40,160,255,0.55)';
  ctx.shadowBlur = big ? 12 : 7;
  ctx.beginPath();
  ctx.arc(zx, zy, zr, 0, TAU);
  ctx.stroke();
  ctx.shadowBlur = 0;

  if (zone.state !== 'final') {
    const target = ZONE_STAGES[Math.min(zone.stageIndex, ZONE_STAGES.length - 1)];
    ctx.strokeStyle = 'rgba(250,244,226,0.95)';
    ctx.lineWidth = big ? 3 : 2.2;
    ctx.setLineDash(big ? [11, 7] : [7, 5]);
    ctx.beginPath();
    ctx.arc(mx(target.cx), mz(target.cz), Math.max(0.5, target.radius * scale), 0, TAU);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  if (world.airdropLoot && !world.airdropLoot.taken) {
    const ax = mx(1.0);
    const ay = mz(6.2);
    ctx.save();
    ctx.translate(ax, ay);
    ctx.rotate(Math.PI / 4);
    const d = big ? 9 : 6;
    ctx.fillStyle = '#ffb35e';
    ctx.fillRect(-d / 2, -d / 2, d, d);
    ctx.strokeStyle = 'rgba(35,20,8,0.85)';
    ctx.lineWidth = 2;
    ctx.strokeRect(-d / 2, -d / 2, d, d);
    ctx.restore();
  }

  for (const bot of bots) {
    if (!bot.alive) continue;
    const bx = mx(bot.x);
    const by = mz(bot.z);
    const engaged = bot.state === 'engage' || bot.state === 'alert' || bot.state === 'search';
    ctx.fillStyle = engaged ? '#ff5a4d' : 'rgba(255,103,86,0.86)';
    ctx.beginPath();
    ctx.arc(bx, by, big ? 5.2 : 3.8, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = 'rgba(24,8,7,0.9)';
    ctx.lineWidth = big ? 2 : 1.2;
    ctx.stroke();
    if (engaged) {
      ctx.strokeStyle = 'rgba(255,116,94,0.55)';
      ctx.lineWidth = big ? 2 : 1.4;
      ctx.beginPath();
      ctx.arc(bx, by, (big ? 12 : 8) + Math.sin(state.time * 4 + bot.index) * 2, 0, TAU);
      ctx.stroke();
    }
  }

  // Player arrow: up is always north
  ctx.save();
  ctx.translate(mx(player.x), mz(player.z));
  ctx.rotate(-(player.yaw + player.recoilYaw));
  const arrow = big ? 17 : 12;
  ctx.fillStyle = 'rgba(255,116,54,0.2)';
  ctx.beginPath();
  ctx.arc(0, 0, arrow * 1.45, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#ff7a37';
  ctx.strokeStyle = '#fff2de';
  ctx.lineWidth = big ? 2.4 : 1.8;
  ctx.shadowColor = 'rgba(0,0,0,0.65)';
  ctx.shadowBlur = 6;
  ctx.beginPath();
  ctx.moveTo(0, -arrow * 1.18);
  ctx.lineTo(arrow * 0.82, arrow * 0.9);
  ctx.lineTo(0, arrow * 0.43);
  ctx.lineTo(-arrow * 0.82, arrow * 0.9);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  if (big) {
    ctx.font = '600 18px "Microsoft YaHei UI","Microsoft YaHei",sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(250,241,217,0.9)';
    ctx.shadowColor = 'rgba(0,0,0,0.9)';
    ctx.shadowBlur = 6;
    const labels = [
      ['松林公寓', 0, -40.2], ['K-7 物流仓', -29, -0.8], ['黎明补给站', 28.5, 2.5], ['集装箱场', 27.8, -21.2],
      ['旧哨站', -24.5, 40.2], ['空投补给', 1, 10.4], ['暮光广播站', 43, -47.0], ['西水塔', -41, -43],
    ];
    for (const [text, x, z] of labels) {
      if (Math.abs(x) > 68 || Math.abs(z) > 68) continue;
      ctx.fillStyle = text === '空投补给' ? '#ffc382' : 'rgba(250,241,217,0.9)';
      ctx.fillText(text, mx(x), mz(z));
    }
    ctx.shadowBlur = 0;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = 'rgba(250,241,217,0.8)';
    ctx.font = '600 15px "Consolas",monospace';
    for (let g = -40; g <= 40; g += 20) {
      ctx.fillText(String(g), mx(g) + 4, 17);
      ctx.fillText(String(g), 4, mz(g) - 4);
    }
  }
  ctx.restore();
}

function drawMenuMap() {
  if (menuMapDrawn || !world?.mapCanvas) return;
  const ctx = el.menuMap.getContext('2d');
  const source = world.mapCanvas;
  const left = -61;
  const top = -39;
  const width = 128;
  const height = 72;
  const sx = ((left + MAP_EXTENT) / (MAP_EXTENT * 2)) * source.width;
  const sy = ((top + MAP_EXTENT) / (MAP_EXTENT * 2)) * source.height;
  const sw = (width / (MAP_EXTENT * 2)) * source.width;
  const sh = (height / (MAP_EXTENT * 2)) * source.height;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, sx, sy, sw, sh, 0, 0, el.menuMap.width, el.menuMap.height);
  menuMapDrawn = true;
}

/* ------------------------------------------------------------------ */
/*  Camera, rendering, main loop                                        */
/* ------------------------------------------------------------------ */
function updateMenuCamera() {
  camera.fov = 53;
  camera.near = 0.06;
  camera.updateProjectionMatrix();
  const t = state.time;
  const angle = -0.27 + Math.sin(t * 0.052) * 0.29;
  const radius = 47 + Math.sin(t * 0.035) * 2.2;
  camera.position.set(Math.sin(angle) * radius, 12.6 + Math.sin(t * 0.1) * 1.0, Math.cos(angle) * radius + 7.5);
  camera.lookAt(-0.5, 4.9, -9.5);
}

function renderScene() {
  renderer.autoClear = true;
  renderer.render(scene, camera);
  if (state.phase === 'playing' && weapons.rig.visible && !el.scopeOverlay.classList.contains('active')) {
    renderer.autoClear = false;
    renderer.clearDepth();
    renderer.render(weapons.scene, weapons.camera);
    renderer.autoClear = true;
  }
}

function frame(now) {
  requestAnimationFrame(frame);
  const rawDt = (now - lastTimestamp) / 1000;
  lastTimestamp = now;
  const dt = clamp(Number.isFinite(rawDt) ? rawDt : 0.016, 0.0005, 0.05);
  state.time += dt;
  if (state.phase === 'menu') {
    updateMenuCamera();
    world.update(dt, state.time, effects);
    effects.update(dt);
    renderScene();
    return;
  }
  if (state.phase === 'playing') {
    simulate(dt);
  }
  world.update(dt, state.time, effects);
  effects.update(dt);
  renderScene();
}

/* ------------------------------------------------------------------ */
/*  Test / debugging bridge (also handy for tinkering in DevTools)      */
/* ------------------------------------------------------------------ */
function installDebugApi() {
  const snapshot = () => ({
    phase: state.phase,
    pointerLocked: state.pointerLocked,
    playTime: state.playTime,
    elapsed: state.elapsed,
    kills: state.kills,
    remaining: state.remaining,
    shotsFired: state.shotsFired,
    shotsHit: state.shotsHit,
    damageDealt: state.damageDealt,
    damageTaken: state.damageTaken,
    scoped: state.scoped,
    aiming: state.aiming,
    player: {
      x: player.x, z: player.z, feetY: player.feetY, yaw: player.yaw, pitch: player.pitch, recoilPitch: player.recoilPitch, recoilYaw: player.recoilYaw,
      health: player.health, armor: { ...player.armor }, medkits: player.medkits, speed: player.speed, sprinting: player.sprinting,
      grounded: player.grounded, crouching: player.crouching, healing: player.healing, eyeHeight: player.eyeHeight, vy: player.vy,
    },
    weapon: {
      currentSlot, currentId: weapons.currentId, ads: weapons.ads, reloading: weapons.isReloading, switching: weapons.isSwitching,
      reloadTimer: weapons.reloadTimer, slots: slots.map((slot) => ({ id: slot.id, mag: slot.mag, reserve: slot.reserve, name: WEAPON_DEFS[slot.id].name })),
    },
    zone: { radius: zone.radius, center: { ...zone.center }, state: zone.state, stageIndex: zone.stageIndex, timer: zone.timer, dps: zone.dps },
    bots: bots.map((bot) => ({ name: bot.config.name, x: bot.x, z: bot.z, hp: bot.hp, state: bot.state, alive: bot.alive })),
    loot: world.loot.map((item) => ({ type: item.type, x: item.x, z: item.z, taken: item.taken, amount: item.amount })),
  });
  window.__lastlight = {
    snapshot,
    debug: {
      setAim(yaw, pitch = 0) {
        player.yaw = yaw;
        player.pitch = pitch;
        player.recoilYaw = 0;
        player.recoilPitch = 0;
      },
      teleport(x, z, yaw = player.yaw) {
        if (world.collidesCircle(x, z, player.radius, 0, 1.8, STEP_HEIGHT)) return false;
        player.x = x;
        player.z = z;
        player.feetY = 0;
        player.vy = 0;
        player.vx = 0;
        player.vz = 0;
        player.grounded = true;
        player.yaw = yaw;
        return true;
      },
      aimAtBot(name, head = true) {
        const bot = bots.find((candidate) => candidate.alive && candidate.config.name === name);
        if (!bot) return false;
        const originY = player.feetY + player.eyeHeight;
        const dx = bot.x - player.x;
        const dz = bot.z - player.z;
        const dy = bot.y + (head ? 1.72 : 1.25) - originY;
        player.yaw = Math.atan2(-dx, -dz);
        player.pitch = Math.atan2(dy, Math.hypot(dx, dz));
        player.recoilYaw = 0;
        player.recoilPitch = 0;
        return true;
      },
      placeForDuel(name, distance = 8.5) {
        const bot = bots.find((candidate) => candidate.alive && candidate.config.name === name);
        if (!bot) return null;
        const eye = new THREE.Vector3();
        for (const radius of [distance, distance - 1.5, distance + 2.5, 6.5]) {
          for (let i = 0; i < 16; i += 1) {
            const angle = (i / 16) * TAU + 0.19;
            const x = bot.x + Math.cos(angle) * radius;
            const z = bot.z + Math.sin(angle) * radius;
            if (Math.hypot(x, z) > 65) continue;
            if (world.collidesCircle(x, z, player.radius + 0.08, 0, 1.8, STEP_HEIGHT)) continue;
            eye.set(x, 1.68, z);
            const target = new THREE.Vector3(bot.x, bot.y + 1.45, bot.z);
            if (!world.hasLineOfSight(eye, target)) continue;
            player.x = x;
            player.z = z;
            player.feetY = 0;
            player.vy = 0;
            player.vx = 0;
            player.vz = 0;
            player.grounded = true;
            return { x, z, radius };
          }
        }
        return null;
      },
      setGodMode(value) {
        debugGodMode = Boolean(value);
      },
      damagePlayer(value) {
        damagePlayer(Number(value) || 0, null, { isZone: false });
      },
      endZone() {
        if (zone.state === 'waiting') zone.timer = 0.001;
        else if (zone.state === 'shrinking') zone.timer = 0.001;
      },
      finishZoneShrink() {
        if (zone.state === 'shrinking') zone.timer = 0.001;
      },
      getWorld() {
        return world;
      },
    },
  };
}

// Let the boot screen paint before the heavier procedural world generation begins.
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => requestAnimationFrame(() => setTimeout(init, 30)));
else requestAnimationFrame(() => setTimeout(init, 30));
