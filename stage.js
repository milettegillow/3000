// The stage draws whatever frame main.js describes: some weighted pictures, a view
// onto them, and optionally the burning sheet or the mist.
//
// Picture coordinates run from 0 to 1 from the top left. The burn works in "paper"
// coordinates, which are the same but with x multiplied by the picture's aspect ratio.

const EMBERS = 60;
const HOLES = 4;
const SLOTS = 4;
const OVERSCAN = 1.04;

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// The size of the window as a fraction of the picture, when the picture covers it.
export function coverSize(width, height, aspect) {
  const win = width / height;
  return {
    w: Math.min(1, win / aspect) / OVERSCAN,
    h: Math.min(1, aspect / win) / OVERSCAN,
  };
}

async function loadImage(src) {
  for (let attempt = 0; ; attempt++) {
    try {
      const img = new Image();
      img.decoding = 'async';
      img.alt = '';
      img.src = src;
      await img.decode();
      return img;
    } catch (error) {
      if (attempt >= 4) throw error;
      await new Promise(r => setTimeout(r, 500 * 2 ** attempt));
    }
  }
}

export async function createStage(container) {
  try {
    const probe = document.createElement('canvas').getContext('webgl2');
    if (!probe) throw new Error('no WebGL 2');
    probe.getExtension('WEBGL_lose_context')?.loseContext();
    const THREE = await Promise.race([
      import('three'),
      new Promise((_, no) => setTimeout(() => no(new Error('three.js timed out')), 12000)),
    ]);
    return new GLStage(container, THREE);
  } catch {
    return new ImageStage(container);
  }
}

// ---------------------------------------------------------------- plain images

class ImageStage {
  constructor(container) {
    this.gl = false;
    this.images = new Map();
    this.el = document.createElement('div');
    this.el.className = 'pictures';
    this.el.setAttribute('aria-hidden', 'true');
    container.prepend(this.el);
    this.resize();
  }

  resize() {
    this.width = this.el.clientWidth || innerWidth;
    this.height = this.el.clientHeight || innerHeight;
  }

  async load(src) {
    if (this.images.has(src)) return;
    const img = await loadImage(src);
    this.aspect ??= img.naturalWidth / img.naturalHeight;
    img.style.opacity = 0;
    this.images.set(src, img);
    this.el.append(img);
  }

  has(src) { return this.images.has(src); }
  free(src) { this.images.get(src)?.remove(); this.images.delete(src); }
  show() { this.el.classList.add('ready'); }

  render({ layers, view }) {
    const w = this.width / view.w, h = this.height / view.h;
    const x = this.width / 2 - view.x * w, y = this.height / 2 - view.y * h;
    // stacked opacities that add up to the requested weights
    let sum = 0;
    const opacity = new Map();
    layers.forEach(({ src, weight }, i) => {
      if (weight <= 0) return;
      sum += weight;
      opacity.set(src, { value: weight / sum, z: i });
    });
    for (const [src, img] of this.images) {
      const o = opacity.get(src);
      img.style.opacity = o ? o.value : 0;
      if (!o) continue;
      img.style.zIndex = o.z;
      img.style.width = `${w}px`;
      img.style.height = `${h}px`;
      img.style.transform = `translate(${x}px, ${y}px)`;
    }
  }
}

// ---------------------------------------------------------------- shaders

// Integer hashing, so the same noise can be worked out exactly in JavaScript below.
const NOISE = /* glsl */`
float hash(ivec2 p, uint seed) {
  uint n = uint(p.x) * 0x27d4eb2du ^ uint(p.y) * 0x165667b1u ^ seed;
  n = (n ^ (n >> 15)) * 0x85ebca6bu;
  n = (n ^ (n >> 13)) * 0xc2b2ae35u;
  n ^= n >> 16;
  return float(n >> 8) / 16777216.0;
}
float noise(vec2 p, uint seed) {
  vec2 i = floor(p), f = p - i;
  f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  ivec2 c = ivec2(i);
  return mix(
    mix(hash(c, seed), hash(c + ivec2(1, 0), seed), f.x),
    mix(hash(c + ivec2(0, 1), seed), hash(c + ivec2(1, 1), seed), f.x), f.y);
}
// several octaves, from -1 to 1
float fbm(vec2 p, uint seed, int octaves) {
  float sum = 0.0, amp = 1.0, total = 0.0;
  for (int i = 0; i < octaves; i++) {
    sum += amp * (noise(p, seed + uint(i)) * 2.0 - 1.0);
    total += amp;
    amp *= 0.5;
    p = vec2(0.8 * p.x - 0.6 * p.y, 0.6 * p.x + 0.8 * p.y) * 2.03;
  }
  return sum / total;
}`;

const NOISE_OCTAVES = 6;

function hash(x, y, seed) {
  let n = Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1) ^ seed;
  n = Math.imul(n ^ (n >>> 15), 0x85ebca6b);
  n = Math.imul(n ^ (n >>> 13), 0xc2b2ae35);
  n ^= n >>> 16;
  return (n >>> 8) / 16777216;
}
function noise(x, y, seed) {
  const ix = Math.floor(x), iy = Math.floor(y);
  let fx = x - ix, fy = y - iy;
  fx = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  fy = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const a = hash(ix, iy, seed), b = hash(ix + 1, iy, seed);
  const c = hash(ix, iy + 1, seed), d = hash(ix + 1, iy + 1, seed);
  return a + (b - a) * fx + (c + (d - c) * fx - a - (b - a) * fx) * fy;
}
function fbm(x, y, seed, octaves) {
  let sum = 0, amp = 1, total = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amp * (noise(x, y, seed + i) * 2 - 1);
    total += amp;
    amp *= 0.5;
    [x, y] = [(0.8 * x - 0.6 * y) * 2.03, (0.6 * x + 0.8 * y) * 2.03];
  }
  return sum / total;
}

const VERTEX = /* glsl */`
in vec3 position;
out vec2 vScreen;
void main() {
  vScreen = vec2(position.x, -position.y) * 0.5 + 0.5;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

// Everything here works directly on the JPEG's own sRGB values and writes them straight
// back out, so an untouched picture reaches the screen exactly as it was saved.
const FRAGMENT = /* glsl */`
precision highp float;
precision highp int;
in vec2 vScreen;
out vec4 outColour;

uniform sampler2D uTex0, uTex1, uTex2, uTex3, uSheet;
uniform vec4 uWeights;
uniform vec4 uView;        // centre x, y, size w, h
uniform vec2 uWindow;      // window shape, longest side 1
uniform float uAspect, uTime;

uniform bool uBurning;
uniform vec2 uOrigin;
uniform vec4 uHoles[${HOLES}];
uniform float uThreshold, uUnit, uGrow;
uniform uint uSeed;

uniform float uCover, uTravel;
uniform vec3 uMistLight, uMistShade;

${NOISE}

float field(vec2 p, int octaves) {
  float d = distance(p, uOrigin);
  float n = fbm(p * 4.0 / uUnit, uSeed, octaves);
  float f = d + 0.25 * uUnit * n * (0.12 + 0.88 * smoothstep(0.0, 0.35 * uUnit, d));
  for (int i = 0; i < ${HOLES}; i++) {
    float h = distance(p, uHoles[i].xy);
    f = min(f, uHoles[i].z + 1.1 * h + 0.21 * uUnit * n * smoothstep(0.0, 0.2 * uUnit, h));
  }
  return f;
}

vec3 burn(vec3 under, vec3 sheet, vec2 p) {
  float u = uUnit * uGrow;
  float f = field(p, ${NOISE_OCTAVES});
  float d = f - uThreshold;               // above zero is paper, below is gone
  float aa = max(fwidth(d), 1e-5);

  // the sheet's soft shadow, falling down and to the right
  float s = field(p - vec2(0.014, 0.024) * u, 4) - uThreshold;
  under *= 1.0 - 0.62 * smoothstep(-0.055 * u, 0.012 * u, s);

  // the paper browns, then chars
  float patchy = 0.75 + 0.5 * noise(p * 26.0 / uUnit, uSeed + 31u);
  float brown = 1.0 - smoothstep(0.0, 0.125 * u * patchy, d);
  float charred = 1.0 - smoothstep(0.016 * u, 0.058 * u * patchy, d);
  float grey = dot(sheet, vec3(0.3, 0.59, 0.11));
  vec3 toasted = mix(sheet, vec3(grey), 0.5) * vec3(0.78, 0.5, 0.27);
  sheet = mix(sheet, toasted, brown);
  sheet = mix(sheet, vec3(0.045, 0.032, 0.026), charred * 0.97);

  // specks still smouldering in the char
  float speck = smoothstep(0.30, 0.75, fbm(mat2(0.8, 0.6, -0.6, 0.8) * p * 85.0 / uUnit + uTime * 0.4, uSeed + 47u, 2));
  sheet += vec3(0.9, 0.28, 0.04) * speck * charred * 0.7;

  vec3 colour = mix(under, sheet, smoothstep(-aa, aa, d));

  // the ember line and its glow
  float flicker = 0.55 + 0.6 * noise(p * 22.0 / uUnit + vec2(uTime * 1.3, -uTime * 2.6), uSeed + 59u)
                + 0.12 * sin(uTime * 23.0 + p.x * 17.0);
  float width = max(0.0048 * u * flicker, aa * 0.9);
  float line = exp(-pow(abs(d - width * 0.6) / width, 2.0));
  float halo = exp(-abs(d) / (0.022 * u)) * 0.55 + exp(-abs(d) / (0.095 * u)) * 0.13;
  halo *= flicker;
  colour = 1.0 - (1.0 - clamp(colour, 0.0, 1.0)) * (1.0 - clamp(vec3(1.0, 0.36, 0.06) * halo, 0.0, 1.0));
  vec3 hot = mix(vec3(0.98, 0.34, 0.03), vec3(1.0, 0.95, 0.66), smoothstep(0.35, 0.95, line * flicker));
  return mix(colour, hot, smoothstep(0.06, 0.6, line));
}

// Three depths of cloud rushing outwards past the eye, each fading in small and out large.
vec3 mist(vec3 colour) {
  vec2 q = (vScreen - 0.5) * uWindow;
  float body = 0.0, light = 0.0, total = 0.0;
  for (int i = 0; i < 3; i++) {
    float t = uTravel * 2.4 + float(i) / 3.0;
    float phase = fract(t);
    uint seed = 101u + uint(int(floor(t)) + 8) * 7u + uint(i) * 97u;
    float weight = sin(3.14159 * phase);
    if (weight < 0.02) continue;
    vec2 r = q * mix(5.6, 1.3, phase) + vec2(uTime * 0.10, float(i) * 5.0 + uTime * 0.03);
    r += 0.55 * noise(r * 1.1, seed + 40u) * vec2(1.0, -0.8);
    float n = fbm(r, seed, 4);
    body += weight * n;
    light += weight * (n - fbm(r + vec2(0.14, 0.22), seed, 2));
    total += weight;
  }
  body = clamp(0.5 + 0.95 * body / total, 0.0, 1.0);
  light = clamp(0.5 + 1.1 * light / total + 0.45 * (body - 0.5), 0.0, 1.0);
  float alpha = smoothstep(0.0, 0.55, body + uCover * 1.55 - 1.0);
  return mix(colour, mix(uMistShade, uMistLight, light), alpha);
}

void main() {
  vec2 uv = uView.xy + (vScreen - 0.5) * uView.zw;
  vec3 colour = texture(uTex0, uv).rgb * uWeights.x;
  if (uWeights.y > 0.0) colour += texture(uTex1, uv).rgb * uWeights.y;
  if (uWeights.z > 0.0) colour += texture(uTex2, uv).rgb * uWeights.z;
  if (uWeights.w > 0.0) colour += texture(uTex3, uv).rgb * uWeights.w;
  if (uBurning) colour = burn(colour, texture(uSheet, uv).rgb, uv * vec2(uAspect, 1.0));
  if (uCover > 0.0) colour = mist(colour);
  outColour = vec4(colour, 1.0);
}`;

const EMBER_VERTEX = /* glsl */`
in vec3 position;
in vec3 look;              // size in pixels, brightness, heat
out vec2 vLook;
void main() {
  vLook = look.yz;
  gl_Position = vec4(position.xy, 0.0, 1.0);
  gl_PointSize = look.x;
}`;

const EMBER_FRAGMENT = /* glsl */`
precision highp float;
in vec2 vLook;
out vec4 outColour;
void main() {
  float r = length(gl_PointCoord - 0.5) * 2.0;
  float core = 1.0 - smoothstep(0.12, 0.34, r);
  float glow = pow(max(0.0, 1.0 - r), 2.5) * 0.55;
  vec3 colour = mix(vec3(1.0, 0.34, 0.05), vec3(1.0, 0.86, 0.5), core * vLook.y);
  // glows over dark paper and still shows against a pale sky
  float strength = min(1.0, core + glow) * vLook.x;
  outColour = vec4(colour * strength, strength * 0.85);
}`;

// ---------------------------------------------------------------- WebGL

class GLStage {
  constructor(container, THREE) {
    this.gl = true;
    this.THREE = THREE;
    this.textures = new Map();
    this.renderer = new THREE.WebGLRenderer({ antialias: false, alpha: false, depth: false, stencil: false });
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.setClearColor(0x0d1418, 1);
    this.renderer.autoClear = false;
    this.el = this.renderer.domElement;
    this.el.className = 'pictures';
    this.el.setAttribute('aria-hidden', 'true');
    this.el.addEventListener('webglcontextrestored', () => this.onrestore?.());
    container.prepend(this.el);

    this.blank = new THREE.DataTexture(new Uint8Array([13, 20, 24, 255]), 1, 1);
    this.blank.needsUpdate = true;
    const u = this.uniforms = {
      uSheet: { value: this.blank },
      uWeights: { value: new THREE.Vector4(1, 0, 0, 0) },
      uView: { value: new THREE.Vector4(0.5, 0.5, 1, 1) },
      uWindow: { value: new THREE.Vector2(1, 1) },
      uAspect: { value: 1 },
      uTime: { value: 0 },
      uBurning: { value: false },
      uOrigin: { value: new THREE.Vector2() },
      uHoles: { value: Array.from({ length: HOLES }, () => new THREE.Vector4()) },
      uThreshold: { value: 0 },
      uUnit: { value: 1 },
      uGrow: { value: 1 },
      uSeed: { value: 1 },
      uCover: { value: 0 },
      uTravel: { value: 0 },
      uMistLight: { value: new THREE.Vector3() },
      uMistShade: { value: new THREE.Vector3() },
    };
    for (let i = 0; i < SLOTS; i++) u[`uTex${i}`] = { value: this.blank };

    const flat = { depthTest: false, depthWrite: false, glslVersion: THREE.GLSL3 };
    this.camera = new THREE.Camera();
    this.scene = new THREE.Scene();
    const quad = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.RawShaderMaterial({ ...flat, vertexShader: VERTEX, fragmentShader: FRAGMENT, uniforms: u }),
    );
    quad.frustumCulled = false;
    this.scene.add(quad);

    const geometry = new THREE.BufferGeometry();
    this.emberPlace = new THREE.BufferAttribute(new Float32Array(EMBERS * 3), 3);
    this.emberLook = new THREE.BufferAttribute(new Float32Array(EMBERS * 3), 3);
    geometry.setAttribute('position', this.emberPlace);
    geometry.setAttribute('look', this.emberLook);
    this.emberPoints = new THREE.Points(geometry, new THREE.RawShaderMaterial({
      ...flat, vertexShader: EMBER_VERTEX, fragmentShader: EMBER_FRAGMENT,
      transparent: true, blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    }));
    this.emberPoints.frustumCulled = false;
    this.emberPoints.renderOrder = 1;
    this.emberPoints.visible = false;
    this.scene.add(this.emberPoints);
    this.embers = [];

    this.resize();
  }

  resize() {
    this.width = this.el.parentElement.clientWidth || innerWidth;
    this.height = this.el.parentElement.clientHeight || innerHeight;
    this.ratio = Math.min(devicePixelRatio || 1, 2);
    this.renderer.setPixelRatio(this.ratio);
    this.renderer.setSize(this.width, this.height, false);
    const long = Math.max(this.width, this.height);
    this.uniforms.uWindow.value.set(this.width / long, this.height / long);
    if (this.sheet) this.sheet.end = null;
  }

  async load(src) {
    if (this.textures.has(src)) return;
    const { THREE } = this;
    const img = await loadImage(src);
    this.aspect ??= img.naturalWidth / img.naturalHeight;
    // decode away from the main thread where possible
    const image = await createImageBitmap(img).catch(() => img);
    await this.quiet;
    const texture = new THREE.Texture(image);
    texture.colorSpace = THREE.NoColorSpace;   // keep the file's own values, see FRAGMENT
    texture.flipY = false;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.needsUpdate = true;
    this.renderer.initTexture(texture);
    this.textures.set(src, texture);
  }

  has(src) { return this.textures.has(src); }

  free(src) {
    const texture = this.textures.get(src);
    if (!texture) return;
    this.textures.delete(src);
    for (const u of Object.values(this.uniforms)) if (u.value === texture) u.value = this.blank;
    texture.dispose();
    texture.image.close?.();
  }

  show() { this.el.classList.add('ready'); }

  // ---- the burning sheet

  // at is where the torch touches, in picture coordinates
  startBurn(src, at, view) {
    const p = { x: at.x * this.aspect, y: at.y };
    this.sheet = { src, origin: p, seed: Math.floor(Math.random() * 1e6) + 1, holes: [], end: null };
    this.uniforms.uSeed.value = this.sheet.seed;
    this.uniforms.uOrigin.value.set(p.x, p.y);
    this.measureSheet(view);

    const { farthest, box } = this.sheet;
    const { holes } = this.sheet;
    for (let i = 0; i < 400 && holes.length < HOLES; i++) {
      const h = {
        x: box.x0 + (0.06 + 0.88 * Math.random()) * (box.x1 - box.x0),
        y: box.y0 + (0.06 + 0.88 * Math.random()) * (box.y1 - box.y0),
      };
      const d = Math.hypot(h.x - p.x, h.y - p.y);
      if (d < 0.5 * farthest || d > 0.92 * farthest) continue;
      if (holes.some(o => Math.hypot(h.x - o.x, h.y - o.y) < 0.25 * farthest)) continue;
      h.opens = d - (0.2 + 0.12 * Math.random()) * farthest;
      holes.push(h);
    }
    this.uniforms.uHoles.value.forEach((v, i) => {
      const h = holes[i];
      if (h) v.set(h.x, h.y, h.opens, 0); else v.set(0, 0, 1e3, 0);
    });
    this.sheet.end = null;

    // hold back texture uploads so nothing interrupts the fire
    this.quiet = new Promise(done => { this.endQuiet = done; });
  }

  // Finds how far the fire must travel to clear everything in sight.
  measureSheet(view) {
    const s = this.sheet, a = this.aspect;
    const box = s.box = {
      x0: clamp(view.x - view.w * 0.53, 0, 1) * a, x1: clamp(view.x + view.w * 0.53, 0, 1) * a,
      y0: clamp(view.y - view.h * 0.53, 0, 1), y1: clamp(view.y + view.h * 0.53, 0, 1),
    };
    s.farthest = Math.hypot(
      Math.max(s.origin.x - box.x0, box.x1 - s.origin.x),
      Math.max(s.origin.y - box.y0, box.y1 - s.origin.y));
    // finer detail on narrow screens
    s.unit = clamp(Math.sqrt((box.x1 - box.x0) / 1.7), 0.45, 1);
    let end = 0;
    for (let i = 0; i <= 64; i++) for (let j = 0; j <= 64; j++) {
      end = Math.max(end, this.field(
        box.x0 + (box.x1 - box.x0) * i / 64, box.y0 + (box.y1 - box.y0) * j / 64));
    }
    s.end = end + 0.16 * s.unit;   // room for the shadow to clear too
  }

  // the same burn field as the shader
  field(x, y) {
    const { origin, seed, unit, holes } = this.sheet;
    const d = Math.hypot(x - origin.x, y - origin.y);
    const n = fbm(x * 4 / unit, y * 4 / unit, seed, NOISE_OCTAVES);
    let f = d + 0.25 * unit * n * (0.12 + 0.88 * smooth(0, 0.35 * unit, d));
    for (const o of holes) {
      const h = Math.hypot(x - o.x, y - o.y);
      f = Math.min(f, o.opens + 1.1 * h + 0.21 * unit * n * smooth(0, 0.2 * unit, h));
    }
    return f;
  }

  endBurn() {
    this.uniforms.uBurning.value = false;
    this.free(this.sheet.src);
    this.sheet = null;
    this.endQuiet();
    this.quiet = null;
  }

  spawnEmber() {
    const { origin, farthest, box, unit } = this.sheet;
    const threshold = this.uniforms.uThreshold.value;
    for (let tries = 0; tries < 8; tries++) {
      const angle = Math.random() * Math.PI * 2, dx = Math.cos(angle), dy = Math.sin(angle);
      for (let r = 0; r < farthest; r += 0.012 * unit) {
        const x = origin.x + dx * r, y = origin.y + dy * r;
        if (x < box.x0 || x > box.x1 || y < box.y0 || y > box.y1) break;
        if (this.field(x, y) < threshold) continue;
        return {
          x, y, age: 0,
          life: 0.8 + Math.random() * 1.5,
          rise: (0.07 + Math.random() * 0.17) * unit,
          drift: (Math.random() - 0.35) * 0.09 * unit,
          sway: Math.random() * 6.28,
          size: 15 + Math.random() * 20,
        };
      }
    }
    return null;
  }

  moveEmbers(dt, view, time) {
    if (this.sheet && this.uniforms.uThreshold.value > 0) {
      this.owed = Math.min(6, (this.owed || 0) + dt * 48);
      while (this.owed >= 1) {
        this.owed -= 1;
        if (this.embers.length >= EMBERS) continue;
        const ember = this.spawnEmber();
        if (ember) this.embers.push(ember);
      }
    }
    this.embers = this.embers.filter(e => (e.age += dt) < e.life);
    const place = this.emberPlace.array, look = this.emberLook.array;
    this.embers.forEach((e, i) => {
      const t = e.age / e.life;
      e.y -= e.rise * dt * (0.4 + 1.2 * Math.min(1, t * 3));
      e.x += (e.drift + 0.05 * Math.sin(e.sway + e.age * 5)) * dt;
      place[i * 3] = ((e.x / this.aspect - view.x) / view.w) * 2;
      place[i * 3 + 1] = -((e.y - view.y) / view.h) * 2;
      look[i * 3] = e.size * (1 - 0.5 * t) * this.ratio;
      look[i * 3 + 1] = Math.min(1, t * 8) * (1 - t * t) * (0.8 + 0.2 * Math.sin(time * 19 + e.sway * 9));
      look[i * 3 + 2] = 1 - 0.6 * t;
    });
    this.emberPlace.needsUpdate = this.emberLook.needsUpdate = true;
    this.emberPoints.geometry.setDrawRange(0, this.embers.length);
    this.emberPoints.visible = this.embers.length > 0;
  }

  // ---- drawing

  render({ layers, view, mist, burn, dt, time }) {
    const u = this.uniforms;
    let used = layers.filter(l => l.weight > 0 && this.textures.has(l.src))
      .sort((a, b) => b.weight - a.weight).slice(0, SLOTS);
    const sum = used.reduce((n, l) => n + l.weight, 0) || 1;
    for (let i = 0; i < SLOTS; i++) {
      u[`uTex${i}`].value = used[i] ? this.textures.get(used[i].src) : this.blank;
      u.uWeights.value.setComponent(i, used[i] ? used[i].weight / sum : 0);
    }
    u.uView.value.set(view.x, view.y, view.w, view.h);
    u.uAspect.value = this.aspect;
    u.uTime.value = time % 1000;

    u.uBurning.value = !!(burn != null && this.sheet);
    if (u.uBurning.value) {
      if (this.sheet.end == null) this.measureSheet(view);
      const { unit, end, src } = this.sheet;
      // slow to catch, then faster and faster
      const eased = 0.14 * burn + 0.86 * burn ** 2.1;
      u.uSheet.value = this.textures.get(src);
      u.uUnit.value = unit;
      u.uGrow.value = 0.25 + 0.75 * smooth(0, 0.45, burn);
      u.uThreshold.value = -0.04 * unit + (end + 0.04 * unit) * eased;
    }
    if (this.sheet || this.embers.length) this.moveEmbers(dt, view, time);

    u.uCover.value = mist ? mist.cover : 0;
    if (mist) {
      u.uTravel.value = mist.travel;
      u.uMistLight.value.fromArray(mist.light);
      u.uMistShade.value.fromArray(mist.shade);
    }
    this.renderer.render(this.scene, this.camera);
    return this.embers.length > 0;   // still moving
  }
}
