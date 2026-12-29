import { opening, scenes, sceneById, childrenOf, hasTimes, imageFor } from './scenes.js';
import { createStage, coverSize } from './stage.js';

const BURN = 3.5;            // seconds
const FADE = 1.4;            // between times of day
const SOFT_FADE = 1;         // crossfades that replace the burn and zoom
const MAX_SCALE = 6;         // how far a parent is enlarged by the time it is lost in mist
const CHILD_SCALE = 1.25;    // how enlarged a child is when the mist parts
// milestones on the way from a parent (0) to a child (1)
const MIST_FROM = 0.6, MIST_FULL = 0.76, SWAP = 0.8, MIST_THIN = 0.84;
const WAIT_AT = 0.55;        // held here while the next picture is still loading
const KEY_STOPS = [0, 0.3, 0.55, 1];
const WHEEL_TRAVEL = 1100;   // pixels of scrolling from one scene to the next
const PINCH_GAIN = 1.4;

const MIST = {
  day:    { light: [0.985, 0.99, 1.0],  shade: [0.80, 0.85, 0.89] },
  sunset: { light: [1.0, 0.885, 0.775], shade: [0.90, 0.66, 0.56] },
  night:  { light: [0.20, 0.275, 0.47], shade: [0.045, 0.075, 0.18] },
};

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const mix = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const ease = t => t * t * (3 - 2 * t);

const stageEl = document.getElementById('stage');
const burnButton = document.getElementById('burn');
const times = document.getElementById('times');
const timeButtons = [...times.querySelectorAll('button')];
const announce = document.getElementById('announce');
const calm = matchMedia('(prefers-reduced-motion: reduce)');

let stage;
let phase = 'loading';       // loading, opening, burning, exploring
let burnT = 0, burnSoft = false, burnByKeys = false;

let scene = sceneById(opening.reveals);
let edge = null;             // { parent, child } while between two scenes
let pos = 0, speed = 0, target = 0;
let settling = false;
let swap = null;             // { from, to, t } for the reduced motion crossfade

let time = 'day';            // the visitor's choice
let weights = { day: 1, sunset: 0, night: 0 };
let fade = null;             // { from, to, t }

const pans = Object.fromEntries(scenes.map(s => [s.id, { x: 0, y: 0 }]));
let panSpeed = 0;
const lean = { x: 0, y: 0, tx: 0, ty: 0 };   // parallax, -1 to 1

const soft = () => !stage.gl || calm.matches;

// ---------------------------------------------------------------- drawing

let raf = 0, last = 0, clock = 0;

function wake() {
  if (!raf && stage) { last = 0; raf = requestAnimationFrame(tick); }
}

function tick(now) {
  raf = 0;
  const dt = last ? Math.min(0.1, (now - last) / 1000) : 1 / 60;
  last = now;
  clock += dt;
  let moving = stepBurn(dt);
  moving = stepFade(dt) || moving;
  moving = stepSwap(dt) || moving;
  moving = stepZoom(dt) || moving;
  moving = stepPan(dt) || moving;
  moving = stepLean(dt) || moving;
  moving = draw(dt) || moving;
  showTimes();
  if (moving && !raf) raf = requestAnimationFrame(tick);
}

const onChildSide = () => edge && pos >= SWAP;
const shownScene = () => (edge ? (onChildSide() ? edge.child : edge.parent) : scene);

function layersFor(s, share = 1) {
  if (!hasTimes(s)) return [{ src: s.images.day, weight: share }];
  const sum = {};
  for (const t in weights) sum[imageFor(s, t)] = (sum[imageFor(s, t)] || 0) + weights[t] * share;
  return Object.entries(sum).map(([src, weight]) => ({ src, weight }));
}

// The part of the picture in the window: its centre and size as fractions of the picture.
function viewNow() {
  const size = coverSize(stage.width, stage.height, stage.aspect);
  const s = shownScene();
  let scale = 1, hold = 1, focus = { x: 0.5, y: 0.5 }, pan = pans[s.id];
  if (edge && !onChildSide()) {
    const way = pos / SWAP;
    scale = MAX_SCALE ** way;
    focus = edge.child.focus;
    hold = 1 - smooth(0, 1, way);   // brings the focus point to the middle on the way in
  } else if (edge) {
    const left = 1 - (pos - SWAP) / (1 - SWAP);
    scale = 1 + (CHILD_SCALE - 1) * left * left;
  }
  if (swap) pan = { x: mix(pans[swap.from.id].x, pans[swap.to.id].x, ease(swap.t)) };
  const cx = clamp(0.5 + pan.x, size.w / 2, 1 - size.w / 2) + lean.x * 0.02 * size.w;
  const cy = 0.5 + lean.y * 0.02 * size.h;
  const w = size.w / scale, h = size.h / scale;
  return {
    w, h, hold, scale,
    x: clamp(focus.x + (cx - focus.x) * hold / scale, w / 2, 1 - w / 2),
    y: clamp(focus.y + (cy - focus.y) * hold / scale, h / 2, 1 - h / 2),
  };
}

function mistNow() {
  if (!edge || pos <= MIST_FROM) return null;
  const cover = smooth(MIST_FROM, MIST_FULL, pos) * (1 - smooth(MIST_THIN, 1, pos));
  const blend = key => [0, 1, 2].map(i =>
    Object.keys(MIST).reduce((n, t) => n + MIST[t][key][i] * weights[t], 0));
  return { cover, travel: pos, light: blend('light'), shade: blend('shade') };
}

function draw(dt) {
  let layers;
  if (phase === 'loading' || phase === 'opening') {
    layers = [{ src: opening.image, weight: 1 }];
  } else if (phase === 'burning' && burnSoft) {
    layers = [{ src: opening.image, weight: 1 - ease(burnT) }, ...layersFor(scene, ease(burnT))];
  } else if (swap) {
    layers = [...layersFor(swap.from, 1 - ease(swap.t)), ...layersFor(swap.to, ease(swap.t))];
  } else {
    layers = layersFor(shownScene());
  }
  return stage.render({
    layers, view: viewNow(), mist: mistNow(), dt, time: clock,
    burn: phase === 'burning' && !burnSoft ? burnT : null,
  });
}

// ---------------------------------------------------------------- the opening

function startBurn(x, y, byKeys) {
  if (phase !== 'opening') return;
  phase = 'burning';
  burnT = 0;
  burnSoft = soft();
  burnByKeys = byKeys;
  panSpeed = 0;
  pointers.clear();
  burnButton.remove();
  if (!burnSoft) {
    const v = viewNow();
    stage.startBurn(opening.image, {
      x: v.x + (x / stage.width - 0.5) * v.w,
      y: v.y + (y / stage.height - 0.5) * v.h,
    }, v);
  }
  wake();
}

function stepBurn(dt) {
  if (phase !== 'burning') return false;
  burnT = Math.min(1, burnT + dt / (burnSoft ? SOFT_FADE : BURN));
  if (burnT < 1) return true;
  if (burnSoft) stage.free(opening.image); else stage.endBurn();
  phase = 'exploring';
  // scrolling that began during the burn does not carry over
  if (performance.now() - wheelAt < WHEEL_QUIET) ignoring = true;
  say(scene);
  showTimes();
  if (burnByKeys) timeButtons.find(b => b.dataset.time === time).focus();
  return true;
}

// ---------------------------------------------------------------- time of day

function chooseTime(next) {
  if (next === time) return;
  time = next;
  for (const b of timeButtons) b.setAttribute('aria-pressed', String(b.dataset.time === time));
  applyTime();
}

// Crossfades to the chosen time once every picture it needs is there.
function applyTime() {
  if (!scenes.filter(s => hasTimes(s)).every(s => stage.has(imageFor(s, time)))) return;
  if (fade ? fade.to === time : weights[time] === 1) return;
  fade = { from: { ...weights }, to: time, t: 0 };
  wake();
}

function stepFade(dt) {
  if (!fade) return false;
  fade.t = Math.min(1, fade.t + dt / FADE);
  for (const t in weights) weights[t] = mix(fade.from[t], t === fade.to ? 1 : 0, ease(fade.t));
  if (fade.t === 1) {
    for (const t in weights) weights[t] = t === fade.to ? 1 : 0;
    fade = null;
  }
  return true;
}

function showTimes() {
  const s = swap ? swap.to : shownScene();
  const show = phase === 'exploring' && hasTimes(s) && !(edge && pos > WAIT_AT + 0.03);
  if (show === times.classList.contains('shown')) return;
  times.classList.toggle('shown', show);
  times.inert = !show;
}

// ---------------------------------------------------------------- zooming

// Never let a visitor reach a scene whose picture has not loaded.
const ready = s => layersFor(s).every(l => !l.weight || stage.has(l.src));

const WHEEL_QUIET = 200;     // a pause this long ends a gesture
const SETTLE_AFTER = 380;
let wheelAt = -1e9, inputAt = -1e9;
let ignoring = false;        // the rest of a gesture that has already reached a scene
let pinching = false;
let settleTimer = 0;
let softPush = 0;

// Finds the stretch of journey that lies in the given direction, if there is one.
function enterEdge(direction) {
  if (edge) return true;
  if (direction > 0) {
    const child = childrenOf(scene.id)[0];
    if (!child) return false;
    edge = { parent: scene, child };
    pos = target = 0;
  } else {
    const parent = scene.parent && sceneById(scene.parent);
    if (!parent) return false;
    edge = { parent, child: scene };
    pos = target = 1;
  }
  speed = 0;
  return true;
}

function limit(t) {
  return clamp(t, ready(edge.parent) ? 0 : 1, ready(edge.child) ? 1 : WAIT_AT);
}

// amount is a share of the journey between two scenes, positive to go in
function zoomBy(amount) {
  if (phase !== 'exploring' || ignoring || swap || !amount) return;
  if (soft() && !edge) {
    softPush = Math.sign(softPush) === Math.sign(amount) ? softPush + amount : amount;
    if (Math.abs(softPush) >= 0.12) crossTo(Math.sign(amount));
    return;
  }
  if (!enterEdge(Math.sign(amount))) return;
  // changing direction, or interrupting a settle, takes effect at once
  if (settling || (target - pos) * amount < 0) target = pos;
  settling = false;
  target = limit(target + amount);
  inputAt = performance.now();
  clearTimeout(settleTimer);
  settleTimer = setTimeout(settle, SETTLE_AFTER);
  wake();
}

function settle() {
  if (!edge || pinching) return;
  const rest = performance.now() - inputAt;
  if (rest < SETTLE_AFTER - 20) { settleTimer = setTimeout(settle, SETTLE_AFTER - rest); return; }
  if (target > MIST_FROM - 0.02 && target < 1) {
    target = target >= SWAP ? 1 : 0;
    settling = true;
    wake();
  }
}

function stepZoom(dt) {
  if (!edge) return false;
  const pull = settling ? 4.5 : 8;
  // slower through the cloud, so there is time to fall through it
  const inCloud = smooth(MIST_FROM - 0.12, MIST_FROM, pos);
  const top = mix(0.85, 0.36, inCloud);
  const steps = Math.ceil(dt / 0.008), h = dt / steps;
  for (let i = 0; i < steps; i++) {
    speed += (pull * pull * (target - pos) - 2 * pull * speed) * h;
    speed = clamp(speed, -top, top);
    pos = clamp(pos + speed * h, 0, 1);
  }
  if (Math.abs(target - pos) < 0.0006 && Math.abs(speed) < 0.004) {
    pos = target;
    speed = 0;
    if (pos === 0 || pos === 1) arrive(pos ? edge.child : edge.parent);
    else say(shownScene());   // resting part of the way in
    return false;
  }
  return true;
}

function arrive(next) {
  const changed = next !== scene;
  scene = next;
  edge = null;
  pos = target = speed = 0;
  settling = false;
  say(scene);
  if (!changed) return;
  if (performance.now() - wheelAt < WHEEL_QUIET || pinching) ignoring = true;
}

// Tells screen readers where the visitor is, once per place.
function say(s) {
  if (announce.textContent !== s.alt) announce.textContent = s.alt;
}

function crossTo(direction) {
  softPush = 0;
  const next = direction > 0 ? childrenOf(scene.id)[0] : scene.parent && sceneById(scene.parent);
  if (!next || !ready(next) || swap) return;
  swap = { from: scene, to: next, t: 0 };
  ignoring = performance.now() - wheelAt < WHEEL_QUIET || pinching;
  wake();
}

function stepSwap(dt) {
  if (!swap) return false;
  swap.t = Math.min(1, swap.t + dt / SOFT_FADE);
  if (swap.t === 1) {
    const { to } = swap;
    swap = null;
    arrive(to);
  }
  return true;
}

function zoomByKey(direction) {
  if (phase !== 'exploring' || swap) return;
  if (soft() && !edge) { crossTo(direction); return; }
  if (!enterEdge(direction)) return;
  settling = false;
  const stop = direction > 0
    ? KEY_STOPS.find(s => s > target + 0.01) ?? 1
    : [...KEY_STOPS].reverse().find(s => s < target - 0.01) ?? 0;
  target = limit(stop);
  wake();
}

// ---------------------------------------------------------------- panning and parallax

function panBy(px) {
  const v = viewNow();
  const { w } = coverSize(stage.width, stage.height, stage.aspect);
  const reach = (1 - w) / 2;
  const pan = pans[shownScene().id];
  const before = pan.x;
  pan.x = clamp(pan.x - (px / stage.width) * w / Math.max(0.3, v.hold), -reach, reach);
  return pan.x !== before;
}

const canPan = () => stage.width / stage.height < stage.aspect - 0.005 && phase !== 'burning' && !swap;

function stepPan(dt) {
  if (!panSpeed || dragging) return false;
  if (!canPan() || !panBy(panSpeed * dt)) { panSpeed = 0; return false; }
  panSpeed *= Math.exp(-4.5 * dt);
  if (Math.abs(panSpeed) < 6) panSpeed = 0;
  return true;
}

function stepLean(dt) {
  if (soft()) lean.tx = lean.ty = 0;
  const k = 1 - Math.exp(-2.2 * dt);
  let moving = false;
  for (const a of ['x', 'y']) {
    const gap = lean[`t${a}`] - lean[a];
    if (Math.abs(gap) < 0.002) continue;
    lean[a] += gap * k;
    moving = true;
  }
  return moving;
}

// ---------------------------------------------------------------- input

const pointers = new Map();
let dragging = false, dragged = false, pinchGap = 0;

const gapNow = () => {
  const [a, b] = [...pointers.values()];
  return Math.hypot(a.x - b.x, a.y - b.y);
};

stageEl.addEventListener('pointerdown', e => {
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  if (e.pointerType !== 'mouse') lean.tx = lean.ty = 0;
  if (!pointers.size) dragged = false;
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, startX: e.clientX, at: e.timeStamp });
  panSpeed = 0;
  dragging = false;
  if (pointers.size === 2) { pinchGap = gapNow(); pinching = true; dragged = true; }
});

addEventListener('pointermove', e => {
  if (!stage) return;
  if (e.pointerType === 'mouse' && !soft()) {
    lean.tx = clamp(e.clientX / stage.width * 2 - 1, -1, 1);
    lean.ty = clamp(e.clientY / stage.height * 2 - 1, -1, 1);
    if (phase !== 'loading') wake();
  }
  const p = pointers.get(e.pointerId);
  if (!p) return;
  const dx = e.clientX - p.x, dt = Math.max(1, e.timeStamp - p.at) / 1000;
  p.x = e.clientX; p.y = e.clientY; p.at = e.timeStamp;
  if (pointers.size === 2) {
    const gap = Math.max(20, gapNow());
    pinchBy(gap / Math.max(20, pinchGap));
    pinchGap = gap;
  } else if (pointers.size === 1 && canPan() && !pinching && phase !== 'loading') {
    if (!dragging && Math.abs(p.x - p.startX) < 8) return;
    dragging = dragged = true;
    panBy(dx);
    panSpeed = mix(panSpeed, dx / dt, 0.35);
    wake();
  }
});

function release(e) {
  const p = pointers.get(e.pointerId);
  if (!p) return;
  pointers.delete(e.pointerId);
  if (pinching && pointers.size < 2) {
    // the second finger lifting ends the pinch, the first must lift before it can drag
    if (!pointers.size) { pinching = false; ignoring = false; }
    softPush = 0;
    clearTimeout(settleTimer);
    settleTimer = setTimeout(settle, SETTLE_AFTER);
  }
  if (dragging) {
    dragging = false;
    if (e.timeStamp - p.at > 90) panSpeed = 0;
    panSpeed = clamp(panSpeed, -2500, 2500);
    wake();
  }
}
addEventListener('pointerup', release);
addEventListener('pointercancel', release);

function pinchBy(ratio) {
  zoomBy(Math.log(ratio) / Math.log(MAX_SCALE) * SWAP * PINCH_GAIN);
}

// Scrolling goes by how the fingers or wheel physically move, as on Milette's other
// sites: up is in. Macs report wheels the other way round, so they are turned back.
const isMac = /mac/i.test(navigator.userAgentData?.platform || navigator.platform || '');
const inverted = e => (typeof e.webkitDirectionInvertedFromDevice === 'boolean'
  ? e.webkitDirectionInvertedFromDevice : isMac);
let ignoredSign = 0;

addEventListener('wheel', e => {
  e.preventDefault();
  if (!stage || !e.deltaY) return;
  const now = performance.now();
  const unit = e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? innerHeight : 1;
  let dy = e.deltaY * unit;
  if (e.ctrlKey) dy = -clamp(dy, -25, 25);             // a trackpad pinch
  else dy = clamp(inverted(e) ? dy : -dy, -120, 120);
  const sign = Math.sign(dy);
  // a pause or a change of direction is a new gesture
  if (now - wheelAt > WHEEL_QUIET || (ignoring && ignoredSign && sign !== ignoredSign)) {
    ignoring = pinching && ignoring;
    softPush = 0;
  }
  ignoredSign = sign;
  wheelAt = now;
  if (e.ctrlKey) pinchBy(Math.exp(dy * 0.01));
  else zoomBy(dy / WHEEL_TRAVEL);
}, { passive: false });

// Safari's own pinch events, and anything else that would zoom or scroll the page
let gestureScale = 1;
addEventListener('gesturestart', e => { e.preventDefault(); gestureScale = 1; if (!pointers.size) ignoring = false; }, { passive: false });
addEventListener('gesturechange', e => {
  e.preventDefault();
  if (pointers.size || !stage) return;
  pinching = true;
  pinchBy(e.scale / gestureScale);
  gestureScale = e.scale;
}, { passive: false });
addEventListener('gestureend', e => {
  e.preventDefault();
  if (pointers.size) return;
  pinching = ignoring = false;
  softPush = 0;
  clearTimeout(settleTimer);
  settleTimer = setTimeout(settle, SETTLE_AFTER);
}, { passive: false });
stageEl.addEventListener('touchmove', e => e.preventDefault(), { passive: false });
stageEl.addEventListener('dragstart', e => e.preventDefault());

burnButton.addEventListener('click', e => {
  if (dragged && e.detail) { dragged = false; return; }
  // keyboards and screen readers have no position, so the fire starts in the middle
  if (e.detail) startBurn(e.clientX, e.clientY, false);
  else startBurn(stage.width / 2, stage.height / 2, true);
});

addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey || !stage) return;
  if (e.key === 'Enter' || e.key === ' ') {
    if (phase !== 'opening') return;
    e.preventDefault();
    if (!e.repeat) startBurn(stage.width / 2, stage.height / 2, true);
  } else if (['+', '=', '-', '_'].includes(e.key)) {
    e.preventDefault();
    if (!e.repeat) zoomByKey(e.key === '+' || e.key === '=' ? 1 : -1);
  }
});

times.addEventListener('click', e => {
  const button = e.target.closest('button');
  if (button) chooseTime(button.dataset.time);
});

function resize() {
  if (!stage?.aspect) return;
  stage.resize();
  if (phase === 'loading') return;
  for (const s of scenes) {
    const reach = (1 - coverSize(stage.width, stage.height, stage.aspect).w) / 2;
    pans[s.id].x = clamp(pans[s.id].x, -reach, reach);
  }
  draw(0);
  wake();
}
addEventListener('resize', resize);
calm.addEventListener('change', wake);

// ---------------------------------------------------------------- loading

async function start() {
  stage = await createStage(stageEl);
  stage.onrestore = wake;
  await Promise.all([stage.load(opening.image), stage.load(scene.images.day)]);
  stage.resize();
  draw(0);
  requestAnimationFrame(() => stage.show());
  phase = 'opening';
  burnButton.disabled = false;

  const rest = new Set(scenes.flatMap(s => Object.values(s.images)));
  for (const src of rest) {
    // one missing picture should not hold up the others
    try {
      await stage.load(src);
    } catch {
      if (scenes.some(s => hasTimes(s) && imageFor(s, time) === src)) chooseTime('day');
      continue;
    }
    applyTime();
  }
}
start();
