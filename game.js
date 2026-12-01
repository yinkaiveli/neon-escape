'use strict';
const canvas = document.querySelector('#field');
const ctx = canvas.getContext('2d');
const ui = Object.fromEntries([...document.querySelectorAll('[id]')].map(el => [el.id, el]));
if (matchMedia('(max-width: 560px) and (orientation: portrait)').matches) {
  canvas.width = 560;
  canvas.height = 740;
}
const W = canvas.width, H = canvas.height;
const keys = new Set();
const touch = { id: null, x: 0, y: 0 };
let padX = 0, padY = 0, lastA = false, lastStart = false, padIndex = null;
const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
const types = [
  { color: '#ff4c97', speed: 102, radius: 15, sides: 4 },
  { color: '#ffbd68', speed: 187, radius: 11, sides: 3 },
  { color: '#aa78ff', speed: 67, radius: 23, sides: 6 }
];
const upgrades = [
  { color: '#58fbe9', glyph: '◆', label: 'SHIELD ONLINE' },
  { color: '#6dff91', glyph: '✚', label: 'INTEGRITY RESTORED' },
  { color: '#ecc3ff', glyph: '✦', label: 'EMP PULSE' }
];
let best = 0;
try { best = Math.max(0, Number(localStorage.getItem('neon-escape-best')) || 0); } catch {}
let state = 'ready', player, mobs, drops, sparks, rings, elapsed, bonus, spawn, nextDrop, shake, notice, noticeTime, dashQueued;
const between = (a, b) => a + Math.random() * (b - a);
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const points = () => Math.floor(elapsed * 100) + bonus;
const padded = n => String(n).padStart(5, '0');

function reset() {
  player = { x: W / 2, y: H / 2, vx: 0, vy: 0, dx: 1, dy: 0, hp: 3, cooldown: 0, dash: 0, invincible: 0, shield: false };
  mobs = []; drops = []; sparks = []; rings = [];
  elapsed = bonus = shake = noticeTime = 0;
  spawn = .6; nextDrop = 5; dashQueued = false;
  keys.clear();
  updateHud();
}
function updateHud() {
  ui.time.textContent = Math.max(0, 60 - elapsed).toFixed(1);
  ui.hp.textContent = '◆'.repeat(player.hp) + '◇'.repeat(3 - player.hp) + (player.shield ? ' +' : '');
  ui.score.textContent = padded(points());
  ui.best.textContent = padded(best);
  ui.dash.value = 1 - player.cooldown / 1.35;
  ui.phase.textContent = 'WAVE ' + String(1 + Math.min(5, Math.floor(elapsed / 10))).padStart(2, '0');
}
function start() {
  if (state !== 'paused') reset();
  state = 'playing';
  ui.touchPause.textContent = 'Pause';
  ui.screen.hidden = true;
  ui.start.blur();
}
function show(next, eyebrow, headline, message, button) {
  state = next;
  clearTouch();
  ui.eyebrow.textContent = eyebrow;
  ui.headline.textContent = headline;
  ui.message.textContent = message;
  ui.start.firstChild.textContent = button + ' ';
  ui.screen.hidden = false;
}
function finish(won) {
  if (points() > best) {
    best = points();
    try { localStorage.setItem('neon-escape-best', String(best)); } catch {}
  }
  updateHud();
  show(won ? 'won' : 'lost', won ? 'EXTRACTION COMPLETE' : 'SIGNAL LOST',
    won ? 'You escaped.' : 'System offline.', 'Score ' + padded(points()) + '  /  Best ' + padded(best), 'Run again');
}
function pause() {
  keys.clear();
  clearTouch();
  ui.touchPause.textContent = 'Resume';
  dashQueued = false;
  show('paused', 'SURVIVAL PROTOCOL', 'Paused.', 'Your run is on hold.', 'Resume');
}
ui.start.addEventListener('click', start);
ui.touchPause.addEventListener('click', togglePause);
ui.touchDash.addEventListener('pointerdown', event => {
  event.preventDefault();
  dashQueued = state === 'playing';
});
ui.touchDash.addEventListener('click', event => {
  if (!event.detail && state === 'playing') dashQueued = true;
});

function togglePause() {
  if (state === 'playing') pause();
  else if (state === 'paused') start();
}

function setTouch(x, y) {
  touch.x = x;
  touch.y = y;
  ui.joystick.style.setProperty('--x', x * 28 + 'px');
  ui.joystick.style.setProperty('--y', y * 28 + 'px');
}

function clearTouch() {
  const id = touch.id;
  touch.id = null;
  if (id !== null && ui.joystick.hasPointerCapture(id)) ui.joystick.releasePointerCapture(id);
  setTouch(0, 0);
}

function moveTouch(event) {
  if (event.pointerId !== touch.id) return;
  const bounds = ui.joystick.getBoundingClientRect();
  const x = event.clientX - bounds.left - bounds.width / 2;
  const y = event.clientY - bounds.top - bounds.height / 2;
  const distance = Math.max(28, Math.hypot(x, y));
  setTouch(x / distance, y / distance);
}

ui.joystick.addEventListener('pointerdown', event => {
  if (state !== 'playing' || touch.id !== null) return;
  touch.id = event.pointerId;
  ui.joystick.setPointerCapture(event.pointerId);
  moveTouch(event);
});
ui.joystick.addEventListener('pointermove', moveTouch);
for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
  ui.joystick.addEventListener(type, event => {
    if (event.pointerId === touch.id) clearTouch();
  });
}

function readGamepad() {
  const pads = navigator.getGamepads?.() || [];
  const pad = pads[padIndex] || Array.from(pads).find(device => device?.mapping === 'standard');
  padX = padY = 0;
  if (!pad) {
    padIndex = null;
    lastA = lastStart = false;
    return;
  }
  const x = pad.axes[0] || 0, y = pad.axes[1] || 0;
  if (Math.hypot(x, y) > .18) {
    padX = x;
    padY = y;
  }
  const pressed = index => Boolean(pad.buttons[index]?.pressed);
  padX += Number(pressed(15)) - Number(pressed(14));
  padY += Number(pressed(13)) - Number(pressed(12));
  const a = pressed(0), menu = pressed(9);
  if (padIndex === pad.index) {
    if (menu && !lastStart) {
      if (state === 'playing') pause();
      else start();
    } else if (a && !lastA) {
      if (state === 'playing') dashQueued = true;
      else start();
    }
  }
  padIndex = pad.index;
  lastA = a;
  lastStart = menu;
}
const controls = ['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space','KeyP','Enter'];
window.addEventListener('keydown', event => {
  if (!controls.includes(event.code)) return;
  event.preventDefault();
  keys.add(event.code);
  if (event.repeat) return;
  if (event.code === 'Space') dashQueued = state === 'playing';
  if (event.code === 'KeyP' && state === 'playing') pause();
  else if ((event.code === 'Enter' && state !== 'playing') || (event.code === 'KeyP' && state === 'paused')) start();
});
window.addEventListener('keyup', event => keys.delete(event.code));
window.addEventListener('blur', () => { if (state === 'playing') pause(); });

function burst(x, y, color, count, speed) {
  for (let i = 0; i < count; i++) {
    const a = between(0, Math.PI * 2), v = between(12, speed);
    sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, color, life: between(.18, .58), size: between(1, 3.8) });
  }
}
function ring(x, y, color, radius) { rings.push({ x, y, color, radius, life: .45 }); }
function createEnemy() {
  const roll = Math.random();
  const kind = elapsed > 17 && roll < .19 ? 2 : elapsed > 6 && roll < .47 ? 1 : 0;
  const edge = Math.floor(between(0, 4));
  mobs.push({ kind, x: edge < 2 ? (edge ? W + 22 : -22) : between(22, W - 22),
    y: edge < 2 ? between(95, H - 78) : (edge === 2 ? 38 : H - 36), angle: 0, seed: between(0, 20) });
}
function collect(drop) {
  const { label, color } = upgrades[drop.kind];
  bonus += 150;
  notice = label;
  noticeTime = 1.6;
  burst(drop.x, drop.y, color, 26, 180);
  ring(drop.x, drop.y, color, 105);
  if (drop.kind === 0) player.shield = true;
  if (drop.kind === 1) player.hp = Math.min(3, player.hp + 1);
  if (drop.kind === 2) {
    for (const mob of mobs) burst(mob.x, mob.y, types[mob.kind].color, 7, 140);
    bonus += mobs.length * 30;
    mobs = [];
    shake = 10;
    ring(player.x, player.y, color, 760);
  }
}
function step(dt) {
  if (state !== 'playing') return;
  elapsed = Math.min(60, elapsed + dt);
  if (elapsed >= 60) return finish(true);
  const p = player;
  let mx = Number(keys.has('KeyD') || keys.has('ArrowRight')) - Number(keys.has('KeyA') || keys.has('ArrowLeft'));
  let my = Number(keys.has('KeyS') || keys.has('ArrowDown')) - Number(keys.has('KeyW') || keys.has('ArrowUp'));
  mx += touch.x + padX;
  my += touch.y + padY;
  const len = Math.hypot(mx, my);
  if (len > 1) { mx /= len; my /= len; }
  p.cooldown = Math.max(0, p.cooldown - dt);
  p.invincible = Math.max(0, p.invincible - dt);
  p.dash = Math.max(0, p.dash - dt);
  if (len > .05 && !p.dash) {
    p.dx = mx / Math.min(len, 1);
    p.dy = my / Math.min(len, 1);
  }
  if (dashQueued && !p.cooldown) {
    p.cooldown = 1.35;
    p.dash = .17;
    shake = 7;
    ring(p.x, p.y, '#58fbe9', 76);
  }
  dashQueued = false;
  if (p.dash) {
    p.vx = p.dx * 760; p.vy = p.dy * 760;
    burst(p.x, p.y, '#58fbe9', 3, 85);
  } else {
    const blend = 1 - Math.exp(-dt * 14);
    p.vx += (mx * 249 - p.vx) * blend;
    p.vy += (my * 249 - p.vy) * blend;
  }
  p.x = clamp(p.x + p.vx * dt, 29, W - 29);
  p.y = clamp(p.y + p.vy * dt, 88, H - 54);
  spawn -= dt;
  if (spawn <= 0) {
    createEnemy();
    if (elapsed > 40 && Math.random() < .45) createEnemy();
    spawn = Math.max(.30, 1.18 - elapsed * .015);
  }
  if (elapsed >= nextDrop) {
    const index = Math.round((nextDrop - 5) / 8);
    drops.push({ x: clamp(p.x + between(-300, 300), 110, W - 110),
      y: clamp(p.y + between(-175, 175), 135, H - 100), kind: index % 3, until: elapsed + 10 });
    nextDrop += 8;
  }
  drops = drops.filter(drop => {
    if (Math.hypot(p.x - drop.x, p.y - drop.y) < 32) { collect(drop); return false; }
    return elapsed < drop.until;
  });
  mobs = mobs.filter(mob => {
    const spec = types[mob.kind];
    mob.angle = Math.atan2(p.y - mob.y, p.x - mob.x);
    const steering = mob.angle + (mob.kind === 1 ? Math.sin(elapsed * 5 + mob.seed) * .48 : 0);
    const surge = mob.kind === 2 ? 1 + .65 * Math.max(0, Math.sin(elapsed * 2 + mob.seed)) : 1;
    const speed = spec.speed * (1 + elapsed * .006) * surge;
    mob.x += Math.cos(steering) * speed * dt;
    mob.y += Math.sin(steering) * speed * dt;
    if (Math.hypot(p.x - mob.x, p.y - mob.y) >= spec.radius + 11) return true;
    if (p.dash) bonus += 75;
    else {
      if (p.invincible) return true;
      if (p.shield) p.shield = false;
      else p.hp--;
      p.invincible = 1.1;
      shake = 15;
      ring(p.x, p.y, '#ff4c97', 135);
    }
    burst(mob.x, mob.y, spec.color, 22, 230);
    return false;
  });
  if (p.hp === 0) finish(false);
  shake *= Math.exp(-dt * 11);
  noticeTime -= dt;
  sparks = sparks.filter(s => {
    s.x += s.vx * dt; s.y += s.vy * dt; s.life -= dt;
    return s.life > 0;
  });
  rings = rings.filter(r => (r.life -= dt) > 0);
  updateHud();
}

const floor = document.createElement('canvas');
floor.width = W; floor.height = H;
const grid = floor.getContext('2d');
const base = grid.createRadialGradient(W / 2, H * .37, 25, W / 2, H / 2, H);
base.addColorStop(0, '#20234a'); base.addColorStop(.57, '#13152f'); base.addColorStop(1, '#070b1b');
grid.fillStyle = base; grid.fillRect(0, 0, W, H);
grid.strokeStyle = '#6088bd28'; grid.lineWidth = 1;
for (let x = 0; x < W; x += 44) {
  grid.beginPath(); grid.moveTo(x + .5, 0); grid.lineTo(x + .5, H); grid.stroke();
}
for (let y = 0; y < H; y += 44) {
  grid.beginPath(); grid.moveTo(0, y + .5); grid.lineTo(W, y + .5); grid.stroke();
}
grid.strokeStyle = '#65f9ea55';
grid.strokeRect(19, 77, W - 38, H - 122);
grid.strokeStyle = '#6dcbd325';
for (const r of [62, 78, 148, 210]) {
  grid.beginPath(); grid.arc(W / 2, H / 2, r, 0, Math.PI * 2); grid.stroke();
}
for (const x of [20, W - 20]) for (const y of [78, H - 46]) {
  grid.fillStyle = '#5fffea';
  grid.fillRect(x - 5, y - 2, 10, 4);
}
grid.fillStyle = '#839aca47'; grid.font = '14px monospace';
grid.fillText('SECTOR 09', 34, H - 62);
grid.fillText('EXTRACTION ZONE', W - 165, H - 62);

function glow(x, y, radius, color) {
  const light = ctx.createRadialGradient(x, y, 0, x, y, radius);
  light.addColorStop(0, color + '42'); light.addColorStop(1, color + '00');
  ctx.fillStyle = light; ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
}
function ship(x, y, angle, radius, sides, color) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(angle);
  ctx.beginPath();
  for (let i = 0; i < sides; i++) {
    const a = i * Math.PI * 2 / sides;
    ctx.lineTo(Math.cos(a) * radius, Math.sin(a) * radius);
  }
  ctx.closePath();
  ctx.strokeStyle = color; ctx.lineWidth = 2.6; ctx.shadowColor = color; ctx.shadowBlur = 14;
  ctx.fillStyle = color + '45'; ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#f3ffff'; ctx.fillRect(-2, -2, 4, 4);
  ctx.restore();
}
function draw(now) {
  ctx.drawImage(floor, 0, 0);
  ctx.save();
  if (!reducedMotion) ctx.translate(between(-shake, shake), between(-shake, shake));
  glow(W * .17, H * .25, 310, '#8346ff');
  glow(W * .88, H * .78, 290, '#ff2269');
  glow(player.x, player.y, 135, '#5fffea');
  for (const r of rings) {
    ctx.globalAlpha = r.life / .45;
    ctx.beginPath(); ctx.arc(r.x, r.y, 8 + r.radius * (1 - r.life / .45), 0, Math.PI * 2);
    ctx.strokeStyle = r.color; ctx.lineWidth = 3; ctx.stroke();
  }
  ctx.globalAlpha = 1;
  for (const drop of drops) {
    const { glyph, color } = upgrades[drop.kind];
    glow(drop.x, drop.y, 54, color);
    ctx.beginPath(); ctx.arc(drop.x, drop.y, 19 + 3 * Math.sin(now * .008), 0, Math.PI * 2);
    ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.stroke();
    ctx.font = '22px Consolas, monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = color; ctx.fillText(glyph, drop.x, drop.y);
  }
  for (const mob of mobs) {
    const spec = types[mob.kind];
    glow(mob.x, mob.y, spec.radius * 3.15, spec.color);
    ship(mob.x, mob.y, mob.angle, spec.radius, spec.sides, spec.color);
  }
  for (const s of sparks) {
    ctx.globalAlpha = Math.min(1, s.life * 3);
    ctx.fillStyle = s.color; ctx.fillRect(s.x, s.y, s.size, s.size);
  }
  ctx.globalAlpha = !reducedMotion && player.invincible && Math.floor(now / 75) % 2 ? .42 : 1;
  ship(player.x, player.y, Math.atan2(player.dy, player.dx), player.dash ? 23 : 17, 3, '#5fffea');
  ctx.globalAlpha = 1;
  if (player.shield) {
    ctx.beginPath(); ctx.arc(player.x, player.y, 25, 0, Math.PI * 2);
    ctx.strokeStyle = '#5fffeab0'; ctx.lineWidth = 2; ctx.stroke();
  }
  if (noticeTime > 0) {
    ctx.globalAlpha = Math.min(1, noticeTime * 2);
    ctx.fillStyle = '#9bffee'; ctx.font = 'bold 16px Consolas, monospace'; ctx.textAlign = 'center';
    ctx.fillText(notice, W / 2, 114);
  }
  ctx.restore();
}
let last = performance.now();
function frame(now) {
  if (!document.hidden && document.hasFocus()) readGamepad();
  step(Math.min(.05, Math.max(0, (now - last) / 1000)));
  draw(now);
  last = now;
  requestAnimationFrame(frame);
}
reset();
requestAnimationFrame(frame);

if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
  navigator.serviceWorker.register('./sw.js').catch(error => console.warn('Offline cache unavailable:', error));
}
