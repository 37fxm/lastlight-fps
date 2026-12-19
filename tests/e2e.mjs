#!/usr/bin/env node
/**
 * LASTLIGHT end-to-end smoke test.
 *
 * Runs the real static site in headless Chromium/Edge and drives it with real
 * keyboard and mouse events. The game exposes window.__lastlight.debug purely
 * as a test/DevTools bridge for teleporting and aiming deterministically.
 *
 * Usage: npm test
 * Optional: BROWSER_PATH=/path/to/chrome npm test
 */
import { chromium } from 'playwright-core';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.png': 'image/png', '.txt': 'text/plain; charset=utf-8' };
const server = http.createServer((req, res) => {
  try {
    let p = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    if (p.endsWith('/')) p += 'index.html';
    const file = path.resolve(root, '.' + p);
    if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      res.writeHead(404); res.end('Not found'); return;
    }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  } catch { res.writeHead(500); res.end('Server error'); }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const base = `http://127.0.0.1:${server.address().port}/`;

const candidates = [
  process.env.BROWSER_PATH,
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
].filter(Boolean);
const executablePath = candidates.find((candidate) => fs.existsSync(candidate));
if (!executablePath) {
  console.error('No Chromium-based browser was found. Set BROWSER_PATH to Chrome or Edge.');
  server.close();
  process.exit(2);
}

let browser;
let passed = 0;
let failed = 0;
const failures = [];
function check(condition, label, details = '') {
  if (condition) {
    passed += 1;
    console.log(`  PASS  ${label}${details ? ` — ${details}` : ''}`);
  } else {
    failed += 1;
    failures.push(label);
    console.log(`  FAIL  ${label}${details ? ` — ${details}` : ''}`);
  }
}

try {
  browser = await chromium.launch({
    executablePath,
    headless: process.env.HEADED !== '1',
    args: ['--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--mute-audio'],
  });
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error') pageErrors.push(message.text()); });
  const wait = (ms) => page.waitForTimeout(ms);
  const snapshot = () => page.evaluate(() => window.__lastlight.snapshot());
  const debug = (fn, ...args) => page.evaluate(({ fn, args }) => window.__lastlight.debug[fn](...args), { fn, args });
  const buttonTap = async (button) => {
    await page.mouse.down({ button });
    await wait(28);
    await page.mouse.up({ button });
  };

  console.log('\n[1] Lobby and deployment');
  await page.goto(base, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__lastlight?.snapshot().phase === 'menu', null, { timeout: 45000 });
  check((await page.title()).includes('LASTLIGHT'), 'lobby loads the game title');
  check((await page.locator('#menu').getAttribute('class')).includes('menu-screen'), 'lobby screen is visible');
  await wait(700);
  await page.click('#btn-deploy');
  await page.waitForFunction(() => window.__lastlight.snapshot().pointerLocked, null, { timeout: 8000 });
  await wait(1250);
  let s = await snapshot();
  check(s.phase === 'playing' && s.pointerLocked, 'deploy enters play and locks the pointer');
  check((await page.locator('#hud').getAttribute('class')).includes('visible'), 'HUD becomes visible');

  console.log('\n[2] Locomotion and first-person controls');
  await page.keyboard.down('w');
  await wait(760);
  await page.keyboard.up('w');
  await wait(150);
  s = await snapshot();
  check(48.5 - s.player.z > 2.8, 'W walks forward', `z=${s.player.z.toFixed(2)}`);
  check((await page.locator('#interact-prompt').getAttribute('class')).includes('show'), 'nearby ammo displays interaction prompt');
  await page.keyboard.press('f');
  await wait(150);
  s = await snapshot();
  check(s.weapon.slots[0].reserve === 120 && s.loot[0].taken, 'F collects the starter ammo crate', `reserve=${s.weapon.slots[0].reserve}`);
  await page.keyboard.down('Shift'); await page.keyboard.down('w'); await wait(430);
  const sprintState = await snapshot();
  await page.keyboard.up('w'); await page.keyboard.up('Shift'); await wait(180);
  check(sprintState.player.sprinting && sprintState.player.speed > 7, 'Shift+W sprints', `speed=${sprintState.player.speed.toFixed(2)}`);
  await page.keyboard.press('Space'); await wait(150);
  const jumpState = await snapshot();
  await wait(700);
  s = await snapshot();
  check(!jumpState.player.grounded && jumpState.player.feetY > 0.15 && s.player.grounded, 'Space jumps and gravity lands the player', `peak sample=${jumpState.player.feetY.toFixed(2)}`);
  await page.keyboard.press('c'); await wait(320);
  const crouchState = await snapshot();
  await page.keyboard.press('c'); await wait(280);
  s = await snapshot();
  check(crouchState.player.crouching && crouchState.player.eyeHeight < 1.25 && !s.player.crouching, 'C toggles crouch and lowers the camera');
  await page.mouse.move(720, 450); await wait(30);
  const yawBefore = (await snapshot()).player.yaw;
  await page.mouse.move(850, 455, { steps: 5 }); await wait(100);
  s = await snapshot();
  check(Math.abs(s.player.yaw - yawBefore) > 0.015, 'mouse movement turns the camera', `Δyaw=${(s.player.yaw - yawBefore).toFixed(3)}`);
  await debug('setAim', 0, 0); await wait(50);

  console.log('\n[3] Weapons, ADS, reload and weapon switching');
  await buttonTap('left'); await wait(130);
  s = await snapshot();
  const firstMag = s.weapon.slots[0].mag;
  check(s.shotsFired >= 1 && firstMag < 30, 'left click fires the AR-7', `mag=${firstMag}`);
  await page.keyboard.press('r'); await wait(450);
  check((await snapshot()).weapon.reloading, 'R starts reload');
  await wait(1600);
  s = await snapshot();
  check(!s.weapon.reloading && s.weapon.slots[0].mag === 30 && s.weapon.slots[0].reserve < 120, 'reload refills the magazine from reserve', `${s.weapon.slots[0].mag}/${s.weapon.slots[0].reserve}`);
  await page.mouse.down({ button: 'right' }); await wait(420);
  s = await snapshot();
  check(s.weapon.ads > 0.85 && s.aiming && !s.scoped, 'right mouse aims down the holographic sight');
  await page.mouse.up({ button: 'right' }); await wait(200);
  await page.keyboard.press('2'); await wait(560);
  s = await snapshot();
  check(s.weapon.currentSlot === 1 && s.weapon.currentId === 'p1911' && !s.weapon.switching, '2 switches to the P1911 sidearm');
  await buttonTap('left'); await wait(100);
  s = await snapshot();
  check(s.weapon.slots[1].mag === 6, 'P1911 fires in semi-automatic mode');
  await page.keyboard.press('1'); await wait(540);
  check((await snapshot()).weapon.currentId === 'ar7', '1 switches back to the AR-7');

  console.log('\n[4] Airdrop, M24 scope, medicine and armour');
  await debug('setGodMode', true);
  await debug('teleport', 0, 8.8, 0); await wait(120);
  check((await page.locator('#interact-text').textContent()).includes('M24'), 'airdrop shows the M24 pickup prompt');
  await page.keyboard.press('f'); await wait(150);
  s = await snapshot();
  check(s.weapon.slots[1].id === 'm24' && s.weapon.slots[1].mag === 5 && s.weapon.slots[1].reserve === 15 && s.loot.find((item) => item.type === 'weapon_m24').taken, 'F opens the airdrop and equips the M24 as sidearm');
  await page.keyboard.press('2'); await wait(560);
  await debug('teleport', 1.5, 24, 0); await debug('setAim', 0.02, 0.05); await wait(130);
  await page.mouse.down({ button: 'right' }); await wait(560);
  s = await snapshot();
  check(s.weapon.currentId === 'm24' && s.scoped && (await page.locator('#scope-overlay').getAttribute('class')).includes('active'), 'M24 right click opens the 6× scope overlay');
  check(/RANGE\s+\d+\s*m/.test(await page.locator('#scope-range').textContent()), 'scope displays a laser rangefinder readout');
  await buttonTap('left'); await wait(160);
  s = await snapshot();
  check(s.weapon.slots[1].mag === 4, 'M24 fires one bolt-action round per click');
  await page.mouse.up({ button: 'right' }); await wait(220);
  await page.keyboard.press('1'); await wait(520);
  await debug('teleport', 0, 48.5, 0); await wait(120);
  await debug('setGodMode', false); await debug('damagePlayer', 30); await wait(120);
  s = await snapshot();
  const hurtHealth = s.player.health;
  check(hurtHealth < 100 && s.player.armor.durability < 80, 'enemy fire reduces health and armour durability');
  await debug('setGodMode', true);
  await page.keyboard.press('h'); await wait(900);
  s = await snapshot();
  check(s.player.healing > 0 && s.player.medkits === 2, 'H starts a 2.4 second heal with visible progress');
  await wait(1650);
  s = await snapshot();
  check(s.player.healing === 0 && s.player.medkits === 1 && s.player.health > hurtHealth, 'medkit completes and restores health', `${hurtHealth.toFixed(1)} → ${s.player.health.toFixed(1)}`);
  await debug('teleport', 24.4, 14.3, 0); await wait(120);
  check((await page.locator('#interact-text').textContent()).includes('急救包'), 'medkit pickup prompt appears at Dawn Mart');
  await page.keyboard.press('f'); await wait(140);
  check((await snapshot()).player.medkits === 2, 'medkit pickup increments inventory');
  await debug('teleport', 1.1, -22.4, 0); await wait(120);
  await page.keyboard.press('f'); await wait(150);
  s = await snapshot();
  check(s.player.armor.tier === 2 && s.player.armor.durability === 100, 'armour crate upgrades to a level 2 vest');
  await page.keyboard.down('Tab'); await wait(220);
  check((await page.locator('#map-modal').getAttribute('class')).includes('show'), 'holding Tab opens the tactical map');
  await page.keyboard.up('Tab'); await wait(180);
  check(!(await page.locator('#map-modal').getAttribute('class')).includes('show'), 'releasing Tab closes the tactical map');

  console.log('\n[5] Combat AI and victory');
  async function killBot(name, maxShots = 8) {
    let current = await snapshot();
    if (!current.bots.find((bot) => bot.name === name)?.alive) return true;
    const placement = await debug('placeForDuel', name, 8.3);
    if (!placement) return false;
    await wait(55);
    for (let i = 0; i < maxShots; i += 1) {
      current = await snapshot();
      const before = current.bots.find((bot) => bot.name === name);
      if (!before?.alive) return true;
      if (!(await debug('aimAtBot', name, true))) return true;
      await wait(28);
      await buttonTap('left');
      await wait(115);
      current = await snapshot();
      const after = current.bots.find((bot) => bot.name === name);
      if (!after.alive) return true;
      if (after.hp === before.hp) await wait(70);
      if (current.weapon.slots[0].mag === 0) await wait(2200);
    }
    return false;
  }
  await debug('teleport', 0, 48.5, 0); await wait(80);
  await killBot('白熊-06');
  s = await snapshot();
  check(s.kills === 1 && s.remaining === 7 && !s.bots.find((bot) => bot.name === '白熊-06').alive, 'real shots eliminate a patrolling enemy', `kills=${s.kills}`);
  check(s.damageDealt >= 100 && s.shotsHit >= 1, 'hit confirmation tracks damage and accuracy', `dealt=${s.damageDealt.toFixed(0)}`);
  for (const bot of s.bots.filter((item) => item.alive)) await killBot(bot.name, 10);
  await wait(1350);
  s = await snapshot();
  check(s.remaining === 0 && s.kills === 8 && s.phase === 'victory', 'clearing all eight enemies ends in victory', `phase=${s.phase}`);
  const resultTitle = await page.locator('#result-title').textContent();
  check(resultTitle === '胜者为王' && (await page.locator('#result').getAttribute('class')).includes('screen'), 'victory report screen is shown', resultTitle);
  check((await page.locator('#stat-kills').textContent()) === '8', 'victory stats report eight eliminations');

  console.log('\n[6] Zone, defeat, pause, settings and restart');
  await page.click('#btn-result-restart');
  await page.waitForFunction(() => window.__lastlight.snapshot().pointerLocked, null, { timeout: 8000 });
  await wait(1250);
  s = await snapshot();
  check(s.phase === 'playing' && s.kills === 0 && s.remaining === 8 && s.player.health === 100 && s.weapon.slots[0].mag === 30 && s.weapon.currentId === 'ar7', 'redeploy resets the whole session', `phase=${s.phase} kills=${s.kills} remain=${s.remaining} hp=${s.player.health} mag=${s.weapon.slots[0].mag} slot=${s.weapon.currentSlot}/${s.weapon.currentId}`);
  await debug('setGodMode', true);
  await debug('endZone'); await wait(350);
  s = await snapshot();
  check(s.zone.state === 'shrinking', 'zone timer transitions into shrinking phase');
  await wait(700);
  const shrinkA = (await snapshot()).zone.radius;
  await wait(700);
  const shrinkB = (await snapshot()).zone.radius;
  check(shrinkB < shrinkA && shrinkB < 64, 'blue-zone radius closes smoothly', `${shrinkA.toFixed(2)} → ${shrinkB.toFixed(2)}`);
  await debug('finishZoneShrink'); await wait(300);
  await debug('endZone'); await wait(260); await debug('finishZoneShrink'); await wait(280);
  await debug('endZone'); await wait(260); await debug('finishZoneShrink'); await wait(300);
  s = await snapshot();
  check(s.zone.state === 'final' && Math.abs(s.zone.radius - 9.5) < 0.01 && (await page.locator('#zone-label').textContent()).includes('安全区已锁定'), 'three zone stages reach the final circle');
  await debug('teleport', 40, 35, 0); await debug('setGodMode', false); await wait(130);
  const zoneHealthBefore = (await snapshot()).player.health;
  await wait(1100);
  s = await snapshot();
  check(s.player.health < zoneHealthBefore && (await page.locator('#zone-warning').getAttribute('class')).includes('show'), 'standing outside the zone drains health and shows warning', `${zoneHealthBefore.toFixed(1)} → ${s.player.health.toFixed(1)}`);
  await debug('damagePlayer', 500); await wait(350);
  s = await snapshot();
  check(s.phase === 'defeat' && (await page.locator('#result-title').textContent()) === '行动失败', 'lethal damage triggers the defeat report');
  await page.click('#btn-result-menu'); await wait(500);
  check((await snapshot()).phase === 'menu' && !(await page.locator('#menu').getAttribute('class')).includes('hidden'), 'return to lobby works');
  await page.selectOption('#menu-quality', 'high'); await wait(320);
  check((await page.locator('#pause-quality').inputValue()) === 'high' && (await page.locator('#menu-quality').inputValue()) === 'high', 'quality setting applies and stays in sync');
  await page.locator('#menu-sensitivity').evaluate((node) => { node.value = '1.6'; node.dispatchEvent(new Event('input', { bubbles: true })); });
  await wait(100);
  check((await page.locator('#pause-sensitivity').inputValue()) === '1.6' && (await page.locator('#menu-sens-value').textContent()) === '1.6', 'mouse sensitivity syncs between menu and pause');
  await page.click('#btn-deploy');
  await page.waitForFunction(() => window.__lastlight.snapshot().pointerLocked, null, { timeout: 8000 });
  await wait(450);
  await page.keyboard.press('Escape'); await wait(300);
  s = await snapshot();
  const pausedAt = s.playTime;
  await wait(420);
  s = await snapshot();
  check(s.phase === 'paused' && !s.pointerLocked && Math.abs(s.playTime - pausedAt) < 0.01, 'Escape pauses and freezes the simulation');
  await page.click('#btn-pause-restart');
  await page.waitForFunction(() => window.__lastlight.snapshot().pointerLocked, null, { timeout: 8000 });
  await wait(450);
  s = await snapshot();
  check(s.phase === 'playing' && s.kills === 0 && s.remaining === 8 && s.player.health === 100 && s.weapon.slots[0].mag === 30, 'restart from pause begins a clean run', `phase=${s.phase} kills=${s.kills} remain=${s.remaining} hp=${s.player.health} mag=${s.weapon.slots[0].mag} slot=${s.weapon.currentSlot}/${s.weapon.currentId}`);
  check(pageErrors.length === 0, 'no uncaught page errors during the whole session', pageErrors.slice(0, 3).join(' | '));
} catch (error) {
  failed += 1;
  failures.push(`Unhandled exception: ${error.message}`);
  console.error('\nUNHANDLED TEST ERROR:\n', error);
} finally {
  await browser?.close();
  server.close();
}

console.log(`\n────────────  RESULT: ${passed} passed, ${failed} failed  ────────────`);
if (failed > 0) {
  console.log('Failed checks:', failures.join('; '));
  process.exitCode = 1;
}
