import { opening, welcome, tutorial, tapping, scenes, sceneById, childrenOf, wayIn, timesOf, pictureFor } from './scenes.js';
import { createStage } from './stage.js';
import { makeTroupe } from './actors.js';

const BURN = 3.8;            // seconds
const FADE = 1.6;            // between times of day
const SOFT_FADE = 1;         // crossfades that replace the burn and zoom
// milestones on the way from a parent (0) to a child (1): the two views overlap while both move
const FADE_FROM = 0.44, FADE_TO = 0.62, SWAP = 0.53;
const WAIT_AT = 0.4;         // held here while the next place is still loading
const WHEEL_TRAVEL = 1300;   // pixels of scrolling from one place to the next
const PINCH_FULL = 5;        // how far apart two fingers go for the whole journey
const TILT_MOST = 1.35;
const NOTE_LEAST = 8;        // seconds a note stays before another place may replace it
const NOTE_MOST = 25;        // and one older than this closes on arriving somewhere new
const HINT_AFTER = 9;        // seconds without doing anything

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const mix = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const ease = t => t * t * (3 - 2 * t);
const rad = d => d * Math.PI / 180;
const turnTo = (a, b) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a));   // the short way round

const $ = id => document.getElementById(id);
const stageEl = $('stage'), burnButton = $('burn'), prompt = $('prompt'), times = $('times'), announce = $('announce'), note = $('note'), noteText = $('note-text'), list = $('list'), hint = $('hint'), hintText = $('hint-text'), signsEl = $('signs'), zoomEl = $('zoom'), inButton = $('zoom-in'), outButton = $('zoom-out'), leaveButton = $('leave');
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
let heading = 0;             // which way along the edge the last push went
let onward = null;           // somewhere further on, when a click leads through another place
let arrivedFrom = null;
const visited = new Set([opening.reveals]);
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
  stepSigns(); stepHint();
  showTimes();
}

const onChildSide = () => edge && pos >= SWAP;
const shownScene = () => (edge ? (onChildSide() ? edge.child : edge.parent) : scene);

// how much of the view is above and below the middle: wide on a laptop, tall on a phone
const reachNow = () => clamp(0.86 / stage.aspect, 0.42, 0.72);

// A direction in a scene, as the stage counts them: y is up.
const ray = (s, turn, tilt) => { const a = rad(s.camera.facing) - turn; return [Math.cos(a) * Math.cos(tilt), Math.sin(tilt), -Math.sin(a) * Math.cos(tilt)]; };
const along = (v, n) => v.map(c => c * n);
const plus = (a, b) => a.map((c, i) => c + b[i]);
const unit = v => along(v, 1 / Math.hypot(...v));

// Between Earth and Mars both views show the same Earth, so it only ever shrinks or grows.
// These are its place in each, and how big a metre of the first is in the second.
const EARTH = { near: [640, -1070, -3210], far: 400, turn: rad(-20), tilt: rad(7), scale: 14 / 1800 };
EARTH.close = Math.hypot(...EARTH.near);
EARTH.dir = unit(EARTH.near);
const earthAway = p => EARTH.close * (EARTH.far / EARTH.scale / EARTH.close) ** smooth(1, 0, p);

// Where the visitor is in the outer place on the way in, and which way they look.
function parentPose() {
  const { parent, child } = edge, to = child.from, look = looks[parent.id];
  if (child.id === 'orbit') {
    const back = smooth(FADE_FROM, 0, pos), there = ray(parent, EARTH.turn, EARTH.tilt), mine = looks.orbit;
    const seen = unit(EARTH.dir.map((c, i) => mix(c, there[i], back)));
    return { eye: plus(along(there, EARTH.far), along(seen, -earthAway(pos) * EARTH.scale)), turn: mix(mine.turn, turnTo(mine.turn, look.turn), back), tilt: mix(mine.tilt, look.tilt, back) };
  }
  // equal scrolling brings the thing nearer by equal shares, so it feels like one steady zoom
  const w = clamp(pos / FADE_TO, 0, 1), gone = to.far * (1 - to.left ** (w ** 1.25)), k = smooth(0, 0.62, w);
  return { eye: along(ray(parent, rad(to.turn), rad(to.tilt)), gone), turn: mix(look.turn, turnTo(look.turn, rad(to.turn)), k), tilt: mix(look.tilt, rad(to.tilt), k) };
}

// The same for the inner place, which is entered from a little way off.
function childPose() {
  const { child } = edge, look = looks[child.id], e = child.enter;
  if (child.id === 'orbit') return { eye: along(EARTH.dir, EARTH.close - earthAway(pos)), ...look };
  const left = 1 - clamp((pos - FADE_FROM) / (1 - FADE_FROM), 0, 1), away = left ** 1.9, k = smooth(0, 0.92, left);
  const start = rad(child.start.turn), eye = e.out ? along(ray(child, rad(e.from[0]), rad(e.from[1])), e.out * away) : plus(along(ray(child, start, 0), e.forward * away), [0, e.up * away, 0]);
  return { eye, turn: mix(look.turn, turnTo(look.turn, rad(e.turn ?? child.start.turn)), k), tilt: mix(look.tilt, rad(e.tilt), k) };
}

function finish(pose) {
  let { eye = null, turn, tilt } = pose;
  if (phase === 'exploring' || phase === 'opening') { turn += lean.x * 0.035; tilt -= lean.y * 0.022; }
  return { eye, turn, tilt: clamp(tilt, -1.5, 1.5), reach: reachNow() };
}

const viewNow = () => finish(!edge ? looks[scene.id] : onChildSide() ? childPose() : parentPose());

function worldOf(s, share = 1) {
  const sum = {};
  for (const t in weights) { const p = pictureFor(s, t); sum[p] = (sum[p] || 0) + weights[t] * share; }
  return {
    layers: Object.entries(sum).map(([name, weight]) => ({ name, weight })),
    map: s.map, facing: s.camera.facing, water: s.water, waterToo: s.waterToo, waterSize: { london: 14, canal: 3, dome: 5, station: 1.3 }[s.id] ?? 2.2,
    near: { surgeons: 0.0008, london: 2, scifi: 2, orbit: 2, mars: 0.1, dome: 0.1, space: 0.05, heart: 0.05 }[s.id] ?? 0.08, empty: s.empty, behind: s.behind, globe: s.globe,
    models: troupes.get(s.id), glow: s === shownScene() ? glow : null,
  };
}

function draw(dt) {
  const early = phase === 'loading' || phase === 'opening';
  let first = early ? opening : scene, view = null, next = null;
  if (swap) {
    first = swap.from;
    view = finish(looks[first.id]);
    next = { scene: swap.to, view: finish(looks[swap.to.id]), share: ease(swap.t) };
  } else if (edge) {
    const share = smooth(FADE_FROM, FADE_TO, pos), outer = share < 1 && { scene: edge.parent, view: finish(parentPose()) }, inner = share > 0 && { scene: edge.child, view: finish(childPose()), share };
    ({ scene: first, view } = outer || inner);
    if (outer && inner) next = inner;
  } else view = finish(looks[scene.id]);
  troupes.get(first.id)?.update(clock, weights, glow);
  if (next) troupes.get(next.scene.id)?.update(clock, weights, glow);
  if (phase === 'burning') troupes.get(opening.id)?.update(clock, { day: 1 }, {});
  stage.render({
    world: worldOf(first), view, dt, time: clock,
    next: next && { world: worldOf(next.scene), view: next.view, share: next.share },
    rush: edge && !soft() ? clamp(Math.abs(speed) * 3.2, 0, 1) * Math.sin(Math.PI * pos) : 0,
    sheet: phase === 'burning' ? worldOf(opening) : null, burn: phase === 'burning' ? burnT : null,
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
  setTimeout(() => { if (!edge && scene.id === opening.reveals) openNote(welcome, null); }, 900);
  setTimeout(() => { if (!edge && scene.id === opening.reveals) showHint(tutorial); }, 1500);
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
    // whatever they are reading gets its time first
    if (noteShown() && clock - noteAt < NOTE_LEAST) { speak(kind, s, 500); return; }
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
const BEYOND = { orbit: 'mars', mars: 'orbit' };      // zooming out of one carries on to the other
function tend() {
  tending = tending.then(async () => {
    if (phase === 'loading' || phase === 'opening' || phase === 'burning') return;
    const s = edge ? (pos >= SWAP ? edge.child : edge.parent) : scene, around = [...childrenOf(s.id), ...(s.from ? [sceneById(s.from.scene)] : [])];
    if (edge) around.push(edge.parent, edge.child);
    if (BEYOND[s.id]) around.push(sceneById(BEYOND[s.id]));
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
  const show = phase === 'exploring' && has.length > 1 && (!edge || (timesOf(edge.parent).length > 1 && timesOf(edge.child).length > 1));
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
  if (phase !== 'exploring' || swap) return null;
  const here = shownScene(), view = viewNow(), d = stage.directionAt(x / stage.width, y / stage.height, view, here.camera.facing);
  const moving = troupes.get(here.id)?.hit(d, byTouch.matches ? 0.02 : 0.008, view.eye);
  // on the way somewhere, other places can still be picked, but there's no time to read
  if (edge) { const thing = moving && touchOf(here, moving.id); return thing?.go ? thing : null; }
  return (moving && touchOf(scene, moving.id)) || touchOf(scene, stage.idAt(scene.map, d, scene.camera.facing)) || null;
}

function stepGlow(dt) {
  const settled = phase === 'exploring' && !edge && !swap;
  if (phase === 'exploring' && !swap && mouse && !dragging) hover = thingAt(mouse.x, mouse.y); else if (!settled) hover = null;
  stageEl.style.cursor = dragging ? 'grabbing' : hover ? 'pointer' : phase === 'exploring' ? 'grab' : '';
  // now and then, everything that can be touched glimmers once
  if (!settled) { pulse = null; quietSince = clock; }
  else if (!pulse && clock - quietSince > (pulse === null && glimmered !== scene.id ? 1.4 : 13)) { pulse = { t: 0 }; glimmered = scene.id; }
  if (pulse && byTouch.matches) pulse.order ??= inView();
  if (pulse && (pulse.t += dt / 2.6) >= 1 + (pulse.order ? Math.max(0, pulse.order.length - 1) * RIPPLE : 0)) { pulse = null; quietSince = clock; }
  // on a touch screen they take turns, from left to right
  const shimmer = id => { const t = pulse ? pulse.t - (pulse.order ? pulse.order.indexOf(id) * RIPPLE : 0) : 0; return t > 0 && t < 1 && !(pulse.order && !pulse.order.includes(id)) ? Math.sin(Math.PI * t) ** 2 * (pulse.order ? 0.8 : 0.62) : 0; };
  stepFocus(settled);
  for (const s of scenes) for (const id in s.touch) glow[id] ??= 0;
  const most = hover ? 1 - Math.exp(-dt * 9) : 1 - Math.exp(-dt * 5);
  for (const id in glow) {
    const here = shownScene(), own = phase === 'exploring' && !swap && here.touch?.[id] ? touchOf(here, id).id : null;
    const want = own ? Math.max(hover?.id === own ? 1 : 0, focus?.id === own ? focusGlow() : 0, shimmer(own)) : 0;
    glow[id] += (want - glow[id]) * most;
    if (glow[id] < 0.002) glow[id] = 0;
  }
}
let glimmered = null;

// With no mouse to hover, whatever is nearest the middle of a touch screen glows instead. It
// lights up as it arrives, then settles to a softer glow so the view can still be enjoyed.
const RIPPLE = 0.22;
let focus = null, focusAt = 0, looked = 0, turned = false, tapped = false, tapSaid = false;
const focusGlow = () => mix(1, 0.6, clamp((clock - focusAt - 2.2) / 1.4, 0, 1));
const AROUND = [[0, 0]];
for (const [r, n] of [[0.09, 6], [0.18, 10], [0.27, 14]]) for (let i = 0; i < n; i++) AROUND.push([r * Math.cos(i / n * 2 * Math.PI), r * Math.sin(i / n * 2 * Math.PI)]);

function stepFocus(settled) {
  if (!byTouch.matches || !settled) { focus = null; turned = false; return; }
  if (dragging) turned = true;
  if (!turned || clock - looked < 0.12) return;      // the first look around belongs to the ripple
  looked = clock;
  const size = Math.min(stage.width, stage.height);
  let found = null;
  for (const [x, y] of AROUND) if ((found = thingAt(stage.width / 2 + x * size, stage.height / 2 + y * size))) break;
  if (found?.id === focus?.id) return;
  focus = found; focusAt = clock;
  if (focus && !tapped && !tapSaid && !noteShown() && scene.id === opening.reveals) { tapSaid = true; showHint(tapping); setTimeout(() => { if (hintText.textContent === tapping) hideHint(); }, 6000); }
}

// Everything on screen that can be touched, from left to right.
function inView() {
  const seen = [];
  for (let i = 0; i < 12; i++) for (let j = 0; j < 20; j++) { const id = thingAt((i + 0.5) / 12 * stage.width, (j + 0.5) / 20 * stage.height)?.id; if (id && !seen.includes(id)) seen.push(id); }
  return seen;
}

function touchThing(thing, x, y) {
  tapped = true;
  if (thing.go) { travelTo(sceneById(thing.go)); return; }
  openNote(thing.note, { x, y });
}

// Notes stay until they are closed, or another one opens. They begin beside the thing they
// are about, or in the middle, and move to the corner when the visitor carries on.
let noteAt = 0, notePlace = 'middle', noteThing = null;
const noteShown = () => note.classList.contains('shown');

function openNote(text, at, low = false) {
  const was = noteShown();
  noteText.textContent = words(text);
  notePlace = at ? 'thing' : low ? 'low' : 'middle';
  noteThing = at;
  noteAt = clock;
  hideHint();
  if (!was) note.classList.add('still');       // appears where it belongs, without sliding there
  note.classList.toggle('middle', !at);
  placeNote();
  note.offsetWidth;
  note.classList.remove('still');
  note.classList.add('shown');
  note.inert = false;
}

function placeNote() {
  const gap = 22, side = innerWidth > 560 ? 28 : 16, foot = innerWidth > 1100 ? 28 : 100, w = note.offsetWidth, h = note.offsetHeight;
  let x = (innerWidth - w) / 2, y = (innerHeight - h) / 2;
  if (notePlace === 'low') y = innerHeight - h - 112;
  if (notePlace === 'corner') { x = side; y = innerHeight - h - foot; }
  if (notePlace === 'thing') {
    const at = noteThing;
    x = at.x + gap; y = at.y - h / 2;
    if (x + w > innerWidth - side) x = at.x - gap - w;
    if (x < side) { x = clamp(at.x - w / 2, side, innerWidth - w - side); y = at.y + gap + h > innerHeight - 100 ? at.y - gap - h : at.y + gap; }
    y = clamp(y, side, innerHeight - h - side);
  }
  note.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
}

// Out of the way, but still there to read.
function tuckNote() {
  if (!noteShown() || notePlace === 'corner') return;
  notePlace = 'corner';
  note.classList.remove('middle');
  placeNote();
}

function closeNote() {
  if (!noteShown()) return false;
  note.classList.remove('shown');
  note.inert = true;
  idleFrom = clock;
  return true;
}

// ---------------------------------------------------------------- signs and hints

const signs = scenes.flatMap(s => (s.signs || []).map(sign => {
  const el = document.createElement('button');
  el.type = 'button';
  el.textContent = sign.text;
  el.addEventListener('click', () => travelTo(sceneById(sign.go)));
  signsEl.append(el);
  return { ...sign, scene: s, el, side: 0 };
}));

// Puts each sign on the thing it names, or at the edge of the window nearest to it.
function stepSigns() {
  const live = phase === 'exploring' && !swap, view = live && viewNow(), here = live && shownScene(), clear = !edge || pos < 0.36 || pos > 0.7;
  for (const s of signs) {
    let on = live && clear && s.scene === here && !(edge && s.go === edge.child.id), eye = view?.eye, turn = rad(s.at[0]), tilt = rad(s.at[1]);
    if (on && eye) {         // on the move, so work out where the thing is from here
      const [x, y, z] = plus(along(ray(here, turn, tilt), s.far), along(eye, -1)), l = Math.hypot(x, y, z);
      turn = rad(here.camera.facing) - Math.atan2(-z, x); tilt = Math.asin(y / l);
      const a = turnTo(0, turn - view.turn), ahead = Math.cos(tilt) * Math.cos(a) * Math.cos(view.tilt) + Math.sin(tilt) * Math.sin(view.tilt);
      on = ahead > 0.3 && Math.abs(Math.cos(tilt) * Math.sin(a) / ahead) < view.reach * stage.aspect * 0.94 && Math.abs((Math.sin(tilt) * Math.cos(view.tilt) - Math.cos(tilt) * Math.cos(a) * Math.sin(view.tilt)) / ahead) < view.reach * 0.94;
    }
    if (on !== s.on) { s.on = on; s.el.classList.toggle('shown', on); s.el.inert = !on; s.wide = s.el.offsetWidth; s.tall = s.el.offsetHeight; }
    if (!on) continue;
    const across = turnTo(0, turn - view.turn), t = tilt, c = Math.cos(t), ahead = c * Math.cos(across) * Math.cos(view.tilt) + Math.sin(t) * Math.sin(view.tilt);
    const right = c * Math.sin(across), up = Math.sin(t) * Math.cos(view.tilt) - c * Math.cos(across) * Math.sin(view.tilt);
    let x = ahead > 0.05 ? (right / ahead / view.reach / stage.aspect + 1) / 2 * stage.width : right > 0 ? 1e5 : -1e5;
    let y = ahead > 0.05 ? (1 - up / ahead / view.reach) / 2 * stage.height : stage.height * 0.42;
    const half = s.wide / 2 + 12, side = x < half - 12 ? -1 : x > stage.width - half + 12 ? 1 : y < 20 ? 2 : 0;
    if (side !== s.side) { s.side = side; s.el.dataset.side = ['left', '', 'right', 'up'][side + 1]; }
    x = clamp(x, half, stage.width - half);
    y = clamp(y, 40, stage.height - (side && side < 2 ? 260 : hint.classList.contains('shown') ? 230 : 130));
    s.el.style.transform = `translate(${x - s.wide / 2}px, ${y - s.tall / 2}px)`;
  }
}

const words = text => {
  const t = byTouch.matches ? { in: 'Spread two fingers', out: 'Pinch', click: 'Tap' } : { in: 'Scroll in', out: 'Scroll out', click: 'Click' };
  return text.replace(/\{(\w+)\}/g, (all, k, at) => { const w = k === 'outsmall' ? (byTouch.matches ? 'pinch' : 'out') : t[k]; return at && !/[.] $/.test(text.slice(0, at)) ? w.toLowerCase() : w; });
};
let idleFrom = 0;
function showHint(text) { hintText.textContent = words(text); hint.classList.add('shown'); }
function hideHint() { hint.classList.remove('shown'); idleFrom = clock; }

// When someone pauses, points out a place they haven't been to yet.
function stepHint() {
  const live = phase === 'exploring' && !edge && !swap, has = live && { in: !!nearestChild(scene), out: !!scene.from || scene.id === 'space' };
  zoomEl.classList.toggle('shown', phase === 'exploring');
  const inside = live && !!scene.inside;
  if (inside === leaveButton.inert) { leaveButton.inert = !inside; leaveButton.classList.toggle('shown', inside); }
  if (live) { inButton.disabled = !has.in; outButton.disabled = !has.out; }
  if (!live) { if (hint.classList.contains('shown')) hideHint(); idleFrom = clock; return; }
  if (hint.classList.contains('shown') || clock - idleFrom < HINT_AFTER || (noteShown() && clock - noteAt < 14) || (noteShown() && innerWidth < 900)) return;
  const next = scene.hints?.find(h => !visited.has(h.unless));
  if (next) showHint(next.text); else idleFrom = clock;
}

// ---------------------------------------------------------------- zooming

// Never let a visitor reach a place that has not loaded.
const ready = s => stage.hasMap(s.map) && troupes.has(s.id) && Object.entries(weights).every(([t, w]) => !w || stage.hasPicture(pictureFor(s, t)));

const WHEEL_QUIET = 200;     // a pause this long ends a gesture
const SETTLE_AFTER = 150;
let wheelAt = -1e9, inputAt = -1e9;
let ignoring = false;        // the rest of a gesture that has already reached a place
let pinching = false;
let settleTimer = 0;
let softPush = 0;
let stayUntil = 0, holdUntil = 0;

// The way in that is closest to where the visitor is looking.
function nearestChild(s) {
  if (cameFrom[s.id]) return cameFrom[s.id];
  const v = looks[s.id], away = c => Math.hypot(turnTo(v.turn, rad(wayIn(c, s.id).turn)) - v.turn, v.tilt - rad(wayIn(c, s.id).tilt));
  return childrenOf(s.id).sort((a, b) => away(a) - away(b))[0];
}

// A place with more than one way in is left by the one that was used.
function takeWay(child, parent) {
  const way = wayIn(child, parent.id);
  if (way && way !== child.from) { child.ways[child.from.scene] = child.from; child.from = way; }
}

function enterEdge(direction, child = null) {
  if (edge) return true;
  if (direction > 0) {
    child ??= nearestChild(scene);
    if (!child) return false;
    takeWay(child, scene);
    edge = { parent: scene, child };
    pos = target = 0;
  } else if (scene.from) {
    const parent = sceneById(scene.from.scene), rest = scene.from.rest || (parent.id === 'space' ? parent.start : scene.from);
    edge = { parent, child: scene };
    looks[parent.id] = { turn: rad(rest.turn), tilt: rad(rest.tilt) };
    pos = target = 1;
  } else if (scene.id === 'space') {
    // leaving one planet behind, the next thing out there is the other
    edge = { parent: scene, child: sceneById(BEYOND[arrivedFrom] ?? 'mars'), onward: true };
    pos = target = 0;
  } else return false;
  tuckNote();
  hideHint();
  spin.turn = spin.tilt = 0;
  speed = 0;
  return true;
}

// Goes to a place, through any others on the way.
function travelTo(place) {
  if (phase !== 'exploring' || swap || (!edge && place === scene)) return;
  if (edge) {                // already on the way somewhere: carry on through whichever end leads there
    clearTimeout(settleTimer);
    holdUntil = performance.now() + 1500;
    const inner = edge.child.id, leads = place === edge.child || !!wayIn(place, inner);
    onward = place === edge.child || place === edge.parent ? null : place;
    heading = leads ? 1 : -1;
    target = limit(leads ? 1 : 0);
    settling = true;
    return;
  }
  const inward = !!wayIn(place, scene.id);
  onward = inward || scene.from?.scene === place.id ? null : place;
  clearTimeout(settleTimer);
  holdUntil = performance.now() + 1500;      // a trackpad still coasting must not undo the click
  if (soft()) { crossTo(1, place); return; }
  if (!enterEdge(inward ? 1 : -1, place)) return;
  if (inward && edge.parent.id === 'space') edge.onward = true;
  heading = pos ? -1 : 1;
  target = limit(pos ? 0 : 1);
  settling = true;
}

const limit = t => clamp(t, ready(edge.parent) ? 0 : FADE_TO, ready(edge.child) ? 1 : WAIT_AT);

// amount is a share of the journey between two places, positive to go in
function zoomBy(amount) {
  if (phase !== 'exploring' || ignoring || swap || !amount || (edge && onward)) return;      // a click that leads through other places is always finished
  if (soft() && !edge) {
    softPush = Math.sign(softPush) === Math.sign(amount) ? softPush + amount : amount;
    if (Math.abs(softPush) >= 0.12) crossTo(Math.sign(amount));
    return;
  }
  if (!edge && amount < 0 && performance.now() < stayUntil) return;      // just landed: scrolling out again mustn't bounce straight back
  if (!enterEdge(Math.sign(amount))) return;
  if (edge.onward) amount = Math.abs(amount);      // between planets, zooming either way hurries along
  onward = null;
  heading = Math.sign(amount);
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
  // carries on the way they were going, unless they barely moved
  target = limit(edge.onward ? 1 : heading > 0 ? (Math.max(pos, target) > 0.05 ? 1 : 0) : (Math.min(pos, target) < (edge.parent.id === 'space' ? 0.995 : 0.95) ? 0 : 1));
  settling = true;
}

function stepZoom(dt) {
  if (!edge) return;
  if (settling && target > 0 && target < 1) target = limit(heading > 0 ? 1 : 0);   // was waiting for it to load
  const far = edge.parent.id === 'space', pull = settling ? (far ? 4.4 : 3.2) : 7, top = settling ? (far ? 0.42 : 0.3) : 0.6;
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
  if (edge?.onward && next === edge.child) stayUntil = performance.now() + 1800;
  if (changed) { arrivedFrom = scene.id; visited.add(next.id); }
  if (changed && edge) { delete cameFrom[next.id]; if (next === edge.parent && next.id !== 'space') cameFrom[next.id] = edge.child; }
  if (changed && edge && next === edge.child) looks[edge.parent.id] = { turn: rad(next.from.turn), tilt: rad(next.from.tilt) };
  if (changed && edge && next === edge.parent) looks[edge.child.id] = { turn: rad(edge.child.start.turn), tilt: rad(edge.child.start.tilt) };
  scene = next;
  edge = null;
  pos = target = speed = 0;
  settling = false;
  quietSince = clock;
  say(scene);
  if (!changed) { goOn(); return; }
  if (performance.now() - wheelAt < WHEEL_QUIET || pinching) ignoring = true;
  sharpen();
  settleIn(scene);
  // space is never a stop: one push outwards goes all the way from Earth to Mars, or back
  if (scene.id === 'space' && !onward && enterEdge(-1)) { heading = 1; target = limit(1); settling = true; return; }
  if (!pinching) goOn();
}

function goOn() { const to = onward; if (to) setTimeout(() => { if (onward === to) travelTo(to); }, 60); }

// Just arrived: keep what's nearby, look the right way, and say hello.
function settleIn(s) {
  tend();
  if (noteShown() && clock - noteAt > NOTE_MOST) closeNote();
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
  for (const t of Object.values(s.touch || {})) if (t.note) { const p = document.createElement('p'); p.textContent = words(t.note); list.append(p); }
}

function crossTo(direction, child) {
  softPush = 0;
  const next = direction > 0 ? child ?? nearestChild(scene) : BEYOND[scene.id] ? sceneById(BEYOND[scene.id]) : scene.from && sceneById(scene.from.scene);
  if (!next || !ready(next) || swap) return;
  takeWay(next, scene);
  tuckNote();
  hideHint();
  swap = { from: scene, to: next, t: 0 };
  ignoring = performance.now() - wheelAt < WHEEL_QUIET || pinching;
}

function stepSwap(dt) {
  if (!swap) return;
  swap.t = Math.min(1, swap.t + dt / (SOFT_FADE * 1.4));
  if (swap.t >= 0.5 && scene !== swap.to) { arrivedFrom = scene.id; scene = swap.to; visited.add(scene.id); quietSince = clock; say(scene); }
  if (swap.t === 1) { const { from, to } = swap; swap = null; delete cameFrom[to.id]; if (from.from?.scene === to.id) cameFrom[to.id] = from; sharpen(); settleIn(scene); }
}

function zoomByKey(direction) {
  if (phase !== 'exploring' || swap) return;
  if (soft() && !edge) { crossTo(direction); return; }
  if (!enterEdge(direction)) return;
  onward = null;
  heading = edge.onward ? 1 : direction;
  target = limit(heading > 0 ? 1 : 0);
  settling = true;
}

// ---------------------------------------------------------------- looking around

function lookBy(dx, dy) {
  const s = shownScene(), v = looks[s.id], view = viewNow();
  const per = 2 * view.reach / stage.height;
  v.turn -= dx * per;
  v.tilt = clamp(v.tilt + dy * per, -TILT_MOST, TILT_MOST);
}
const canLook = () => (phase === 'exploring' && !swap && !edge) || phase === 'opening';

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
    if (!dragging) { tuckNote(); idleFrom = Math.max(idleFrom, clock - HINT_AFTER + 5); }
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
    const thing = thingAt(e.clientX, e.clientY);
    if (thing) touchThing(thing, e.clientX, e.clientY);
  }
}
addEventListener('pointerup', release);
addEventListener('pointercancel', release);
document.addEventListener('mouseleave', () => { mouse = null; hover = null; });

function pinchBy(ratio) { zoomBy(Math.log(ratio) / Math.log(PINCH_FULL)); }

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
  if (t < holdUntil) { wheelAt = t; ignoring = true; ignoredSign = sign; return; }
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

times.addEventListener('click', e => { const b = e.target.closest('button'); if (b) chooseTime(b.dataset.time); });
$('note-close').addEventListener('click', closeNote);
inButton.addEventListener('click', () => zoomByKey(1));
outButton.addEventListener('click', () => zoomByKey(-1));
leaveButton.addEventListener('click', () => zoomByKey(-1));
addEventListener('resize', () => { stage?.resize(); if (noteShown()) placeNote(); });

// ---------------------------------------------------------------- loading

async function prepare(s) {
  await stage.loadMap(s.map, s.solid);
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
  if (location.hostname === 'localhost') window.stage3000 = { stage, tend, thing: thingAt, jump(id) { scene = sceneById(id); edge = null; phase = 'exploring'; burnButton.remove(); prompt.classList.remove('shown'); tend(); }, get state() { return { scene: scene.id, phase, pos, target, edge: !!edge, time, hover, weights }; }, set pos(v) { pos = target = v; }, go: travelTo, by: sceneById, openNote, look(turn, tilt) { looks[scene.id] = { turn: rad(turn), tilt: rad(tilt) }; }, set clock(v) { clock = v; }, scenes, troupes, weights };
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
