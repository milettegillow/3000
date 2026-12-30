// Everything that moves. Each scene gets a troupe: a group of models and a function that
// puts them where they should be at a given moment.
//
// Nothing here is a recorded loop. Every figure repeats its own small action at its own
// pace, so the scene as a whole never lines up the same way twice.

import { HIDDEN } from './stage.js';

const TAU = Math.PI * 2;
const { sin, cos, abs, floor, atan2, hypot, max, min, PI } = Math;
const rad = d => d * PI / 180;
const mix = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, v) => { const t = min(1, max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const wrap = (v, n) => ((v % n) + n) % n;

// repeatable randomness, so the same people are always in the same places
function dice(seed) {
  let s = seed;
  return (a = 0, b = 1) => { s = (s * 16807) % 2147483647; return a + (b - a) * (s / 2147483647); };
}

const LIGHTS = {
  scifi: { day: { sun: [-52, 32], sunColour: [1.15, 1.08, 1.0], sky: [0.42, 0.55, 0.72], ground: [0.20, 0.23, 0.27] }, haze: { haze: [0.55, 0.66, 0.76], hazeFrom: 600, hazeTo: 5200, hazeMost: 0.62 } },
  london: {
    day: { sun: [-62, 36], sunColour: [1.25, 1.05, 0.78], sky: [0.42, 0.52, 0.62], ground: [0.22, 0.24, 0.16] },
    sunset: { sun: [120, 14], sunColour: [1.35, 0.62, 0.26], sky: [0.42, 0.26, 0.32], ground: [0.20, 0.11, 0.09] },
    night: { sun: [-70, 42], sunColour: [0.05, 0.07, 0.11], sky: [0.035, 0.05, 0.10], ground: [0.015, 0.018, 0.03] },
    haze: { haze: [0.62, 0.74, 0.86], hazeFrom: 600, hazeTo: 5500, hazeMost: 0.42 },
  },
  canal: {
    day: { sun: [-128, 40], sunColour: [1.25, 1.06, 0.76], sky: [0.40, 0.48, 0.56], ground: [0.26, 0.21, 0.15] },
    sunset: { sun: [-128, 15], sunColour: [1.15, 0.54, 0.24], sky: [0.40, 0.27, 0.30], ground: [0.22, 0.13, 0.09] },
    night: { sun: [-128, 46], sunColour: [0.08, 0.10, 0.15], sky: [0.07, 0.08, 0.12], ground: [0.09, 0.06, 0.04] },
    haze: { hazeFrom: 70, hazeTo: 900, hazeMost: 0.55 }, hazes: { day: [0.60, 0.72, 0.80], sunset: [0.66, 0.36, 0.26], night: [0.03, 0.045, 0.1] },
  },
  home: {
    sunset: { sun: [66, 13], sunColour: [0.62, 0.30, 0.15], sky: [0.62, 0.43, 0.30], ground: [0.36, 0.20, 0.11] },
    day: { sun: [52, 37], sunColour: [0.55, 0.43, 0.27], sky: [0.72, 0.60, 0.44], ground: [0.36, 0.23, 0.12] },
    night: { sun: [52, 60], sunColour: [0.24, 0.15, 0.07], sky: [0.36, 0.24, 0.13], ground: [0.20, 0.12, 0.06] },
  },
  hospital: {
    day: { sun: [-48, 62], sunColour: [0.75, 0.66, 0.50], sky: [0.62, 0.64, 0.60], ground: [0.36, 0.32, 0.25] },
    sunset: { sun: [-48, 48], sunColour: [0.62, 0.34, 0.17], sky: [0.50, 0.36, 0.27], ground: [0.30, 0.20, 0.13] },
    night: { sun: [-48, 58], sunColour: [0.12, 0.13, 0.16], sky: [0.24, 0.21, 0.17], ground: [0.13, 0.15, 0.15] },
  },
  surgeons: {
    day: { sun: [-48, 62], sunColour: [0.9, 0.8, 0.62], sky: [0.62, 0.64, 0.60], ground: [0.20, 0.34, 0.12] },
    sunset: { sun: [-48, 48], sunColour: [0.85, 0.52, 0.28], sky: [0.52, 0.40, 0.30], ground: [0.20, 0.24, 0.08] },
    night: { sun: [-48, 58], sunColour: [0.40, 0.30, 0.18], sky: [0.26, 0.24, 0.21], ground: [0.09, 0.14, 0.07] },
  },
  heart: { day: { sun: [208, 30], sunColour: [0.75, 0.66, 0.52], sky: [0.44, 0.38, 0.28], ground: [0.22, 0.22, 0.15] } },
  orbit: { day: { sun: [-150, 34], sunColour: [1.55, 1.42, 1.22], sky: [0.10, 0.13, 0.19], ground: [0.06, 0.08, 0.12] } },
  space: { day: { sun: [-150, 34], sunColour: [1.55, 1.42, 1.22], sky: [0.10, 0.13, 0.19], ground: [0.06, 0.08, 0.12] } },
  station: {
    day: { sun: [68, 52], sunColour: [0.62, 0.58, 0.50], sky: [0.80, 0.82, 0.84], ground: [0.44, 0.44, 0.32] },
    sunset: { sun: [68, 40], sunColour: [0.62, 0.34, 0.18], sky: [0.76, 0.50, 0.34], ground: [0.42, 0.31, 0.18] },
    night: { sun: [68, 52], sunColour: [0.50, 0.40, 0.27], sky: [0.74, 0.58, 0.40], ground: [0.42, 0.36, 0.22] },
  },
  mars: {
    day: { sun: [-150, 46], sunColour: [1.15, 0.86, 0.58], sky: [0.56, 0.38, 0.23], ground: [0.34, 0.15, 0.07] },
    sunset: { sun: [58, 9], sunColour: [0.36, 0.50, 0.72], sky: [0.26, 0.23, 0.27], ground: [0.20, 0.11, 0.07] },
    night: { sun: [100, 20], sunColour: [0.20, 0.13, 0.07], sky: [0.07, 0.06, 0.08], ground: [0.09, 0.045, 0.025] },
    haze: { hazeFrom: 200, hazeTo: 5000, hazeMost: 0.6 }, hazes: { day: [0.62, 0.40, 0.24], sunset: [0.24, 0.23, 0.28], night: [0.03, 0.025, 0.035] },
  },
  dome: {
    day: { sun: [-150, 46], sunColour: [1.05, 0.82, 0.56], sky: [0.60, 0.46, 0.31], ground: [0.34, 0.24, 0.13] },
    sunset: { sun: [58, 20], sunColour: [0.34, 0.30, 0.30], sky: [0.44, 0.33, 0.25], ground: [0.24, 0.16, 0.09] },
    night: { sun: [90, 50], sunColour: [0.26, 0.17, 0.09], sky: [0.22, 0.15, 0.10], ground: [0.14, 0.09, 0.05] },
    haze: { hazeFrom: 90, hazeTo: 1300, hazeMost: 0.3 }, hazes: { day: [0.66, 0.46, 0.30], sunset: [0.28, 0.25, 0.27], night: [0.04, 0.03, 0.04] },
  },
};
LIGHTS.london.hazes = { day: [0.62, 0.74, 0.86], sunset: [0.55, 0.26, 0.2], night: [0.03, 0.045, 0.1] };

export async function makeTroupe(stage, scene) {
  const { THREE } = stage;
  const box = await stage.models, more = scene.more ? await stage.loadModels(scene.more) : null;
  const land = scene.ground ? await (await fetch(`maps/${scene.ground}.json`)).json() : null;   // heights of the ground
  const lights = LIGHTS[scene.id];
  const light = stage.makeLight({ facing: scene.camera.facing, ...lights.day, ...lights.haze });
  const root = new THREE.Scene();
  const [cx, cy, cz] = scene.camera.at;
  const hot = {};                               // glow, by touch name
  const hits = [];                              // round targets for the pointer
  const steps = [];
  let mood = { day: 1 };                         // how much of each time of day there is
  const heat = id => (hot[id] ??= { id, value: { value: 0 } });

  // a copy of a model; its jointed parts are reachable as model.parts.armL and so on
  const get = (name, touch) => {
    const from = box.getObjectByName(name) || more.getObjectByName(name);
    const o = from.clone(true);
    o.parts = {};
    o.traverse(c => { if (c.name.startsWith(name + '_')) o.parts[c.name.slice(name.length + 1)] = c; });
    o.rotation.order = 'YXZ';
    stage.dress(o, light, touch && heat(touch));
    root.add(o);
    return o;
  };
  const put = (o, x, y, z, heading = 0) => { o.position.set(x - cx, z - cz, -(y - cy)); o.rotation.y = heading; };
  const target = (id, o, r, lift = 0, when = null) => hits.push({ id, o, r, lift, when });
  const spot = (turn, tilt, far) => { const a = PI / 2 - rad(turn), e = rad(tilt); return new THREE.Vector3(cos(a) * cos(e), sin(e), -sin(a) * cos(e)).multiplyScalar(far); };
  // turns a globe so that one place on it faces a direction, with north up
  const face = (o, lon, lat, to) => {
    const c = new THREE.Vector3(cos(lat) * cos(lon), sin(lat), -cos(lat) * sin(lon)), up = new THREE.Vector3(0, 1, 0), w = to.clone().normalize();
    const basis = f => { const x = new THREE.Vector3().crossVectors(up, f).normalize(); return new THREE.Matrix4().makeBasis(x, new THREE.Vector3().crossVectors(f, x), f); };
    o.quaternion.setFromRotationMatrix(basis(w).multiply(basis(c).transpose()));
  };
  const globe = (file, id, size, air, strength) => {
    const picture = file && new THREE.TextureLoader().load(`pictures/${file}.jpg`);
    if (picture) { picture.colorSpace = THREE.NoColorSpace; picture.anisotropy = 8; picture.wrapS = THREE.RepeatWrapping; }
    const o = effect(new THREE.SphereGeometry(1, 128, 80), `uniform sampler2D uSkin; uniform float uHot; void main() {
      vec3 n = normalize(vLocal); vec2 q = vec2(atan(-n.z, n.x) / 6.28318531 + 0.5, asin(n.y) / 3.14159265 + 0.5), a = dFdx(q), b = dFdy(q); a.x = fract(a.x + 0.5) - 0.5; b.x = fract(b.x + 0.5) - 0.5;
      vec3 v = normalize(cameraPosition - vPlace), w = normalize(vNormal); float rim = 1.0 - max(0.0, dot(v, w)), sun = dot(w, normalize(vec3(-0.718, 0.559, 0.4145)));
      vec3 c = ${file ? 'textureGrad(uSkin, q, a, b).rgb' : 'vec3(0.62, 0.60, 0.57) * (0.72 + 0.4 * noise(q * vec2(22.0, 11.0)))'} * (0.07 + 1.02 * smoothstep(-0.12, 0.85, sun));
      c += vec3(${air}) * pow(rim, 3.0) * ${strength} * smoothstep(-0.25, 0.5, sun);
      c = mix(c, vec3(1.0, 0.80, 0.36), uHot * (0.10 + 0.55 * pow(rim, 2.0)));
      outColour = vec4(c, 1.0 - smoothstep(0.985, 1.0, rim)); }`, { uSkin: { value: picture }, ...(id ? { uHot: heat(id).value } : { uHot: { value: 0 } }) }, { side: THREE.FrontSide, depthWrite: true });
    o.scale.setScalar(size); if (id) target(id, o, size * 1.15);
    return o;
  };
  const shadow = (o, w, l, dark = 0.5) => { const s = stage.makeShadow(light, dark); s.scale.set(l, 1, w); s.position.y = 0.015; o.add(s); return s; };

  // ---- people

  // breathing, swaying, looking about; walk is 0 to 1
  function live(p, t, walk, seed) {
    const a = p.parts, step = t * 5.2 + seed * 9;
    const idle = 1 - walk;
    a.body.rotation.x = 0.018 * sin(t * 0.7 + seed) * idle + 0.03 * sin(step) * walk;
    a.body.rotation.z = 0.012 * sin(t * 0.43 + seed * 3) * idle;
    a.body.position.y = 0.018 * abs(sin(step)) * walk;
    a.head.rotation.y = 0.32 * sin(t * 0.31 + seed * 5) * sin(t * 0.13 + seed) ;
    a.head.rotation.z = 0.05 * sin(t * 0.37 + seed * 2);
    a.head.position.y = 1.49 + 0.018 * abs(sin(step)) * walk;
    a.armL.rotation.z = 0.05 + 0.30 * sin(step) * walk + 0.05 * sin(t * 0.8 + seed) * idle;
    a.armR.rotation.z = 0.05 - 0.30 * sin(step) * walk + 0.05 * sin(t * 0.67 + seed * 2) * idle;
  }
  const person = (i, height = 1) => { const p = get(`person${i % 8}`); p.scale.setScalar(height); shadow(p, 0.62, 0.62); return p; };

  // someone who walks between two points, pauses, and comes back
  function stroller(i, a, b, pace, seed, height = 1, z = () => 0) {
    const p = person(i, height), long = hypot(b[0] - a[0], b[1] - a[1]), rest = 3 + 5 * (seed % 1), go = long / pace, all = 2 * (go + rest);
    const there = atan2(b[1] - a[1], b[0] - a[0]);
    steps.push(t => {
      const u = wrap(t + seed * 37, all), back = u > go + rest, v = back ? u - go - rest : u, k = min(1, v / go);
      const s = smooth(0, 1, k) * 0.12 + k * 0.88, f = back ? 1 - s : s;
      // turns round while resting, never while walking
      const turn = smooth(go + rest * 0.35, go + rest * 0.75, v), h = there + (back ? PI : 0) + turn * PI;
      const x = mix(a[0], b[0], f), y = mix(a[1], b[1], f);
      put(p, x, y, z(x, y), h);
      live(p, t, v < go ? smooth(0, 0.8, v) * (1 - smooth(go - 0.8, go, v)) : 0, seed);
    });
    return p;
  }

  // ---- fireflies

  function flutter(f, t, seed) {
    const w = 0.75 * sin(t * 46 + seed * 20);
    f.parts.wingL.rotation.x = -w;
    f.parts.wingR.rotation.x = w;
  }
  function wanderers(n, x, y, z, size, seed, touch) {
    const d = dice(seed);
    for (let i = 0; i < n; i++) {
      const f = get('firefly', touch), s = d(0, 100), c = [d(...x), d(...y), d(...z)], r = [d(0.3, 1.1), d(0.3, 1.1), d(0.1, 0.4)], v = [d(0.16, 0.34), d(0.16, 0.34), d(0.3, 0.6)];
      f.scale.setScalar(size * d(0.8, 1.2));
      const at = (t, k) => c[k] + r[k] * sin(t * v[k] + s * (k + 1)) + 0.25 * r[k] * sin(t * v[k] * 2.7 + s);
      steps.push(t => {
        const px = at(t, 0), py = at(t, 1);
        put(f, px, py, at(t, 2), atan2(at(t + 0.05, 1) - py, at(t + 0.05, 0) - px));
        flutter(f, t, s);
      });
      if (touch) target(touch, f, 0.09);
    }
  }
  // fireflies holding something by its rim, facing inwards
  function carriers(thing, n, r, lift, size, touch) {
    const g = new THREE.Group(), load = get(thing, touch), crew = [];
    root.add(g); g.add(load);
    for (let i = 0; i < n; i++) {
      const a = TAU * i / n + 0.4, f = get('firefly', touch);
      f.scale.setScalar(size);
      f.position.set(cos(a) * (r + 0.019 * size), lift + 0.0165 * size, -sin(a) * (r + 0.019 * size));
      f.rotation.y = a + PI;
      g.add(f); crew.push(f);
    }
    if (touch) target(touch, g, r + 0.08, 0.03);
    return { g, bob(t, seed) { crew.forEach((f, i) => { flutter(f, t, seed + i * 0.37); f.position.y = lift + 0.0165 * size + 0.0015 * sin(t * 2.3 + i * 2 + seed); }); } };
  }
  // carries a thing from one place to another, sets it down, waits, and takes it back
  function delivery(c, from, to, high, lengths, seed) {
    const [go, wait, back, rest] = lengths, all = go + wait + back + rest;
    steps.push(t => {
      const u = wrap(t + seed, all);
      let k = u < go ? u / go : u < go + wait ? 1 : u < go + wait + back ? 1 - (u - go - wait) / back : 0;
      k = k * k * (3 - 2 * k);
      const up = sin(PI * k), hover = smooth(0, 0.08, k) * (1 - smooth(0.93, 1, k));
      const x = mix(from[0], to[0], k) + 0.10 * up * sin(t * 0.6 + seed), y = mix(from[1], to[1], k) + 0.16 * up * sin(PI * 2 * k + seed);
      put(c.g, x, y, mix(from[2], to[2], k) + high * up + 0.012 * sin(t * 1.9 + seed) * hover, 0.5 * sin(t * 0.21 + seed) * hover);
      c.g.rotation.z = 0.06 * sin(t * 1.1 + seed) * hover;
      c.g.rotation.x = 0.05 * sin(t * 1.4 + seed * 2) * hover;
      c.bob(t, seed);
    });
  }

  // ---- effects drawn with shaders

  const effect = (geometry, fragment, extra = {}, more = {}, vertex = '') => {
    const m = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: { ...light, uTime: { value: 0 }, ...extra }, ...more,
      vertexShader: `out vec3 vPlace, vNormal, vLocal; uniform float uTime;
        ${vertex || 'vec3 bend(vec3 p) { return p; }'}
        void main() { vec3 q = bend(position); vec4 p = modelMatrix * vec4(q, 1.0); vPlace = p.xyz; vLocal = position; vNormal = mat3(modelMatrix) * normal; gl_Position = projectionMatrix * viewMatrix * p; }`,
      fragmentShader: `precision highp float; in vec3 vPlace, vNormal, vLocal; out vec4 outColour; uniform float uTime; ${HIDDEN}
        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
        ${fragment}`,
    }));
    m.renderOrder = 2;
    steps.push(t => { m.material.uniforms.uTime.value = t % 3600; });
    root.add(m);
    return m;
  };

  function flames(x, y, z) {
    const parts = [], d = dice(77);
    for (let i = 0; i < 26; i++) {
      const a = i * 2.4, r = 0.062 * Math.sqrt(i), h = (0.95 - 1.5 * r) * d(0.7, 1.2), w = d(0.045, 0.085);
      const g = new THREE.CylinderGeometry(0.001, 1, 1, 10, 14, true), p = g.attributes.position, seed = new Float32Array(p.count).fill(d(0, 40));
      for (let k = 0; k < p.count; k++) {
        const v = p.getY(k) + 0.5, belly = w * sin(PI * min(1, v * 0.93 + 0.07) ** 0.62) * (1 - 0.35 * v), len = hypot(p.getX(k), p.getZ(k)) || 1;
        p.setXYZ(k, r * cos(a) * (1 - 0.55 * v) + p.getX(k) / len * belly, v * h, r * sin(a) * (1 - 0.55 * v) + p.getZ(k) / len * belly);
      }
      g.setAttribute('seed', new THREE.BufferAttribute(seed, 1));
      parts.push(g);
    }
    const all = new THREE.BufferGeometry(), join = (n, s) => { const f = new Float32Array(parts.reduce((c, g) => c + g.attributes[n].array.length, 0)); let o = 0; parts.forEach(g => { f.set(g.attributes[n].array, o); o += g.attributes[n].array.length; }); all.setAttribute(n, new THREE.BufferAttribute(f, s)); };
    join('position', 3); join('seed', 1);
    const index = []; let base = 0;
    parts.forEach(g => { for (const i of g.index.array) index.push(i + base); base += g.attributes.position.count; });
    all.setIndex(index); all.computeVertexNormals();
    const m = effect(all, `uniform float uHot; void main() {
        if (behind(vPlace, 0.03)) discard;
        float face = abs(dot(normalize(vNormal), normalize(-vPlace))), h = clamp(vLocal.y / 0.95, 0.0, 1.0);
        vec3 c = mix(vec3(0.10, 0.45, 0.62), vec3(0.10, 0.92, 0.38), smoothstep(0.0, 0.22, h));
        c = mix(c, vec3(0.62, 1.0, 0.55), smoothstep(0.35, 1.0, face) * (1.0 - h) * 0.75);
        c = mix(c, vec3(1.0, 0.85, 0.4), uHot * 0.4);
        float a = smoothstep(0.05, 0.75, face) * (1.0 - smoothstep(0.55, 1.0, h)) * 0.42;
        outColour = vec4(c * a, a * 0.55); }`,
      { uHot: heat('4').value },
      { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor },
      `in float seed; vec3 bend(vec3 p) { float h = p.y; float k = 0.78 + 0.22 * sin(uTime * (3.1 + fract(seed) * 1.8) + seed * 4.0) + 0.08 * sin(uTime * 7.3 + seed);
        p.y *= k; p.x += h * h * (0.13 * sin(uTime * 2.6 + seed + h * 6.0) + 0.05 * sin(uTime * 6.1 + seed * 2.0 + h * 11.0)); p.z += h * h * 0.11 * cos(uTime * 2.2 + seed * 1.7 + h * 5.0); return p; }`);
    put(m, x, y, z);
    target('4', m, 0.6, 0.4);
  }

  function rain(x, y, r, bottom, top) {
    for (const [k, s] of [[1, 0], [0.93, 40]]) {
      const g = new THREE.CylinderGeometry(r * k, r * k, top - bottom, 72, 1, true);
      const m = effect(g, `uniform float uHot; uniform vec3 uTint; void main() {
          if (behind(vPlace, 0.03)) discard;
          float a = atan(vLocal.z, vLocal.x) * ${(r * 26).toFixed(1)} + ${s.toFixed(1)}, h = vLocal.y;
          float col = floor(a), speed = 3.2 + 1.6 * hash(vec2(col, 3.0));
          float strand = smoothstep(0.5, 0.12, abs(fract(a) - 0.5 + 0.22 * (hash(vec2(col, 9.0)) - 0.5)));
          float run = noise(vec2(col * 7.3, h * 1.1 + uTime * speed)) * 0.75 + noise(vec2(col * 3.1 + 20.0, h * 5.0 + uTime * speed * 1.25)) * 0.45;
          float o = strand * smoothstep(0.32, 0.92, run) * step(0.24, hash(vec2(col, 1.0)));
          vec3 c = mix(vec3(0.80, 0.90, 0.93), vec3(1.0), run);
          c = mix(c * uTint, vec3(1.0, 0.83, 0.42), uHot * 0.65);
          outColour = vec4(c, o * 0.42); }`, { uHot: heat('1').value, uTint: { value: new THREE.Vector3(1, 1, 1) } });
      steps.push(() => { const s = mood.sunset || 0, n = mood.night || 0; m.material.uniforms.uTint.value.set(1 - 0.06 * s - 0.55 * n, 1 - 0.30 * s - 0.42 * n, 1 - 0.46 * s - 0.36 * n); });
      put(m, x, y, (top + bottom) / 2);
    }
    const pool = effect(new THREE.CircleGeometry(r * 1.75, 64).rotateX(-PI / 2), `void main() {
        if (behind(vPlace, 0.05)) discard;
        float d = length(vLocal.xz) / ${r.toFixed(2)}, a = atan(vLocal.z, vLocal.x);
        float splash = exp(-pow((d - 1.0) / 0.075, 2.0)) * (0.55 + 0.45 * noise(vec2(a * 22.0, uTime * 9.0)));
        float ring = smoothstep(0.72, 1.0, sin((d - 1.0) * 34.0 - uTime * 5.0)) * exp(-3.4 * max(0.0, d - 1.0)) * step(1.0, d);
        ring += smoothstep(0.7, 1.0, sin((1.0 - d) * 30.0 - uTime * 5.0)) * exp(-3.0 * (1.0 - d)) * step(d, 1.0) * 0.7;
        outColour = vec4(vec3(0.95, 1.0, 1.0), clamp(splash * 0.8 + ring * 0.28, 0.0, 0.9)); }`);
    put(pool, x, y, bottom + 0.012);
  }

  // ---- the scenes

  const troupes = {
    scifi() {
      const d = dice(5), lanes = [
        [[-60, 420], [1900, -150], 196], [[230, -200], [1700, 520], 128], [[-200, -60], [1500, 1500], 236], [[300, -300], [2600, 250], 255], [[-420, 1000], [1000, -520], 150],
        [[-1400, -700], [200, -1300], 165], [[-1300, 600], [-500, -1400], 205], [[-1700, -200], [-300, -900], 130], [[-250, -330], [500, 900], 168], [[700, -520], [-250, 260], 182],
      ];
      lanes.forEach(([a, b, z], j) => {
        const long = hypot(b[0] - a[0], b[1] - a[1]), h = atan2(b[1] - a[1], b[0] - a[0]), n = Math.round(long / 105), pace = d(34, 58);
        for (let i = 0; i < n; i++) {
          const o = get(i % 3 ? 'aircar' : 'aircar2'), s = d(0, long), size = d(1.8, 2.7), side = d(-6, 6), back = i % 2 && j < 5, seed = d(0, 9);
          o.scale.setScalar(size);
          steps.push(t => {
            let k = wrap(s + t * pace * (back ? -1 : 1), long) / long;
            put(o, mix(a[0], b[0], k) - side * sin(h), mix(a[1], b[1], k) + (back ? 14 : 0) + side * cos(h), z + (back ? 9 : 0) + 1.6 * sin(t * 0.7 + seed), h + (back ? PI : 0));
            o.rotation.x = 0.05 * sin(t * 0.6 + seed);
          });
        }
      });
      // a few that sweep past close by
      [[78, 0, 0.17, 4], [120, 2.4, -0.12, 26], [165, 4.4, 0.10, -16]].forEach(([r, s, v, up], i) => {
        const o = get(i % 2 ? 'aircar2' : 'aircar');
        o.scale.setScalar(1.9);
        steps.push(t => { const a = s + t * v; put(o, cx + r * cos(a), cy + r * sin(a) * 0.8, cz - 14 + up + 5 * sin(t * 0.3 + s), a + (v > 0 ? PI / 2 : -PI / 2)); o.rotation.x = v > 0 ? -0.22 : 0.22; });
      });
    },

    london() {
      const d = dice(11);
      let river = [[60, -2200], [90, -1200], [130, -634], [214, 22], [319, 611], [560, 878], [960, 1010], [1407, 1012], [1809, 980], [2557, 800], [3410, 534], [4480, 330]].map(p => p.map(v => v * 0.45));
      for (let k = 0; k < 3; k++) { const q = [river[0]]; for (let i = 1; i < river.length; i++) { const [a, b] = [river[i - 1], river[i]]; q.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]); } q.push(river.at(-1)); river = q; }
      const far = [0]; for (let i = 1; i < river.length; i++) far.push(far[i - 1] + hypot(river[i][0] - river[i - 1][0], river[i][1] - river[i - 1][1]));
      const along = s => { let i = 1; while (i < far.length - 1 && far[i] < s) i++; const k = (s - far[i - 1]) / (far[i] - far[i - 1]), a = river[i - 1], b = river[i]; return [mix(a[0], b[0], k), mix(a[1], b[1], k), atan2(b[1] - a[1], b[0] - a[0])]; };
      for (let i = 0; i < 34; i++) {
        const o = get('boat', 'boats'), s = d(0, far.at(-1)), pace = d(4, 8), side = d(8, 40) * (i % 2 ? 1 : -1), seed = d(0, 9);
        o.scale.setScalar(d(2.4, 3.8)); target('boats', o, 9);
        steps.push(t => { const [x, y, h] = along(wrap(s + t * pace * (i % 2 ? 1 : -1), far.at(-1))); put(o, x - side * sin(h), y + side * cos(h), -1.5, h + (i % 2 ? 0 : PI)); o.rotation.x = 0.025 * sin(t * 0.9 + seed); });
      }
      const flock = (n, c, r, v, z, size, seed) => {
        for (let i = 0; i < n; i++) {
          const o = get('bird'), a0 = -i * 0.05 - d(0, 0.05), out = d(-9, 9), up = d(-5, 5), s = d(0, 9);
          o.scale.setScalar(size * d(0.85, 1.15));
          steps.push(t => {
            const a = a0 * Math.sign(v) + t * v + seed, w = 0.55 * sin(t * 6.5 + s) * (0.35 + 0.65 * smooth(-0.3, 0.5, sin(t * 0.4 + s)));
            put(o, c[0] + (r + out) * cos(a), c[1] + (r + out) * sin(a) * 0.7, z + up + 6 * sin(t * 0.25 + seed), a + (v > 0 ? PI / 2 : -PI / 2));
            o.rotation.x = v > 0 ? -0.2 : 0.2;
            o.parts.wingL.rotation.x = -w; o.parts.wingR.rotation.x = w;
          });
        }
      };
      flock(9, [-130, -170], 95, 0.09, 192, 3.2, 0); flock(7, [260, 260], 190, -0.05, 170, 4.5, 2); flock(8, [-560, -330], 120, 0.07, 185, 3.4, 4);
    },

    canal() {
      const d = dice(21);
      for (let i = 0; i < 9; i++) {
        const o = get('boat'), s = d(0, 330), pace = d(0.7, 1.15), way = i % 2 ? 1 : -1, seed = d(0, 9), size = d(0.95, 1.2);
        o.scale.setScalar(size); shadow(o, 2.6, 3.4, 0.5);
        steps.push(t => { const y = wrap(s + i * 36 + t * pace * way, 330) - 150; put(o, 2.7 * way + 0.25 * sin(t * 0.2 + seed), y, 0.02 + 0.03 * sin(t * 0.9 + seed), way > 0 ? PI / 2 : -PI / 2); o.rotation.x = 0.03 * sin(t * 0.8 + seed); o.rotation.z = 0.015 * sin(t * 0.6 + seed * 2); });
        const p = get(`person${(i * 3 + 1) % 8}`);
        p.scale.setScalar(0.98);
        steps.push(t => { const y = wrap(s + i * 36 + t * pace * way, 330) - 150; put(p, 2.7 * way + 0.25 * sin(t * 0.2 + seed), y - way * 2.25 * size, 0.34 + 0.03 * sin(t * 0.9 + seed), way > 0 ? PI / 2 : -PI / 2); live(p, t, 0, seed); p.parts.armL.rotation.z = 0.5 + 0.35 * sin(t * 1.5 + seed); p.parts.armR.rotation.z = 0.5 + 0.35 * sin(t * 1.5 + seed + 0.6); });
      }
      const lane = [[-9.3, -4, 46, 0.72, 0.31], [-10.1, 34, 2, 0.60, 1.7], [-9.6, 26, 92, 0.78, 2.4], [-10.4, -14, -70, 0.66, 3.9], [-9.4, -58, -20, 0.74, 5.2], [-10.0, 70, 38, 0.63, 6.6], [7.95, 40, 74, 0.6, 7.3], [7.9, -40, -66, 0.62, 8.8]];
      lane.forEach(([x, a, b, pace, s], i) => stroller(i, [x, a], [x + 0.3 * sin(i), b], pace, s, d(0.94, 1.05), () => 0.9));
      stroller(5, [-9.2, 58], [9.2, 58.4], 0.6, 4.4, 1, x => 1.05 + 3 * sin((x + 9.5) / 19 * PI));
      stroller(2, [9.2, 57.4], [-9.2, 57.2], 0.55, 9.1, 1, x => 1.05 + 3 * sin((x + 9.5) / 19 * PI));
      // friends who have stopped to talk
      [[-9.0, 17.2, -80, 0], [-9.5, 16.2, 62, 3], [-8.6, 16.1, 120, 6], [7.9, 24.0, 160, 1], [7.85, 25.1, -150, 4]].forEach(([x, y, h, i], k) => {
        const p = person(i, 0.96 + 0.05 * (k % 3));
        steps.push(t => { put(p, x, y, 0.9, rad(h)); live(p, t, 0, k * 1.9); const talk = smooth(0.2, 0.7, sin(t * 0.33 + k * 2.1)); p.parts.armR.rotation.z = 0.05 + talk * (0.55 + 0.22 * sin(t * 2.6 + k)); p.parts.armR.rotation.y = -talk * 0.3 * sin(t * 1.7 + k); });
      });
      // one robot tends the flowers, another brings a basket along
      const g = get('robot'); shadow(g, 0.4, 0.4);
      steps.push(t => { const u = wrap(t, 26), spot = floor(wrap(t, 78) / 26), next = (spot + 1) % 3, k = smooth(20, 25, u), ys = [8.2, 10.4, 12.7], y = mix(ys[spot], ys[next], k), moving = k > 0 && k < 1; put(g, -11.4, y, 0.9, moving ? (ys[next] > ys[spot] ? PI / 2 : -PI / 2) : PI); const bend = (1 - k) * (0.28 + 0.12 * sin(t * 0.9)); g.parts.body.rotation.z = -bend * 0.6; g.parts.head.rotation.z = -bend; g.parts.armL.rotation.z = -0.3 - 0.35 * sin(t * 1.3); g.parts.armR.rotation.z = -0.3 - 0.35 * sin(t * 1.3 + 1.7); g.parts.basket.visible = false; const w = moving ? 0.4 * sin(t * 5) : 0; g.parts.legL.rotation.z = w; g.parts.legR.rotation.z = -w; });
      const b = get('robot'); shadow(b, 0.4, 0.4);
      steps.push(t => { const u = wrap(t * 0.6, 100), back = u > 50, y = back ? 100 - u - 6 : u - 6, w = 0.42 * sin(t * 4.2); put(b, -8.95, y, 0.9, back ? -PI / 2 : PI / 2); b.parts.legL.rotation.z = w; b.parts.legR.rotation.z = -w; b.parts.head.rotation.y = 0.3 * sin(t * 0.4); });
      for (let i = 0; i < 4; i++) {
        const c = get('carriage', 'carriage'), way = i % 2 ? 1 : -1, s = i * 71, pace = 2.6 + 0.35 * i; shadow(c, 1.15, 2.7, 0.6);
        steps.push(t => { const y = wrap(s + t * 2.7 * 1, 284) - 128; put(c, 10.0, y, 1.12 + 0.03 * sin(t * 1.3 + i), PI / 2); c.rotation.z = 0.004 * sin(t * 1.1 + i); });
        target('carriage', c, 2.1, 1);
      }
    },

    home() {
      const table = 0.768;
      delivery(carriers('plate', 8, 0.137, 0.024, 2, 'fireflies'), [4.15, 2.15, 0.96], [1.27, -0.02, table], 0.42, [11, 9, 11, 6], 5);
      delivery(carriers('plate', 8, 0.137, 0.024, 2, 'fireflies'), [4.25, 2.5, 0.96], [1.55, 0.62, table], 0.5, [12, 8, 12, 7], 22);
      delivery(carriers('goblet', 4, 0.04, 0.15, 1.9, 'fireflies'), [4.3, 2.75, 0.96], [0.98, -0.28, table], 0.3, [10, 12, 9, 8], 13);
      wanderers(30, [-3.9, 3.8], [-3.0, 4.2], [1.2, 3.3], 1.5, 31, 'fireflies');
      flames(0.415, -4.742, 0.25);
      const mum = person(0, 0.98), child = person(5, 0.64), dad = person(1, 1.02);
      steps.push(t => {
        put(mum, -0.55, 3.55, 0, rad(84)); live(mum, t, 0, 1.2);
        const look = smooth(-0.1, 0.5, sin(t * 0.23)); mum.parts.head.rotation.y = -0.75 * look; mum.parts.head.rotation.z = -0.18 * look;
        mum.parts.armR.rotation.x = -0.35 - 0.05 * sin(t * 0.8);
        const point = smooth(0.15, 0.6, sin(t * 0.37 + 1)); put(child, 0.03, 3.66, 0, rad(98) + 0.12 * sin(t * 0.5)); live(child, t, 0, 4.7);
        child.parts.armR.rotation.z = point * (1.25 + 0.08 * sin(t * 3.1)); child.parts.head.rotation.y = 0.55 * smooth(0.2, 0.8, sin(t * 0.19 + 2)); child.position.y += 0.02 * abs(sin(t * 3.4)) * point;
        put(dad, 3.35, 1.75, 0, rad(-20)); live(dad, t, 0, 7.4);
        dad.parts.armR.rotation.z = 0.42 + 0.10 * sin(t * 1.9); dad.parts.armR.rotation.y = 0.22 * cos(t * 1.9); dad.parts.armL.rotation.z = 0.35 + 0.04 * sin(t * 0.7); dad.parts.head.rotation.z = -0.22 + 0.05 * sin(t * 0.4);
      });
      // the teapot serves itself
      target('pot', get('teapot', 'pot'), 0.2, 0.1);
      const pot = root.children.at(-1), tea = effect(new THREE.CylinderGeometry(0.0045, 0.0032, 1, 8, 1, true).translate(0, -0.5, 0), 'void main() { if (behind(vPlace, 0.02)) discard; outColour = vec4(0.62, 0.30, 0.09, 0.9); }');
      steps.push(t => {
        const u = wrap(t, 23), come = smooth(0, 3, u) * (1 - smooth(13, 16, u)), pour = smooth(4, 5.6, u) * (1 - smooth(10.5, 12, u));
        put(pot, 0.654 - 0.215 - 0.16 * (1 - come), 0.847, table + 0.005 + 0.25 * come + 0.006 * sin(t * 1.7) * come, 0); pot.rotation.z = -0.60 * pour;
        const a = -0.60 * pour, sx = 0.19 * cos(a) - 0.152 * sin(a), sy = 0.19 * sin(a) + 0.152 * cos(a);
        tea.visible = pour > 0.86; tea.position.set(pot.position.x + sx + 0.004, pot.position.y + sy, pot.position.z); tea.scale.set(1, max(0.01, pot.position.y + sy - (table + 0.045 - cz)), 1);
      });
      const broom = get('broom', 'broom'); target('broom', broom, 0.42, 0.7);
      steps.push(t => { const s = t * 0.11, x = 2.55 + 0.75 * sin(s), y = -1.7 + 0.45 * sin(s * 1.7 + 1), w = sin(t * 1.9); put(broom, x + 0.10 * w, y, 0.012 + 0.012 * max(0, -cos(t * 1.9)), 0.5 * sin(s)); broom.rotation.z = -0.30 * w * 0.6; broom.rotation.x = 0.22; });
      const book = get('book', 'book'); target('book', book, 0.34);
      steps.push(t => { put(book, 3.25, -2.93, 1.62 + 0.035 * sin(t * 0.8), rad(48) + 0.1 * sin(t * 0.3)); book.rotation.x = 0.5; const u = wrap(t, 7.5); book.parts.page.rotation.z = PI * smooth(5, 6.6, u) * 0.94 + 0.05; });
    },

    hospital() {
      // the water drops from a gold ring, hung from the edge of the roof
      const high = 5.6, ROOF = 5.4, TOP = 7.1, gilt = new THREE.MeshStandardMaterial({ name: 'gilt', color: new THREE.Color(0.86, 0.56, 0.18), metalness: 0.85, roughness: 0.28 });
      const hoop = new THREE.Mesh(new THREE.TorusGeometry(1.52, 0.085, 18, 96).rotateX(PI / 2), gilt), lip = new THREE.Mesh(new THREE.TorusGeometry(1.52, 0.03, 10, 96).rotateX(PI / 2), gilt);
      for (const [m, up] of [[hoop, 0], [lip, 0.12]]) { stage.dress(m, light); root.add(m); put(m, 0.3, 1.5, high + up); }
      for (let i = 0; i < 6; i++) {
        const a = TAU * i / 6 + 0.52, from = new THREE.Vector3(0.3 + 1.52 * cos(a) - cx, high - cz, -(1.5 + 1.52 * sin(a) - cy)), to = new THREE.Vector3(ROOF * cos(a) - cx, TOP - cz, -(ROOF * sin(a) - cy)), way = to.clone().sub(from);
        const wire = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, way.length(), 8), gilt);
        stage.dress(wire, light); wire.position.copy(from).add(to).multiplyScalar(0.5); wire.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), way.normalize()); root.add(wire);
      }
      rain(0.3, 1.5, 1.52, -0.05, high);
      const healer = person(3, 1);
      steps.push(t => { put(healer, -4.32, -2.05, 0, rad(-38)); live(healer, t, 0, 2.2); const lean = smooth(-0.2, 0.6, sin(t * 0.26)); healer.parts.body.rotation.z = -0.07 * lean; healer.parts.head.rotation.z = -0.28 * lean; healer.parts.armR.rotation.z = 0.25 + 0.35 * lean + 0.06 * sin(t * 1.3); healer.parts.armL.rotation.z = 0.2 + 0.25 * lean + 0.05 * sin(t * 1.1); });
      const guest = person(2, 0.97);
      steps.push(t => { put(guest, 5.5, 0.5, 0, rad(170)); live(guest, t, 0, 6.1); });
      const pool = a => 3.25 * (1 + 0.15 * cos(2 * a + 0.5) + 0.07 * cos(3 * a + 1.2)) + 1.45;
      [[6, 14, 160, 0.03, 0.4], [7, 150, 24, 0.026, 5.5]].forEach(([i, a, b, v, s]) => {
        const p = person(i, 1);
        steps.push(t => { const u = wrap(t * v + s, 2), k = u < 1 ? u : 2 - u, e = smooth(0, 1, k), at = rad(mix(a, b, e)), r = pool(at), dir = (u < 1 ? 1 : -1) * Math.sign(b - a), walk = smooth(0.02, 0.1, min(k, 1 - k)); put(p, r * cos(at), 0.9 + r * sin(at), 0, at + dir * PI / 2); live(p, t, walk, s); });
      });
      delivery(carriers('bowl', 6, 0.124, 0.074, 1.7), [-2.1, -4.3, 1.05], [-3.95, -2.5, 1.02], 0.35, [10, 12, 10, 5], 3);
      wanderers(26, [-6.3, 6.3], [-4.6, 6.4], [1.3, 4.0], 1.5, 61);
    },

    surgeons() {
      const d = dice(41);
      const leaf = (s, e) => { const w = 0.040 * sin(PI * s ** 0.8) ** 0.9; return [-0.075 + 0.15 * s, -6 + w * e - 0.012 * sin(s * 3), 0.9625 + 0.006 * sin(s * 3.1) + 0.005 * abs(e) * sin(s * 3.1)]; };
      const lanes = [-0.78, -0.5, -0.28, 0.16, 0.42, 0.7];
      for (let i = 0; i < 26; i++) {
        const o = get('surgeon', 'surgeons'), e = lanes[i % 6] + d(-0.08, 0.08), s0 = d(0, 1), way = i % 6 % 2 ? 1 : -1, pace = d(0.017, 0.030), seed = d(0, 50), size = 0.00062 * d(0.9, 1.15);
        o.scale.setScalar(size); shadow(o, 2.6, 3.4, 0.5);
        steps.push(t => {
          // walks, pauses to look around, walks on
          const beat = t * 0.21 + seed, going = floor(beat) + smooth(0, 0.78, wrap(beat, 1)), walking = wrap(beat, 1) < 0.78 ? 1 : 0;
          const s = 0.06 + 0.88 * wrap(s0 + going * pace * 4.2 * way, 1), wob = 0.05 * sin(s * 23 + seed), a = leaf(s, e + wob), b = leaf(s + 0.004 * way, e + 0.05 * sin((s + 0.004 * way) * 23 + seed));
          put(o, a[0], a[1], a[2] + 0.0002, atan2(b[1] - a[1], b[0] - a[0]) + (1 - walking) * 0.25 * sin(t * 2 + seed));
          o.rotation.z = atan2(b[2] - a[2], hypot(b[0] - a[0], b[1] - a[1]));
          const w = t * 15 + seed;
          for (let q = 0; q < 3; q++) { const L = o.parts[`leg${q}L`], R = o.parts[`leg${q}R`]; L.rotation.y = 0.42 * walking * sin(w + q * PI); R.rotation.y = 0.42 * walking * sin(w + q * PI + PI); L.rotation.x = -0.22 * walking * max(0, cos(w + q * PI)); R.rotation.x = 0.22 * walking * max(0, cos(w + q * PI + PI)); }
        });
        target('surgeons', o, 0.0035, 0.001);
      }
    },

    // ---- Earth, with garden rings turning around it

    orbit() {
      const d = dice(9);
      const ring = (at, lean, size, speed, fine) => {
        const g = new THREE.Group(), spin = new THREE.Group();
        root.add(g); g.add(spin); put(g, ...at); g.rotation.set(...lean); g.scale.setScalar(size);
        if (fine) { for (let i = 0; i < 6; i++) { const o = get('ringseg', 'ring'); o.rotation.y = i * PI / 3; spin.add(o); } spin.add(get('ringhub', 'hub')); target('ring', g, 285); target('hub', g, 62); }
        else { spin.add(get('ringlow', 'rings')); target('rings', g, 285 * size); }
        steps.push(t => { spin.rotation.y = t * speed; });
      };
      ring([-330, -60, 335], [0.86, 0.1, 0.30], 1, 0.045, true);
      // the others crowd around Earth: some in front of it, most just off its edge
      const E = [640, 1690 + 760, -820].map((v, i) => v - [cx, cy, cz][i]), El = hypot(...E), ax = E.map(v => v / El), side = [ax[1], -ax[0], 0].map((v, _, a) => v / hypot(...a)), high = [ax[1] * side[2] - ax[2] * side[1], ax[2] * side[0] - ax[0] * side[2], ax[0] * side[1] - ax[1] * side[0]].map(v => -v);
      const N = [-330, -60, 335].map((v, i) => v - [cx, cy, cz][i]), Nl = hypot(...N), some = stage.small ? 16 : 38, taken = [];
      for (let i = 0; i < 900 && taken.length < some; i++) {
        const off = rad(taken.length % 4 === 0 ? d(4, 28) : taken.length % 4 === 3 ? d(50, 95) : d(28, 52)), turn = d(0, TAU), far = off < rad(31) ? d(1250, 1750) : d(1500, 3900), v = [0, 1, 2].map(k => ax[k] * cos(off) + (side[k] * cos(turn) + high[k] * sin(turn)) * sin(off));
        if (v.reduce((n, c, k) => n + c * N[k], 0) / Nl > 0.88 || taken.some(w => w.reduce((n, c, k) => n + c * v[k], 0) > 0.992)) continue;
        taken.push(v);
        ring(v.map((c, k) => c * far + [cx, cy, cz][k]), [d(-1, 1), d(0, 3), d(-0.9, 0.9)], d(0.26, 0.46), d(0.04, 0.07) * (i % 2 ? 1 : -1), false);
      }
      // seed pods, each spinning about its long axis
      [[[980, 150, 120], [0.1829, -0.2764, -0.3031, 0.8934], 0.99], [[-820, 420, -260], [-0.0852, 0.1591, -0.6285, 0.7566], 1.01], [[1900, 900, 520], [0.1828, -0.236, -0.5443, 0.784], 0.94], [[-1500, -1100, -200], [0.1369, 0.4367, -0.2727, 0.8463], 0.94], [[760, -1900, 380], [-0.2336, 0.2336, -0.4588, 0.8248], 0.94]].forEach(([at, q, size], i) => {
        const g = new THREE.Group(), spin = new THREE.Group();
        root.add(g); g.add(spin); spin.add(get('pod', 'pods')); put(g, ...at); g.quaternion.set(...q); g.scale.setScalar(size);
        for (const k of [-110, 0, 110]) { const o = new THREE.Object3D(); o.position.y = k; g.add(o); target('pods', o, 88 * size); }
        steps.push(t => { spin.rotation.y = t * 0.12 * (i % 2 ? 1 : -1); });
      });
      // Mars, much nearer than it should be, so nobody misses it
      const mars = globe('mars-globe', 'mars', 175, '0.95, 0.62, 0.42', '0.55'); mars.position.copy(spot(14, 17, 5000)); face(mars, -1.15, 0.12, mars.position.clone().negate());
      // small ships drifting between them
      for (let i = 0; i < 11; i++) {
        const o = get('skiff'), s = d(0, 200), a = [d(-900, 900), d(-150, 900), d(-350, 520)], b = [d(-900, 900), d(-150, 900), d(-350, 520)], c = [d(-300, 300), d(-250, 250), d(-160, 160)], all = d(110, 190);
        o.scale.setScalar(d(1.3, 2.2));
        const at = u => { const q = u / all, k = q * q * (3 - 2 * q), w = sin(PI * q); return [0, 1, 2].map(n => mix(a[n], b[n], k) + c[n] * w); };
        steps.push(t => { const u = wrap(t + s, all), p = at(u), n = at(min(all, u + 0.5)), h = hypot(n[0] - p[0], n[1] - p[1]) || 1; put(o, ...p, atan2(n[1] - p[1], n[0] - p[0])); o.rotation.z = atan2(n[2] - p[2], h); o.rotation.x = 0.12 * sin(t * 0.3 + s); const edge = smooth(0, 6, u) * (1 - smooth(all - 6, all, u)); o.visible = edge > 0.01; o.scale.setScalar(1.7 * max(0.01, edge)); });
      }
    },

    // ---- the garden at the centre of the ring, where people, birds and water all float

    heart() {
      const d = dice(77), spin = new THREE.Quaternion(), axis = new THREE.Vector3();
      for (let i = 0; i < 8; i++) {
        const g = new THREE.Group(), p = get(`person${i % 8}`, 'people'), seed = d(0, 90), pace = d(0.018, 0.032);
        const a = [d(-7, 7), d(-6, 3), d(20, 33)], r = [d(3, 6), d(3, 5.5), d(2, 5)], turn = new THREE.Vector3(d(-1, 1), d(-1, 1), d(-1, 1)).normalize();
        root.add(g); g.add(p); p.position.y = -0.95;
        steps.push(t => {
          const u = t * pace + seed, x = a[0] + r[0] * sin(u * 1.0), y = a[1] + r[1] * sin(u * 1.31 + 2), z = a[2] + r[2] * sin(u * 0.83 + seed);
          // never through the visitor
          const from = [x - cx, y - cy, z - cz], near = hypot(...from), push = max(1, 3.4 / near);
          put(g, cx + from[0] * push, cy + from[1] * push, cz + from[2] * push);
          g.quaternion.setFromAxisAngle(turn, u * 1.7 + 0.4 * sin(t * 0.11 + seed));
          live(p, t * 0.6, 0, seed); p.position.y = -0.95;
          p.parts.armL.rotation.z = 0.7 + 0.35 * sin(t * 0.5 + seed); p.parts.armR.rotation.z = 0.55 + 0.35 * sin(t * 0.43 + seed * 2);
        });
        target('people', g, 0.9);
      }
      for (let i = 0; i < 9; i++) { const o = get('bird'), s = d(0, 60), c = [d(-6, 6), d(-3, 6), d(20, 34)], r = d(4, 9), v = d(0.10, 0.17) * (i % 2 ? 1 : -1), tip = d(-0.9, 0.9); o.scale.setScalar(0.42); steps.push(t => { const u = s + t * v, w = 0.6 * sin(t * 9 + s) * (0.35 + 0.65 * smooth(-0.3, 0.5, sin(t * 0.5 + s))); put(o, c[0] + r * cos(u), c[1] + r * sin(u) * cos(tip), c[2] + r * sin(u) * sin(tip), u + (v > 0 ? PI / 2 : -PI / 2)); o.rotation.x = tip; o.parts.wingL.rotation.x = -w; o.parts.wingR.rotation.x = w; }); }
      wanderers(30, [-7, 6], [-14, 2], [21, 31], 2.2, 91);
      // small drops of water drifting past the larger ones
      const drop = `uniform float uHot; void main() { if (behind(vPlace, 0.01)) discard; vec3 v = normalize(cameraPosition - vPlace), n = normalize(vNormal), r = reflect(-v, n); float rim = pow(1.0 - max(0.0, dot(v, n)), 2.2), spark = pow(max(0.0, dot(r, normalize(vec3(-0.5, 0.75, 0.3)))), 60.0) + 0.5 * pow(max(0.0, dot(r, normalize(vec3(0.7, 0.3, 0.6)))), 40.0);
        vec3 c = mix(vec3(0.10, 0.36, 0.40), vec3(0.72, 0.93, 0.95), rim); c = mix(c, vec3(1.0, 0.8, 0.4), uHot * 0.5); outColour = vec4(c + spark, 0.30 + 0.6 * rim + spark); }`;
      for (let i = 0; i < 26; i++) {
        const size = 0.05 + 0.20 * d() ** 3, s = d(0, 90), c = [d(-6, 5), d(-13, 2), d(21, 30)], w = effect(new THREE.SphereGeometry(1, 28, 20), drop, { uHot: heat('1').value }, { side: THREE.FrontSide });
        steps.push(t => { const u = t * 0.05 + s; put(w, c[0] + 1.6 * sin(u), c[1] + 1.4 * sin(u * 1.3 + 1), c[2] + 1.2 * sin(u * 0.8 + s)); const k = 0.09 * sin(t * 2.1 + s); w.scale.set(size * (1 + k), size * (1 - k), size * (1 + 0.5 * k)); });
        if (size > 0.1) target('1', w, size);
      }
    },

    // ---- Mars up close, with Earth and the Moon in the distance

    space() {
      const mars = globe('mars-globe', 'globe', 70, '0.95, 0.62, 0.42', '0.55'); mars.position.copy(spot(9, -3, 244)); face(mars, -1.15, 0.12, mars.position.clone().negate());
      const earth = globe('earth', 'earth', 14, '0.30, 0.58, 1.0', '1.1'); earth.position.copy(spot(-20, 7, 400)); face(earth, rad(14), rad(36), new THREE.Vector3(-640, 1070, 3210));
      const moon = globe(null, null, 3.6, '0.0, 0.0, 0.0', '0.0'); moon.position.copy(earth.position).add(new THREE.Vector3(-44, 14, -30));
    },

    // ---- inside the ring, where the floor curves up ahead and behind

    station() {
      const RF = 300, d = dice(17), qa = new THREE.Quaternion(), qh = new THREE.Quaternion(), Z = new THREE.Vector3(0, 0, 1), Y = new THREE.Vector3(0, 1, 0);
      const on = (o, s, w, h, heading) => { const a = s / RF; o.position.set((RF - h) * sin(a) - cx, RF - (RF - h) * cos(a) - cz, -(w - cy)); o.quaternion.copy(qa.setFromAxisAngle(Z, a)).multiply(qh.setFromAxisAngle(Y, heading)); };
      const lane = k => s => k * 9.3 + 0.7 * sin(s / 13 + k);
      [[1, 8, 34, 0.7], [1, 60, 22, 0.62], [-1, 5, -30, 0.66], [-1, 16, 52, 0.74], [1, -9, -50, 0.6], [-1, -70, -26, 0.7], [1, 100, 66, 0.72], [-1, 74, 110, 0.64], [1, -64, -108, 0.68]].forEach(([k, a, b, pace], i) => {
        const p = person(i, d(0.94, 1.05)), long = abs(b - a), rest = d(3, 8), go = long / pace, all = 2 * (go + rest), seed = d(0, 9), y = lane(k), side = d(-0.7, 0.7), dir = b > a ? 0 : PI;
        steps.push(t => { const u = wrap(t + seed * 31, all), back = u > go + rest, v = back ? u - go - rest : u, q = min(1, v / go), f = back ? 1 - q : q, s = mix(a, b, f), turn = smooth(go + rest * 0.35, go + rest * 0.75, v); on(p, s, y(s) + side, 0.42, dir + (back ? PI : 0) + turn * PI); live(p, t, v < go ? smooth(0, 0.8, v) * (1 - smooth(go - 0.8, go, v)) : 0, seed); });
      });
      // friends by the stream, and one robot watering the bowls
      [[7.2, 5.0, 200, 1], [8.3, 5.6, 20, 4], [-12, -7.2, 100, 2], [-12.9, -6.4, -60, 7], [21, -6.6, 150, 3], [22, -7.1, -20, 0]].forEach(([s, w, h, i], k) => {
        const p = person(i, 0.96 + 0.04 * (k % 3));
        steps.push(t => { on(p, s, w, 0.36, rad(h)); live(p, t, 0, k * 1.7); const talk = smooth(0.2, 0.7, sin(t * 0.33 + k * 2.1)); p.parts.armR.rotation.z = 0.05 + talk * (0.55 + 0.22 * sin(t * 2.6 + k)); });
      });
      const b = get('robot'); shadow(b, 0.4, 0.4);
      steps.push(t => { const u = wrap(t * 0.55, 90), back = u > 45, s = back ? 90 - u - 14 : u - 14, w = 0.42 * sin(t * 4.0); on(b, s, lane(1)(s) - 0.9, 0.42, back ? PI : 0); b.parts.legL.rotation.z = w; b.parts.legR.rotation.z = -w; b.parts.head.rotation.y = 0.3 * sin(t * 0.4); });
      wanderers(16, [-9, 14], [-9, 9], [1.4, 5.5], 2.2, 47);
      const flock = [];
      for (let i = 0; i < 9; i++) { const o = get('bird'), seed = d(0, 9), r = d(-6, 6), up = d(-2.5, 2.5); o.scale.setScalar(0.62); steps.push(t => { const s = wrap(t * 5.5 + i * 3.1 - (i > 5 ? 90 : 0), 300) - 150, w = 0.6 * sin(t * 8 + seed) * (0.35 + 0.65 * smooth(-0.3, 0.5, sin(t * 0.5 + seed))); on(o, s, r + 3 * sin(s / 23 + seed), 24 + up + 3 * sin(s / 17), 0.12 * cos(s / 23 + seed)); o.parts.wingL.rotation.x = -w; o.parts.wingR.rotation.x = w; }); }
      // the ring turns, so Earth and the stars wheel past the glass
      const picture = new THREE.TextureLoader().load('pictures/earth.jpg'); picture.colorSpace = THREE.NoColorSpace;
      const earth = effect(new THREE.SphereGeometry(1, 64, 40), `uniform sampler2D uEarth; uniform float uNight; void main() { if (behind(vPlace, 0.0)) discard; vec3 n = normalize(vLocal); vec2 q = vec2(atan(-n.z, n.x) / 6.28318 + 0.5, asin(n.y) / 3.14159 + 0.5); vec3 v = normalize(-vPlace), w = normalize(vNormal); float rim = 1.0 - max(0.0, dot(v, w)); float lit = smoothstep(-0.25, 0.7, dot(w, normalize(vec3(0.3, 0.5, 0.8))));
        vec3 c = texture(uEarth, q).rgb * 1.15 + vec3(0.18, 0.42, 0.9) * pow(rim, 2.5) * 0.9; outColour = vec4(c * (0.12 + 0.95 * lit), (1.0 - smoothstep(0.93, 1.0, rim)) * uNight); }`, { uEarth: { value: picture }, uNight: { value: 0 } }, { side: THREE.FrontSide });
      const sky = (o, far, phase) => { const f = phase, w = 0.46, r = Math.sqrt(1 - w * w); o.position.set(far * r * sin(f), far * r * cos(f), -far * w); };
      earth.scale.setScalar(1250); steps.push(t => { sky(earth, 3500, t * 0.045 - 0.5); earth.rotation.set(0.5, t * 0.01, t * 0.045); });
      const at = [], idx = [], e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), v = new THREE.Vector3();
      for (let i = 0; i < 1100; i++) { v.set(d(-1, 1), d(-1, 1), d(-1, 1)); if (v.length() > 1) continue; v.normalize(); e1.set(v.y, -v.x, 0.3).cross(v).normalize(); e2.crossVectors(v, e1); const z = 3.2 * d(0.5, 1) ** 2 * (i % 19 ? 1.6 : 3.2), n = at.length / 3; for (const [a, b] of [[-1, 0], [0, -1], [1, 0], [0, 1]]) at.push(...[0, 1, 2].map(k => v.getComponent(k) * 4300 + (e1.getComponent(k) * a + e2.getComponent(k) * b) * z)); idx.push(n, n + 1, n + 2, n, n + 2, n + 3); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(at), 3)); g.setIndex(idx); g.computeVertexNormals();
      const starry = effect(g, 'uniform float uNight; void main() { if (behind(vPlace, 0.0)) discard; outColour = vec4(1.0, 0.96, 0.9, 0.85 * uNight); }', { uNight: { value: 0 } }); starry.frustumCulled = false; starry.renderOrder = 1;
      steps.push(t => { starry.rotation.z = -t * 0.045; const n = mood.night || 0; starry.material.uniforms.uNight.value = earth.material.uniforms.uNight.value = n; starry.visible = earth.visible = n > 0.01; });
    },

    // ---- the plain of Mars

    mars() {
      const d = dice(23), n = land.half * 2 / land.step + 1;
      const ground = (x, y) => { const u = min(n - 1.001, max(0, (x + land.half) / land.step)), v = min(n - 1.001, max(0, (y + land.half) / land.step)), i = floor(u), j = floor(v), z = (a, b) => land.z[a * n + b]; return mix(mix(z(i, j), z(i + 1, j), u - i), mix(z(i, j + 1), z(i + 1, j + 1), u - i), v - j); };
      // Low gravity: long, slow, bouncing steps. A round glass helmet goes over the usual clothes.
      const walkers = [[[9, 26], [40, 52], 1.5, 0], [[-16, 22], [-52, 30], 1.4, 1], [[24, 14], [60, 4], 1.45, 2], [[-9, 17.5], [-7, 34], 1.2, 3], [[-34, -12], [-64, -40], 1.5, 5], [[20, -30], [46, -66], 1.4, 7]];
      walkers.forEach(([a, b, pace, who]) => {
        const p = person(who), pack = get('pack', 'people'), seed = d(0, 9), long = hypot(b[0] - a[0], b[1] - a[1]), rest = d(4, 9), go = long / pace, all = 2 * (go + rest), there = atan2(b[1] - a[1], b[0] - a[0]);
        p.add(pack);
        const glass = effect(new THREE.SphereGeometry(0.235, 24, 16), 'uniform float uHot; void main() { if (behind(vPlace, 0.02)) discard; vec3 n = normalize(vNormal), v = normalize(-vPlace); float f = pow(1.0 - abs(dot(n, v)), 2.2); float s = pow(max(0.0, dot(reflect(-v, n), uSun)), 40.0); outColour = vec4(mix(vec3(0.95, 0.90, 0.82), vec3(1.0, 0.8, 0.4), uHot), 0.10 + 0.55 * f + 0.8 * s); }'.replace('uSun', 'normalize(vec3(-0.6, 0.7, 0.35))'), { uHot: heat('people').value });
        glass.position.set(0.01, 1.66, 0); p.add(glass);
        steps.push(t => {
          const u = wrap(t + seed * 29, all), back = u > go + rest, v = back ? u - go - rest : u, k = min(1, v / go), f = back ? 1 - k : k, x = mix(a[0], b[0], f), y = mix(a[1], b[1], f), walk = v < go ? smooth(0, 0.8, v) * (1 - smooth(go - 0.8, go, v)) : 0, turn = smooth(go + rest * 0.35, go + rest * 0.75, v);
          const beat = wrap(t * 0.62 + seed, 1), hop = 4 * beat * (1 - beat);
          put(p, x, y, ground(x, y) + 0.34 * hop * walk, there + (back ? PI : 0) + turn * PI); live(p, t, 0, seed);
          p.rotation.z = -0.10 * walk; p.parts.armL.rotation.z = 0.05 + (0.5 * sin(TAU * beat)) * walk; p.parts.armR.rotation.z = 0.05 - (0.5 * sin(TAU * beat)) * walk;
        });
        target('people', p, 1.1, 1);
      });
      // ships come and go, falling slowly and landing softly
      [[[-300, 900, 420], [-560, 260, 2], 0], [[900, 700, 380], [330, 110, 2], 47], [[-900, -300, 460], [-300, -330, 2], 90]].forEach(([a, b, s]) => {
        const o = get('skiff'); o.scale.setScalar(2.4);
        const at = u => { const all = 140, k = u < 60 ? smooth(0, 60, u) : u < 80 ? 1 : 1 - smooth(80, 140, u), z = u < 60 ? 1 - (1 - (1 - k)) : 1 - k; return [mix(a[0], b[0], k), mix(a[1], b[1], k), b[2] + (a[2] - b[2]) * (1 - k) ** 1.6]; };
        steps.push(t => { const u = wrap(t + s, 140), p = at(u), n = at(min(139.9, u + 0.6)), still = hypot(n[0] - p[0], n[1] - p[1]) < 0.4; if (!still) o.heading = atan2(n[1] - p[1], n[0] - p[0]); put(o, ...p, o.heading || 0); o.rotation.x = 0.05 * sin(t * 0.7 + s); o.visible = u > 0.5 && u < 139; });
      });
      // a dust devil wandering across the gap between the bells
      const devil = effect(new THREE.CylinderGeometry(26, 7, 190, 40, 30, true).translate(0, 95, 0), `uniform float uDay; void main() { if (behind(vPlace, 0.0)) discard; float h = vLocal.y / 190.0, a = atan(vLocal.z, vLocal.x); float n = noise(vec2(sin(a + h * 5.0 - uTime * 1.6) * 1.6 + 5.0, h * 5.0 - uTime * 0.7)) * 0.6 + noise(vec2(cos(a * 2.0 + h * 9.0 - uTime * 2.4) * 2.0 + 9.0, h * 13.0 - uTime)) * 0.4; float f = pow(abs(dot(normalize(vNormal), normalize(-vPlace))), 1.3); outColour = vec4(0.62, 0.36, 0.20, uDay * f * (0.35 + 0.65 * smoothstep(0.2, 0.8, n)) * (1.0 - h) * smoothstep(0.0, 0.06, h) * 0.30); }`, { uDay: { value: 1 } }, {}, 'vec3 bend(vec3 p) { float h = p.y / 190.0; p.x += 16.0 * h * sin(uTime * 0.4 + h * 3.0); p.z += 12.0 * h * cos(uTime * 0.33 + h * 2.4); return p; }');
      devil.frustumCulled = false; steps.push(t => { put(devil, 820 + 160 * sin(t * 0.02), 1240 + 120 * cos(t * 0.017), -14); devil.material.uniforms.uDay.value = (mood.day || 0) + 0.35 * (mood.sunset || 0); });
      // Earth, with the Moon beside it
      const home = effect(new THREE.PlaneGeometry(2, 2), `uniform float uNight, uHot; void main() { vec2 p = vLocal.xy; if (behind(vPlace, 0.0)) discard; float r = length(p), m = length(p - vec2(0.145, -0.085)); float tw = 0.93 + 0.07 * sin(uTime * 1.7);
        vec3 c = vec3(0.42, 0.68, 1.0) * (exp(-r * 13.0) * 0.75 + exp(-r * 4.2) * 0.16) * tw + vec3(0.86, 0.94, 1.0) * smoothstep(0.034, 0.018, r) + vec3(0.95, 0.93, 0.88) * (smoothstep(0.012, 0.005, m) * 0.9 + exp(-m * 60.0) * 0.25);
        float ring = exp(-pow((r - 0.26) / 0.02, 2.0)); c += vec3(1.0, 0.78, 0.36) * ring * uHot; c *= smoothstep(1.0, 0.6, r); outColour = vec4(c * uNight, max(max(c.r, c.g), c.b) * uNight); }`, { uNight: { value: 0 }, uHot: heat('earth').value }, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcColorFactor });
      const eaz = rad(scene.earth[0]), eel = rad(scene.earth[1]); home.position.set(cos(eaz) * cos(eel) * 3000, sin(eel) * 3000, -sin(eaz) * cos(eel) * 3000); home.scale.setScalar(340); home.lookAt(0, 0, 0);
      steps.push(() => { home.material.uniforms.uNight.value = mood.night || 0; home.visible = (mood.night || 0) > 0.01; });
      target('earth', home, 110, 0, () => (mood.night || 0) > 0.6);
    },

    // ---- inside the largest bell

    dome() {
      const height = a => { const u = (wrap(a + PI, TAU) / TAU) * 360, i = floor(u); return mix(land.path[i], land.path[min(360, i + 1)], u - i); };
      const d = dice(31), wob = a => 5.5 * sin(3 * a + 0.7) + 3.5 * sin(7 * a + 2);
      const lope = (p, t, x, y, z, h, walk, seed) => { const beat = wrap(t * 0.62 + seed, 1), hop = 4 * beat * (1 - beat); put(p, x, y, z + 0.30 * hop * walk, h); live(p, t, 0, seed); p.rotation.z = -0.08 * walk; p.parts.armL.rotation.z = 0.05 + 0.45 * sin(TAU * beat) * walk; p.parts.armR.rotation.z = 0.05 - 0.45 * sin(TAU * beat) * walk; };
      // along the terrace path, on both sides of the visitor
      [[-1.50, -1.10, 0], [-1.66, -2.15, 1], [-1.40, -0.75, 2], [-1.80, -2.55, 4], [-1.34, -1.0, 6]].forEach(([a, b, n], i) => {
        const p = person(n, d(0.95, 1.05)), seed = d(0, 9), R = 144.2 + d(-0.8, 0.8), long = abs(b - a) * 140, go = long / 1.25, rest = d(4, 9), all = 2 * (go + rest), way = b > a ? 1 : -1;
        steps.push(t => { const u = wrap(t + seed * 27, all), back = u > go + rest, v = back ? u - go - rest : u, k = min(1, v / go), f = back ? 1 - k : k, q = mix(a, b, f), r = R - wob(q), turn = smooth(go + rest * 0.35, go + rest * 0.75, v), walk = v < go ? smooth(0, 0.8, v) * (1 - smooth(go - 0.8, go, v)) : 0; lope(p, t, r * cos(q), r * sin(q), height(q), q + way * PI / 2 + (back ? PI : 0) + turn * PI, walk, seed); });
        target('people', p, 1.1, 1);
      });
      // on the thin bridges
      for (let i = 0; i < 5; i++) { const p = person(i + 2), a = TAU * (i + 1) / 6 + 0.5, seed = d(0, 9), all = 150; steps.push(t => { const u = wrap(t + seed * 40, all), back = u > 75, k = back ? 2 - u / 75 : u / 75, r = 31 + 68 * k; lope(p, t, r * cos(a), r * sin(a), 1.25 + 7.5 * sin(PI * (r - 29) / 72) - 1.5 * (r - 29) / 72, a + (back ? PI : 0), 1, seed); }); }
      // people flying, for the fun of it
      for (let i = 0; i < 7; i++) {
        const g = new THREE.Group(), p = get(`person${(i * 3 + 1) % 8}`), w = get('wings', 'flyers'), seed = d(0, 40), r = d(48, 104), z = d(40, 82), v = d(0.055, 0.085) * (i % 3 ? 1 : -1);
        root.add(g); g.add(p); g.add(w); p.rotation.z = -1.42; p.position.set(-1.25, 0, 0); w.position.set(0.05, 0.14, 0); g.scale.setScalar(1.25);
        steps.push(t => { const a = seed + t * v, q = r + 14 * sin(t * 0.07 + seed), flap = 0.42 * sin(t * 2.1 + seed) * smooth(-0.2, 0.5, sin(t * 0.23 + seed)) + 0.12; put(g, q * cos(a), q * sin(a), z + 9 * sin(t * 0.11 + seed * 2), a + (v > 0 ? PI / 2 : -PI / 2)); g.rotation.x = v > 0 ? -0.34 : 0.34; g.rotation.z = 0.10 * cos(t * 0.11 + seed * 2); w.parts.wingL.rotation.x = -flap; w.parts.wingR.rotation.x = flap; p.parts.armL.rotation.x = p.parts.armR.rotation.x = 0; });
        target('flyers', g, 3.6);
      }
      for (let i = 0; i < 12; i++) { const o = get('bird'), seed = d(0, 9), out = d(-8, 8), up = d(-4, 4), c = i > 6 ? 1 : 0; o.scale.setScalar(d(1.0, 1.4)); steps.push(t => { const a = t * (c ? -0.05 : 0.07) - i * 0.07 + c * 2, w = 0.6 * sin(t * 4.4 + seed) * (0.3 + 0.7 * smooth(-0.3, 0.5, sin(t * 0.4 + seed))), r = (c ? 70 : 88) + out; put(o, r * cos(a), r * sin(a), (c ? 30 : 58) + up + 4 * sin(t * 0.2 + seed), a + (c ? -PI / 2 : PI / 2)); o.rotation.x = c ? 0.2 : -0.2; o.parts.wingL.rotation.x = -w; o.parts.wingR.rotation.x = w; }); }
      wanderers(16, [-9, 9], [-151, -131], [33.2, 36.5], 2.2, 53);
      // waterfalls, dropping at a third of the usual pull
      for (const [a, w, top, foot, r0] of [[1.30, 5, 13.4, -4.2, 98.5], [2.05, 4, 13.4, -4.2, 98.5], [0.62, 4.4, 30.4, 14.2, 132.6], [2.55, 5, 30.4, 14.2, 132.6]]) {
        const r = r0 - wob(a) - 6.4, h = top - foot;
        const f = effect(new THREE.PlaneGeometry(w, h, 8, 24), `void main() { if (behind(vPlace, 0.012)) discard; float x = vLocal.x * 2.2, y = 0.5 - vLocal.y / ${h.toFixed(1)}; float fall = sqrt(y + 0.02) * 9.0 - uTime * 1.5; float n = noise(vec2(x * 2.6, fall * 1.5)) * 0.6 + noise(vec2(x * 7.0 + 9.0, fall * 3.0)) * 0.4; float side = smoothstep(0.5, 0.34, abs(vLocal.x) / ${w.toFixed(1)}); outColour = vec4(mix(vec3(0.70, 0.84, 0.86), vec3(1.0), n) * (0.35 + 0.65 * uLit), side * (0.34 + 0.6 * smoothstep(0.35, 0.8, n)) * smoothstep(0.0, 0.05, y)); }`.replace('void main', 'uniform float uLit; void main'), { uLit: { value: 1 } });
        put(f, r * cos(a), r * sin(a), (top + foot) / 2, a - PI / 2); f.rotation.x = -0.10; steps.push(() => { f.material.uniforms.uLit.value = (mood.day || 0) + 0.55 * (mood.sunset || 0) + 0.28 * (mood.night || 0); });
      }
    },
  };
  troupes[scene.id]?.();

  const at = new THREE.Vector3();
  return {
    root, light,
    update(t, weights, glow) {
      mood = weights;
      for (const s of steps) s(t);
      for (const id in hot) hot[id].value.value = glow[id] || 0;
      // light follows the time of day
      const l = lights, sum = { sunColour: [0, 0, 0], sky: [0, 0, 0], ground: [0, 0, 0] };
      let best = 'day';
      for (const k of ['day', 'sunset', 'night']) {
        const from = l[k] || l.day, w = weights[k] || 0;
        if (w > (weights[best] || 0)) best = k;
        for (const n in sum) for (let i = 0; i < 3; i++) sum[n][i] += from[n][i] * w;
      }
      light.uSunColour.value.fromArray(sum.sunColour); light.uSky.value.fromArray(sum.sky); light.uGround.value.fromArray(sum.ground);
      const [az, el] = (l[best] || l.day).sun.map(rad);
      light.uSun.value.set(cos(az) * cos(el), sin(el), -sin(az) * cos(el));
if (l.hazes) light.uHaze.value.set(...[0, 1, 2].map(i => Object.keys(l.hazes).reduce((n, k) => n + l.hazes[k][i] * (weights[k] || 0), 0)));
    },
    // the nearest moving thing in a direction, if any
    hit(d, slack, eye) {
      let found = null, near = Infinity;
      for (const h of hits) {
        if (h.when && !h.when()) continue;
        h.o.getWorldPosition(at);
        at.y += h.lift;
        if (eye) { at.x -= eye[0]; at.y -= eye[1]; at.z -= eye[2]; }
        const along = at.dot(d);
        if (along <= 0 || along > near) continue;
        if (Math.sqrt(max(0, at.lengthSq() - along * along)) < h.r + along * slack) { found = h.id; near = along; }
      }
      return found && { id: found, distance: near };
    },
  };
}
