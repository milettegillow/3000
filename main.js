import { opening, welcome, scenes, sceneById, childrenOf, timesOf, pictureFor } from './scenes.js';
import { createStage } from './stage.js';
import { makeTroupe } from './actors.js';

const BURN = 3.8;            // seconds
const FADE = 1.6;            // between times of day
const SOFT_FADE = 1;         // crossfades that replace the burn and zoom
const MAX_SCALE = 6;         // how far a place is enlarged by the time it is lost in mist
const CHILD_SCALE = 1.25;    // how enlarged the next one is when the mist parts
// milestones on the way from a parent (0) to a child (1)
const MIST_FROM = 0.6, MIST_FULL = 0.76, SWAP = 0.8, MIST_THIN = 0.84;
const WAIT_AT = 0.55;        // held here while the next place is still loading
const KEY_STOPS = [0, 0.3, 0.55, 1];
const WHEEL_TRAVEL = 1100;   // pixels of scrolling from one place to the next
const PINCH_GAIN = 1.4;
const TILT_MOST = 1.35;

const MIST = {
  day:    { light: [0.985, 0.99, 1.0],  shade: [0.80, 0.85, 0.89] },
  sunset: { light: [1.0, 0.885, 0.775], shade: [0.90, 0.66, 0.56] },
  night:  { light: [0.20, 0.275, 0.47], shade: [0.045, 0.075, 0.18] },
};

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const mix = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const ease = t => t * t * (3 - 2 * t);
const rad = d => d * Math.PI / 180;
const turnTo = (a, b) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a));   // the short way round

const $ = id => document.getElementById(id);
const stageEl = $('stage'), burnButton = $('burn'), prompt = $('prompt'), times = $('times'), announce = $('announce'), note = $('note'), noteText = $('note-text'), list = $('list');
const timeButtons = [...times.querySelectorAll('button')];
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const byTouch = matchMedia('(hover: none)');

let stage;
let phase = 'loading';       // loading, opening, burning, exploring
let burnT = 0, burnByKeys = false;

let scene = sceneById(opening.reveals);
let edge = null;             // { parent, child } while between two places
let pos = 0, speed = 0, target = 0;
let settling = false;
let swap = null;             // { from, to, t } for the reduced motion crossfade

let time = 'day';            // the visitor's choice
let weights = { day: 1, sunset: 0, night: 0 };
let fade = null;             // { from, to, t }
const said = new Set();       // cards that have already opened by themselves
let lift = null;              // { scene, turn, tilt } while the view drifts towards something
const cameFrom = {};          // the place just left, by the scene around it: zooming in goes back there

const looks = Object.fromEntries(scenes.map(s => [s.id, { turn: rad(s.start.turn), tilt: rad(s.start.tilt) }]));
if (innerHeight > innerWidth) looks[opening.reveals].turn = rad(scenes[0].start.tall ?? scenes[0].start.turn);
const spin = { turn: 0, tilt: 0 };             // what is left of a flick
const lean = { x: 0, y: 0, tx: 0, ty: 0 };     // the picture leans a little towards the mouse

const troupes = new Map();
const glow = {};                               // how gold each touchable thing is, by its name
let hover = null;                              // what the mouse is over
let pulse = null, quietSince = 0;
let mouse = null;

const soft = () => calm.matches;
const now = () => performance.now() / 1000;

// ---------------------------------------------------------------- each frame

let last = 0, clock = 40;

function tick() {
  requestAnimationFrame(tick);
  if (document.hidden || !stage) return;
  const t = now(), dt = last ? Math.min(0.1, t - last) : 1 / 60;
  last = t;
  clock += soft() ? dt * 0.35 : dt;
  stepBurn(dt); stepFade(dt); stepSwap(dt); stepZoom(dt); stepSpin(dt); stepLean(dt); stepGlow(dt);
  draw(dt);
  showTimes();
}

const onChildSide = () => edge && pos >= SWAP;
const shownScene = () => (edge ? (onChildSide() ? edge.child : edge.parent) : scene);

// how much of the view is above and below the middle: wide on a laptop, tall on a phone
const reachNow = () => clamp(0.86 / stage.aspect, 0.42, 0.72);

function viewNow() {
  const s = shownScene();
  let scale = 1, { turn, tilt } = looks[s.id];
  if (edge && !onChildSide()) {
    const way = pos / SWAP, k = smooth(0, 0.9, way), to = edge.child.from;
    scale = MAX_SCALE ** way;
    turn = mix(turn, turnTo(turn, rad(to.turn)), k);
    tilt = mix(tilt, rad(to.tilt), k);
  } else if (edge) {
    const left = 1 - (pos - SWAP) / (1 - SWAP);
    scale = 1 + (CHILD_SCALE - 1) * left * left;
  }
  if (phase === 'exploring' || phase === 'opening') { turn += lean.x * 0.035 / scale; tilt -= lean.y * 0.022 / scale; }
  return { turn, tilt: clamp(tilt, -1.5, 1.5), reach: reachNow() / scale, scale };
}

function mistNow() {
  const at = swap ? null : edge && pos > MIST_FROM ? pos : null;
  if (at == null) return null;
  const cover = smooth(MIST_FROM, MIST_FULL, at) * (1 - smooth(MIST_THIN, 1, at));
  const own = edge.child.mist;
  if (own) return { cover, travel: at, light: own.light, shade: own.shade };
  const blend = key => [0, 1, 2].map(i => Object.keys(MIST).reduce((n, t) => n + MIST[t][key][i] * weights[t], 0));
  return { cover, travel: at, light: blend('light'), shade: blend('shade') };
}

function worldOf(s, share = 1) {
  const sum = {};
  for (const t in weights) { const p = pictureFor(s, t); sum[p] = (sum[p] || 0) + weights[t] * share; }
  return {
    layers: Object.entries(sum).map(([name, weight]) => ({ name, weight })),
    map: s.map, facing: s.camera.facing, water: s.water, waterToo: s.waterToo, waterSize: { london: 14, canal: 3, dome: 5, station: 1.3 }[s.id] ?? 2.2,
    near: { surgeons: 0.0008, london: 2, scifi: 2, orbit: 2, mars: 0.1, dome: 0.1 }[s.id] ?? 0.08,
    models: troupes.get(s.id), glow: s === shownScene() ? glow : null,
  };
}

function draw(dt) {
  const shown = phase === 'loading' || phase === 'opening' ? opening : shownScene();
  const view = viewNow();
  troupes.get(shown.id)?.update(clock, weights, glow);
  if (phase === 'burning') troupes.get(opening.id)?.update(clock, { day: 1 }, {});
  let world = worldOf(shown);
  if (swap) { world = worldOf(ease(swap.t) < 0.5 ? swap.from : swap.to); }
  stage.render({
    world, sheet: phase === 'burning' ? worldOf(opening) : null, view, dt, time: clock,
    mist: swap ? { cover: 1 - Math.abs(1 - 2 * ease(swap.t)), travel: 0, light: MIST.day.light, shade: MIST.day.light } : mistNow(),
    burn: phase === 'burning' ? burnT : null,
  });
}

// ---------------------------------------------------------------- the opening

function startBurn(x, y, byKeys) {
  if (phase !== 'opening') return;
  phase = 'burning';
  burnT = 0;
  burnByKeys = byKeys;
  spin.turn = spin.tilt = 0;
  // the view must not jump when the lean stops
  const v = looks[scene.id];
  v.turn += lean.x * 0.035; v.tilt -= lean.y * 0.022; lean.x = lean.y = lean.tx = lean.ty = 0;
  pointers.clear();
  burnButton.remove();
  prompt.classList.remove('shown');
  stage.startBurn({ x: x / stage.width, y: y / stage.height });
}

function stepBurn(dt) {
  if (phase !== 'burning') return;
  burnT = Math.min(1, burnT + dt / (soft() ? SOFT_FADE : BURN));
  if (burnT < 1) return;
  stage.endBurn();
  Object.values(opening.pictures).forEach(p => stage.forget(p));
  troupes.delete(opening.id);
  phase = 'exploring';
  if (performance.now() - wheelAt < WHEEL_QUIET) ignoring = true;
  say(scene);
  sharpen();
  tend();
  setTimeout(() => openNote(welcome, null), 900);
  if (burnByKeys) setTimeout(() => note.focus(), 1000);
}

// ---------------------------------------------------------------- time of day

// A card that opens by itself the first time, with the view drifting to what it's about.
function speak(kind, s, wait) {
  const it = s.says?.[kind], key = `${s.id} ${kind}`;
  if (!it || said.has(key)) return;
  const still = () => scene === s && !edge && !swap && phase === 'exploring' && (kind === 'hello' || time === kind);
  setTimeout(() => {
    if (!still() || said.has(key)) return;
    said.add(key);
    openNote(it.text, null, !!it.look);
  }, wait);
}

function drift(s, to) {
  if (!to || soft()) { if (to) Object.assign(looks[s.id], Object.fromEntries(Object.entries(to).map(([k, v]) => [k, rad(v)]))); return; }
  lift = { scene: s, turn: to.turn == null ? null : rad(to.turn), tilt: rad(to.tilt), t: 0 };
}

function chooseTime(next) {
  if (next === time) return;
  time = next;
  tend();
  applyTime();
  const s = shownScene(), it = s.says?.[next];
  if (it && !edge && !said.has(`${s.id} ${next}`)) { drift(s, it.look); speak(next, s, it.look ? 4200 : 2100); }
}

// Crossfades to the chosen time once the picture is there.
function applyTime() {
  const s = shownScene();
  if (s.pictures[time] && !stage.hasPicture(s.pictures[time])) return;
  if (fade ? fade.to === time : weights[time] === 1) return;
  fade = { from: { ...weights }, to: time, t: 0 };
}

// Keeps the pictures for this place and the ones next to it, and lets go of the rest, so
// phones don't run out of memory.
let tending = Promise.resolve();
function tend() {
  tending = tending.then(async () => {
    if (phase === 'loading' || phase === 'opening' || phase === 'burning') return;
    const s = edge ? (pos >= SWAP ? edge.child : edge.parent) : scene, around = [...childrenOf(s.id), ...(s.from ? [sceneById(s.from.scene)] : [])];
    if (edge) around.push(edge.parent, edge.child);
    const want = new Set([pictureFor(s, time), ...around.map(a => pictureFor(a, time)), ...Object.values(s.pictures)]);
    for (const t in weights) if (weights[t]) want.add(pictureFor(s, t));
    for (const name of [...stage.pictures.keys()]) if (!want.has(name)) stage.forget(name);
    for (const name of want) {
      await stage.loadPicture(name).catch(console.warn);
      if (shownScene() !== s) break;
      if (name === s.pictures[time]) applyTime();
    }
    if (shownScene() !== s) tend();
  });
}

function stepFade(dt) {
  if (!fade) return;
  fade.t = Math.min(1, fade.t + dt / FADE);
  for (const t in weights) weights[t] = mix(fade.from[t], t === fade.to ? 1 : 0, ease(fade.t));
  if (fade.t === 1) { fade = null; sharpen(); tend(); }
}

function showTimes() {
  const s = swap ? swap.to : shownScene(), has = timesOf(s);
  const show = phase === 'exploring' && has.length > 1 && !(edge && pos > WAIT_AT + 0.03);
  if (show) {
    const picked = has.includes(time) ? time : 'day';
    for (const b of timeButtons) { b.hidden = !has.includes(b.dataset.time); b.setAttribute('aria-pressed', String(b.dataset.time === picked)); }
  }
  if (show === times.classList.contains('shown')) return;
  times.classList.toggle('shown', show);
  times.inert = !show;
}

// ---------------------------------------------------------------- touching things

const touchOf = (s, id) => { const t = s.touch?.[id]; return t?.same ? { id: String(t.same), ...s.touch[t.same] } : t && { id: String(id), ...t }; };

// What is at this point of the window: { id, note } or { id, go }, or nothing.
function thingAt(x, y) {
  if (phase !== 'exploring' || edge || swap) return null;
  const d = stage.directionAt(x / stage.width, y / stage.height, viewNow(), scene.camera.facing);
  const moving = troupes.get(scene.id)?.hit(d, byTouch.matches ? 0.02 : 0.008);
  return (moving && touchOf(scene, moving.id)) || touchOf(scene, stage.idAt(scene.map, d, scene.camera.facing)) || null;
}

function stepGlow(dt) {
  const settled = phase === 'exploring' && !edge && !swap;
  if (settled && mouse && !dragging) hover = thingAt(mouse.x, mouse.y); else if (!settled) hover = null;
  stageEl.style.cursor = dragging ? 'grabbing' : hover ? 'pointer' : phase === 'exploring' ? 'grab' : '';
  // now and then, everything that can be touched glimmers once
  if (!settled || note.classList.contains('shown')) { pulse = null; quietSince = clock; }
  else if (!pulse && clock - quietSince > (pulse === null && glimmered !== scene.id ? 1.4 : 13)) { pulse = { t: 0 }; glimmered = scene.id; }
  if (pulse && (pulse.t += dt / 2.6) >= 1) { pulse = null; quietSince = clock; }
  const shimmer = pulse ? Math.sin(Math.PI * pulse.t) ** 2 * 0.62 : 0;
  for (const s of scenes) for (const id in s.touch) glow[id] ??= 0;
  const most = hover ? 1 - Math.exp(-dt * 9) : 1 - Math.exp(-dt * 5);
  for (const id in glow) {
    const own = settled && scene.touch?.[id] ? touchOf(scene, id).id : null;
    const want = own ? Math.max(hover?.id === own ? 1 : 0, shimmer) : 0;
    glow[id] += (want - glow[id]) * most;
    if (glow[id] < 0.002) glow[id] = 0;
  }
}
let glimmered = null;

function touchThing(thing, x, y) {
  if (thing.go) travelTo(sceneById(thing.go));
  else openNote(thing.note, { x, y });
}

function openNote(text, at, low = false) {
  noteText.textContent = text;
  note.classList.toggle('middle', !at);
  note.classList.toggle('low', low);
  note.style.left = note.style.top = '';
  note.classList.add('shown');
  note.inert = false;
  if (!at) return;
  const gap = 22, edgeGap = 16, w = note.offsetWidth, h = note.offsetHeight;
  let x = at.x + gap, y = at.y - h / 2;
  if (x + w > innerWidth - edgeGap) x = at.x - gap - w;
  if (x < edgeGap) { x = clamp(at.x - w / 2, edgeGap, innerWidth - w - edgeGap); y = at.y + gap + h > innerHeight - 100 ? at.y - gap - h : at.y + gap; }
  note.style.left = `${x}px`;
  note.style.top = `${clamp(y, edgeGap, innerHeight - h - edgeGap)}px`;
}

function closeNote() {
  if (!note.classList.contains('shown')) return false;
  note.classList.remove('shown');
  note.inert = true;
  return true;
}

// ---------------------------------------------------------------- zooming

// Never let a visitor reach a place that has not loaded.
const ready = s => stage.hasMap(s.map) && troupes.has(s.id) && Object.entries(weights).every(([t, w]) => !w || stage.hasPicture(pictureFor(s, t)));

const WHEEL_QUIET = 200;     // a pause this long ends a gesture
const SETTLE_AFTER = 380;
let wheelAt = -1e9, inputAt = -1e9;
let ignoring = false;        // the rest of a gesture that has already reached a place
let pinching = false;
let settleTimer = 0;
let softPush = 0;

// The way in that is closest to where the visitor is looking.
function nearestChild(s) {
  if (cameFrom[s.id]) return cameFrom[s.id];
  const v = looks[s.id], away = c => Math.hypot(turnTo(v.turn, rad(c.from.turn)) - v.turn, v.tilt - rad(c.from.tilt));
  return childrenOf(s.id).sort((a, b) => away(a) - away(b))[0];
}

function enterEdge(direction, child = null) {
  if (edge) return true;
  if (direction > 0) {
    child ??= nearestChild(scene);
    if (!child) return false;
    edge = { parent: scene, child };
    pos = target = 0;
  } else {
    const parent = scene.from && sceneById(scene.from.scene);
    if (!parent) return false;
    edge = { parent, child: scene };
    looks[parent.id] = { turn: rad(scene.from.turn), tilt: rad(scene.from.tilt) };
    pos = target = 1;
  }
  closeNote();
  spin.turn = spin.tilt = 0;
  speed = 0;
  return true;
}

function travelTo(child) {
  closeNote();
  if (soft()) { crossTo(1, child); return; }
  if (!enterEdge(1, child)) return;
  target = limit(1);
  settling = true;
}

const limit = t => clamp(t, ready(edge.parent) ? 0 : 1, ready(edge.child) ? 1 : WAIT_AT);

// amount is a share of the journey between two places, positive to go in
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
}

function settle() {
  if (!edge || pinching) return;
  const rest = performance.now() - inputAt;
  if (rest < SETTLE_AFTER - 20) { settleTimer = setTimeout(settle, SETTLE_AFTER - rest); return; }
  if (target > MIST_FROM - 0.02 && target < 1) {
    target = target >= SWAP ? 1 : 0;
    settling = true;
  }
}

function stepZoom(dt) {
  if (!edge) return;
  if (settling && target > 0 && target < 1 && ready(edge.child)) target = 1;   // was waiting for it to load
  const pull = settling ? 4.5 : 8;
  // slower through the cloud, so there is time to fall through it
  const inCloud = smooth(MIST_FROM - 0.12, MIST_FROM, pos);
  const top = mix(settling ? 0.5 : 0.85, 0.34, inCloud);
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
  }
}

function arrive(next) {
  const changed = next !== scene;
  if (changed && edge) { delete cameFrom[next.id]; if (next === edge.parent) cameFrom[next.id] = edge.child; }
  if (changed && edge && next === edge.child) looks[edge.parent.id] = { turn: rad(next.from.turn), tilt: rad(next.from.tilt) };
  if (changed && edge && next === edge.parent) looks[edge.child.id] = { turn: rad(edge.child.start.turn), tilt: rad(edge.child.start.tilt) };
  scene = next;
  edge = null;
  pos = target = speed = 0;
  settling = false;
  quietSince = clock;
  say(scene);
  if (!changed) return;
  if (performance.now() - wheelAt < WHEEL_QUIET || pinching) ignoring = true;
  sharpen();
  settleIn(scene);
}

// Just arrived: keep what's nearby, look the right way, and say hello.
function settleIn(s) {
  tend();
  if (s.id === 'mars' && !(time === 'night' && said.has('mars night'))) drift(s, s.start);
  speak('hello', s, 1200);
  if (time !== 'day' && s.says?.[time] && (said.has(`${s.id} hello`) || !s.says.hello)) { drift(s, s.says[time].look); speak(time, s, 4200); }
}

// The large version of what is in view, once the visitor has come to rest.
let sharpenTimer = 0;
function sharpen() {
  clearTimeout(sharpenTimer);
  sharpenTimer = setTimeout(() => { if (!edge) stage.sharpen(scene.oneSize ? [] : [pictureFor(scene, time)]); }, 500);
}

// Tells screen readers where the visitor is and what there is to read and do.
function say(s) {
  if (announce.textContent === s.alt) return;
  announce.textContent = s.alt;
  list.replaceChildren();
  const add = (label, act) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = label; b.addEventListener('click', act); list.append(b); };
  for (const t of Object.values(s.touch || {})) if (t.note) { const p = document.createElement('p'); p.textContent = t.note; list.append(p); }
  for (const c of childrenOf(s.id)) add(`Go to the ${c.label || c.id}`, () => travelTo(c));
  if (s.from) add('Go back', () => zoomByKey(-1));
}

function crossTo(direction, child) {
  softPush = 0;
  const next = direction > 0 ? child ?? nearestChild(scene) : scene.from && sceneById(scene.from.scene);
  if (!next || !ready(next) || swap) return;
  closeNote();
  swap = { from: scene, to: next, t: 0 };
  ignoring = performance.now() - wheelAt < WHEEL_QUIET || pinching;
}

function stepSwap(dt) {
  if (!swap) return;
  swap.t = Math.min(1, swap.t + dt / (SOFT_FADE * 1.4));
  if (swap.t >= 0.5 && scene !== swap.to) { scene = swap.to; quietSince = clock; say(scene); }
  if (swap.t === 1) { const { from, to } = swap; swap = null; delete cameFrom[to.id]; if (from.from?.scene === to.id) cameFrom[to.id] = from; sharpen(); settleIn(scene); }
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
}

// ---------------------------------------------------------------- looking around

function lookBy(dx, dy) {
  const s = shownScene(), v = looks[s.id], view = viewNow();
  const per = 2 * view.reach / stage.height;
  v.turn -= dx * per;
  v.tilt = clamp(v.tilt + dy * per, -TILT_MOST, TILT_MOST);
}
const canLook = () => (phase === 'exploring' && !swap && !(edge && pos > 0.02 && !onChildSide())) || phase === 'opening';

function stepSpin(dt) {
  if (lift) {
    const v = looks[lift.scene.id];
    lift.t += dt;
    if (dragging || edge || swap || scene !== lift.scene || lift.t > 9) lift = null;
    else {
      const k = 1 - Math.exp(-1.5 * dt * smooth(0, 1.2, lift.t)), most = 0.26 * dt;
      if (lift.turn != null) v.turn += clamp((turnTo(v.turn, lift.turn) - v.turn) * k, -most, most);
      v.tilt += clamp((lift.tilt - v.tilt) * k, -most, most);
    }
  }
  if (dragging || (!spin.turn && !spin.tilt)) return;
  if (!canLook()) { spin.turn = spin.tilt = 0; return; }
  lookBy(spin.turn * dt, spin.tilt * dt);
  const k = Math.exp(-3.6 * dt);
  spin.turn *= k; spin.tilt *= k;
  if (Math.hypot(spin.turn, spin.tilt) < 4) spin.turn = spin.tilt = 0;
}

function stepLean(dt) {
  if (soft()) lean.tx = lean.ty = 0;
  const k = 1 - Math.exp(-2.2 * dt);
  lean.x += (lean.tx - lean.x) * k;
  lean.y += (lean.ty - lean.y) * k;
}

// ---------------------------------------------------------------- input

const pointers = new Map();
let dragging = false, dragged = false, pinchGap = 0;

const gapNow = () => { const [a, b] = [...pointers.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };

stageEl.addEventListener('pointerdown', e => {
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  if (e.pointerType !== 'mouse') { lean.tx = lean.ty = 0; mouse = null; hover = null; }
  if (!pointers.size) dragged = false;
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, startX: e.clientX, startY: e.clientY, at: e.timeStamp });
  spin.turn = spin.tilt = 0;
  dragging = false;
  if (pointers.size === 2) { pinchGap = gapNow(); pinching = true; dragged = true; }
});

addEventListener('pointermove', e => {
  if (!stage) return;
  if (e.pointerType === 'mouse') {
    mouse = { x: e.clientX, y: e.clientY };
    if (!soft() && phase !== 'burning') { lean.tx = clamp(e.clientX / stage.width * 2 - 1, -1, 1); lean.ty = clamp(e.clientY / stage.height * 2 - 1, -1, 1); }
  }
  const p = pointers.get(e.pointerId);
  if (!p) return;
  const dx = e.clientX - p.x, dy = e.clientY - p.y, dt = Math.max(1, e.timeStamp - p.at) / 1000;
  p.x = e.clientX; p.y = e.clientY; p.at = e.timeStamp;
  if (pointers.size === 2) {
    const gap = Math.max(20, gapNow());
    pinchBy(gap / Math.max(20, pinchGap));
    pinchGap = gap;
  } else if (pointers.size === 1 && canLook() && !pinching && phase !== 'loading') {
    if (!dragging && Math.hypot(p.x - p.startX, p.y - p.startY) < 7) return;
    if (!dragging) closeNote();
    dragging = dragged = true;
    delete cameFrom[scene.id];
    lookBy(dx, dy);
    spin.turn = mix(spin.turn, dx / dt, 0.35);
    spin.tilt = mix(spin.tilt, dy / dt, 0.35);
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
    if (e.timeStamp - p.at > 90) spin.turn = spin.tilt = 0;
    spin.turn = clamp(spin.turn, -2500, 2500); spin.tilt = clamp(spin.tilt, -1500, 1500);
  } else if (e.type === 'pointerup' && !dragged && phase === 'exploring') {
    if (closeNote()) return;
    const thing = thingAt(e.clientX, e.clientY);
    if (thing) touchThing(thing, e.clientX, e.clientY);
  }
}
addEventListener('pointerup', release);
addEventListener('pointercancel', release);
document.addEventListener('mouseleave', () => { mouse = null; hover = null; });

function pinchBy(ratio) { zoomBy(Math.log(ratio) / Math.log(MAX_SCALE) * SWAP * PINCH_GAIN); }

// Scrolling goes by how the fingers or wheel physically move, as on Milette's other
// sites: up is in. Macs report wheels the other way round, so they are turned back.
const isMac = /mac/i.test(navigator.userAgentData?.platform || navigator.platform || '');
const inverted = e => (typeof e.webkitDirectionInvertedFromDevice === 'boolean' ? e.webkitDirectionInvertedFromDevice : isMac);
let ignoredSign = 0;

addEventListener('wheel', e => {
  e.preventDefault();
  if (!stage || !e.deltaY) return;
  const t = performance.now();
  const unit = e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? innerHeight : 1;
  let dy = e.deltaY * unit;
  if (e.ctrlKey) dy = -clamp(dy, -25, 25);             // a trackpad pinch
  else dy = clamp(inverted(e) ? dy : -dy, -120, 120);
  const sign = Math.sign(dy);
  // a pause or a change of direction is a new gesture
  if (t - wheelAt > WHEEL_QUIET || (ignoring && ignoredSign && sign !== ignoredSign)) { ignoring = pinching && ignoring; softPush = 0; }
  ignoredSign = sign;
  wheelAt = t;
  if (e.ctrlKey) pinchBy(Math.exp(dy * 0.01)); else zoomBy(dy / WHEEL_TRAVEL);
}, { passive: false });

// Safari's own pinch events, and anything else that would zoom or scroll the page
let gestureScale = 1;
addEventListener('gesturestart', e => { e.preventDefault(); gestureScale = 1; if (!pointers.size) ignoring = false; }, { passive: false });
addEventListener('gesturechange', e => { e.preventDefault(); if (pointers.size || !stage) return; pinching = true; pinchBy(e.scale / gestureScale); gestureScale = e.scale; }, { passive: false });
addEventListener('gestureend', e => { e.preventDefault(); if (pointers.size) return; pinching = ignoring = false; softPush = 0; clearTimeout(settleTimer); settleTimer = setTimeout(settle, SETTLE_AFTER); }, { passive: false });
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
  if (e.key === 'Escape') closeNote();
  else if (phase === 'opening' && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); if (!e.repeat) startBurn(stage.width / 2, stage.height / 2, true); }
  else if (['+', '=', '-', '_'].includes(e.key)) { e.preventDefault(); if (!e.repeat) zoomByKey(e.key === '+' || e.key === '=' ? 1 : -1); }
  else if (e.key.startsWith('Arrow') && canLook()) { e.preventDefault(); lift = null; delete cameFrom[scene.id]; spin.turn += { ArrowLeft: 260, ArrowRight: -260 }[e.key] || 0; spin.tilt += { ArrowUp: 200, ArrowDown: -200 }[e.key] || 0; }
});

times.addEventListener('click', e => { const b = e.target.closest('button'); if (b) { closeNote(); chooseTime(b.dataset.time); } });
note.addEventListener('click', closeNote);
addEventListener('resize', () => stage?.resize());

// ---------------------------------------------------------------- loading

async function prepare(s) {
  await stage.loadMap(s.map);
  if (!troupes.has(s.id)) troupes.set(s.id, await makeTroupe(stage, s));
}

// Without WebGL there is still the idea: one flat picture, a click, and the other.
function plain() {
  stageEl.classList.add('plain');
  prompt.textContent = opening.prompt.mouse;
  prompt.classList.add('shown');
  burnButton.disabled = false;
  burnButton.addEventListener('click', () => { stageEl.classList.add('burnt'); burnButton.remove(); prompt.classList.remove('shown'); announce.textContent = scenes[0].alt; openNote(welcome, null); }, { capture: true });
}

(async () => {
  const made = await createStage(stageEl);
  if (!made) { plain(); return; }
  stage = made;
  if (location.hostname === 'localhost') window.stage3000 = { stage, tend, thing: thingAt, jump(id) { scene = sceneById(id); edge = null; phase = 'exploring'; burnButton.remove(); prompt.classList.remove('shown'); tend(); }, get state() { return { scene: scene.id, phase, pos, target, edge: !!edge, time, hover, weights }; }, look(turn, tilt) { looks[scene.id] = { turn: rad(turn), tilt: rad(tilt) }; }, set clock(v) { clock = v; }, scenes, troupes, weights };
  await Promise.all([stage.loadPicture(opening.pictures.day), stage.loadMap(opening.map)]);
  tick();
  stage.show();
  troupes.set(opening.id, await makeTroupe(stage, opening));
  await Promise.all([prepare(scene), stage.loadPicture(pictureFor(scene, 'day'))]);
  phase = 'opening';
  prompt.textContent = byTouch.matches ? opening.prompt.touch : opening.prompt.mouse;
  prompt.classList.add('shown');
  burnButton.disabled = false;
  stage.sharpen([opening.pictures.day, pictureFor(scene, 'day')]);
  for (const s of scenes.slice(1)) await prepare(s).catch(console.warn);
})();
