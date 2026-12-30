// The stage draws a 360 picture around the visitor, with moving models inside it, and
// optionally the burning sheet on top.
//
// Each frame: 1. the picture and its models are drawn into a buffer (twice while the
// sci-fi sheet is burning, once for each world), 2. the buffers go to the screen through
// the burn, or a blend of the two places while travelling between them.

const EMBERS = 60;
const HOLES = 4;
const SLOTS = 4;
const TAU = Math.PI * 2;

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// ---------------------------------------------------------------- loading

async function fetchBitmap(src) {
  for (let attempt = 0; ; attempt++) {
    try {
      const reply = await fetch(src);
      if (!reply.ok) throw new Error(`${src}: ${reply.status}`);
      return await createImageBitmap(await reply.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
    } catch (error) {
      if (attempt >= 4) throw error;
      await new Promise(r => setTimeout(r, 500 * 2 ** attempt));
    }
  }
}

function pixelsOf(bitmap) {
  const c = document.createElement('canvas');
  c.width = bitmap.width; c.height = bitmap.height;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(bitmap, 0, 0);
  return g.getImageData(0, 0, c.width, c.height).data;
}

export async function createStage(container) {
  try {
    const probe = document.createElement('canvas').getContext('webgl2');
    if (!probe) throw new Error('no WebGL 2');
    probe.getExtension('WEBGL_lose_context')?.loseContext();
    const [THREE, loader] = await Promise.race([
      Promise.all([import('three'), import('three/addons/loaders/GLTFLoader.js')]),
      new Promise((_, no) => setTimeout(() => no(new Error('three.js timed out')), 15000)),
    ]);
    return new Stage(container, THREE, loader.GLTFLoader);
  } catch (error) {
    console.warn(error);
    return null;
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

// Looks up a direction in a 360 picture whose centre faces uFacing.
const AROUND = /* glsl */`
uniform float uFacing;
vec2 around(vec3 d) {
  return vec2(fract(0.5 - (atan(-d.z, d.x) - uFacing) / 6.28318531), 0.5 - asin(clamp(d.y, -1.0, 1.0)) / 3.14159265);
}`;

// The picture. It works directly on the file's own sRGB values, so an untouched picture
// reaches the screen exactly as it was saved.
const PICTURE = /* glsl */`
precision highp float;
precision highp int;
in vec2 vScreen;
out vec4 outColour;
uniform sampler2D uTex0, uTex1, uTex2, uTex3, uTouch;
uniform vec4 uWeights;
uniform mat3 uTurn;
uniform vec2 uReach, uPixel;
uniform float uTime, uWater, uWaterToo, uWaterSize;
uniform float uGlow[10];
uniform bool uGlowing, uMoving, uOpen;      // open: in space, with uBehind showing the stars
uniform vec4 uGlobe;
uniform vec3 uEye;           // where the visitor is, from the point the picture was taken
uniform sampler2D uFar, uBehind;
uniform int uSteps;
${AROUND}
${NOISE}
float wallAt(vec3 p) { return exp2(textureLod(uFar, around(normalize(p)), 0.0).r); }
// Away from that point, walks along the line of sight until it meets the scene, using the
// distance map. This is what makes near things slide past far ones. The last number is 1
// where there is nothing but sky.
vec4 meet(vec3 d) {
  float eye = length(uEye), reach = eye * 14.0, t0 = 0.0, w0 = 0.0;
  bool hidden = false;       // passing behind something near, where the picture shows nothing
  for (int i = 1; i <= uSteps; i++) {
    float k = float(i) / float(uSteps), t1 = reach * k * k;
    vec3 p = uEye + d * t1;
    float far = length(p), wall = wallAt(p);
    if (uOpen && wall > 1600.0) { hidden = false; t0 = t1; w0 = wall; continue; }
    if (far > wall) {
      if (!hidden) {
        float a = t0, b = t1;
        for (int j = 0; j < 8; j++) { float m = 0.5 * (a + b); vec3 q = uEye + d * m; if (length(q) > wallAt(q)) b = m; else a = m; }
        // a real surface carries on just before this point; the edge of something nearer doesn't
        vec3 q = uEye + d * b, n = normalize(q);
        float slip = length(q) * 0.0062 / max(0.06, length(cross(n, d)));
        if (wallAt(q - d * min(slip, b)) < wallAt(q) * 1.13 && length(q) < wallAt(q) * 1.1) return vec4(n, 0.0);
        hidden = true;
      } else if (wall > w0 * 1.12 && !uOpen) {
        // out from behind it: fill in with what is just past its edge
        float a = t0, b = t1, half_ = sqrt(w0 * wall);
        for (int j = 0; j < 7; j++) { float m = 0.5 * (a + b); if (wallAt(uEye + d * m) > half_) b = m; else a = m; }
        return vec4(normalize(uEye + d * (b + (b - a) * 2.0)), 0.0);
      }
    } else hidden = false;
    t0 = t1; w0 = wall;
  }
  if (uOpen) {               // nothing small in the way, so it's the planet or the stars
    float b = dot(uGlobe.xyz - uEye, d), c = dot(uGlobe.xyz - uEye, uGlobe.xyz - uEye) - uGlobe.w * uGlobe.w, h = b * b - c;
    if (b < 0.0 || h < 0.0) return vec4(d, 1.0);
    vec3 n = normalize(uEye + d * (b - sqrt(h))), from = n;
    for (int i = 0; i < 9 && wallAt(n) < 1600.0; i++) n = normalize(n + vec3(-0.018, 0.012, 0.0));
    return vec4(n, 0.0);
  }
  vec3 p = uEye + d * reach;
  for (int i = 0; i < 6; i++) p = uEye + d * max(reach, wallAt(p) - dot(uEye, d));
  return vec4(normalize(p), 0.0);
}
float idAt(vec2 screen) {
  vec3 d = normalize(uTurn * vec3((screen.x * 2.0 - 1.0) * uReach.x, (1.0 - screen.y * 2.0) * uReach.y, -1.0));
  return floor(textureLod(uTouch, around(d), 0.0).r * 255.0 / 20.0 + 0.5);
}
void main() {
  vec3 d = normalize(uTurn * vec3((vScreen.x * 2.0 - 1.0) * uReach.x, (1.0 - vScreen.y * 2.0) * uReach.y, -1.0));
  if (uMoving) {
    vec4 found = meet(d);
    d = found.xyz;
    if (found.w > 0.5) { outColour = vec4(textureLod(uBehind, around(d), 0.0).rgb, 1.0); return; }
  }
  vec2 uv = around(d);
  float id = floor(textureLod(uTouch, uv, 0.0).r * 255.0 / 20.0 + 0.5);
  if (uWater > 0.0 && (abs(id - uWater) < 0.5 || (uWaterToo > 0.0 && abs(id - uWaterToo) < 0.5))) {       // slow ripples, finer towards the horizon
    float away = 1.0 / max(0.06, -d.y);
    vec2 q = vec2(d.x, d.z) * away * uWaterSize;
    float a = noise(q * 2.1 + uTime * vec2(0.23, 0.11), 7u) - noise(q * 3.3 - uTime * vec2(0.17, 0.26), 19u);
    float b = noise(q * 2.4 + uTime * vec2(-0.15, 0.2) + 9.0, 23u) - 0.5;
    uv += vec2(a, b) * 0.0032 * smoothstep(0.02, 0.35, -d.y) + vec2(0.0, a) * 0.0008;
  }
  vec3 c = textureLod(uTex0, uv, 0.0).rgb * uWeights.x;
  if (uWeights.y > 0.0) c += textureLod(uTex1, uv, 0.0).rgb * uWeights.y;
  if (uWeights.z > 0.0) c += textureLod(uTex2, uv, 0.0).rgb * uWeights.z;
  if (uWeights.w > 0.0) c += textureLod(uTex3, uv, 0.0).rgb * uWeights.w;

  // touchable things: a gold wash inside, a brighter line around the outline
  if (!uGlowing) { outColour = vec4(c, 1.0); return; }
  float inside = id > 0.5 && id < 9.5 ? uGlow[int(id)] : 0.0;
  float edge = 0.0, halo = 0.0;
  for (int i = 0; i < 12; i++) {
    float t = float(i) * 0.5236;
    vec2 o = vec2(cos(t), sin(t)) * uPixel;
    float n = idAt(vScreen + o * 2.0), m = idAt(vScreen + o * (5.0 + 4.0 * float(i % 3)));
    float gn = n > 0.5 && n < 9.5 ? uGlow[int(n)] : 0.0, gm = m > 0.5 && m < 9.5 ? uGlow[int(m)] : 0.0;
    if (abs(n - id) > 0.5) edge = max(edge, max(gn, inside));
    if (abs(m - id) > 0.5) halo += gm / 12.0;
  }
  float grey = dot(c, vec3(0.3, 0.59, 0.11));
  c = mix(c, vec3(1.0, 0.80, 0.36) * (0.34 + 0.86 * grey), inside * 0.52);
  c += vec3(1.0, 0.72, 0.25) * halo * 0.55;
  c = mix(c, vec3(1.0, 0.86, 0.45), edge * 0.85);
  outColour = vec4(c, 1.0);
}`;

// The way to the screen.
const FINISH = /* glsl */`
precision highp float;
precision highp int;
in vec2 vScreen;
out vec4 outColour;
uniform sampler2D uWorld, uSheet;
uniform vec2 uWindow;      // window shape, longest side 1
uniform float uAspect, uTime;
uniform bool uBurning;
uniform vec2 uOrigin;
uniform vec4 uHoles[${HOLES}];
uniform float uThreshold, uUnit, uGrow;
uniform uint uSeed;
uniform float uBlend, uRush;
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

vec3 rushing(sampler2D picture, vec2 uv) {
  if (uRush <= 0.0) return texture(picture, uv).rgb;
  vec2 out_ = uv - 0.5;
  float shake = hash(ivec2(gl_FragCoord.xy), 5u) - 0.5, spread = uRush * dot(out_, out_) * 0.42;
  vec3 sum = vec3(0.0);
  for (int i = 0; i < 9; i++) sum += texture(picture, uv - out_ * spread * (float(i) + shake) / 8.0).rgb;
  return sum / 9.0;
}

void main() {
  vec2 uv = vec2(vScreen.x, 1.0 - vScreen.y);
  vec3 colour = rushing(uWorld, uv);
  if (uBurning) colour = burn(colour, texture(uSheet, uv).rgb, vScreen * vec2(uAspect, 1.0));
  else if (uBlend > 0.0) colour = mix(colour, rushing(uSheet, uv), uBlend);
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

// ---------------------------------------------------------------- models

const MODEL_VERTEX = /* glsl */`
out vec3 vPlace, vNormal;
void main() {
  vec4 p = modelMatrix * vec4(position, 1.0);
  vPlace = p.xyz;
  vNormal = mat3(modelMatrix) * normal;
  gl_Position = projectionMatrix * viewMatrix * p;
}`;

// Hides a model wherever the picture has something nearer. The camera is the origin.
export const HIDDEN = /* glsl */`
uniform sampler2D uDistance;
${AROUND}
bool behind(vec3 p, float slack) {
  float far = length(p);
  vec2 q = textureLod(uDistance, around(p / far), 0.0).rg * 255.0;
  float wall = exp2((q.x * 256.0 + q.y) / 65535.0 * 30.0 - 14.0);
  return far > wall * (1.0 + slack);
}`;

const MODEL_FRAGMENT = /* glsl */`
precision highp float;
in vec3 vPlace, vNormal;
out vec4 outColour;
uniform vec3 uBase, uShine, uSun, uSunColour, uSky, uGround, uHaze;
uniform float uMetal, uRough, uHazeFrom, uHazeTo, uHazeMost, uHot, uBright;
${HIDDEN}
void main() {
  if (behind(vPlace, 0.02)) discard;
  vec3 v = normalize(-vPlace), n = normalize(vNormal);
  if (!gl_FrontFacing) n = -n;
  float up = n.y * 0.5 + 0.5, sun = max(0.0, dot(n, uSun));
  vec3 light = mix(uGround, uSky, up) + uSunColour * sun;
  vec3 r = reflect(-v, n);
  float spark = pow(max(0.0, dot(r, uSun)), mix(90.0, 6.0, uRough));
  vec3 c = uBase * light * (1.0 - 0.55 * uMetal);
  c += mix(vec3(0.04), uBase, uMetal) * (mix(uGround, uSky, r.y * 0.5 + 0.5) * (uMetal * 0.95 + 0.25 * pow(1.0 - max(0.0, dot(n, v)), 4.0)) + uSunColour * spark * (1.0 - uRough) * 1.6);
  c = c * uBright + uShine;
  c += vec3(1.0, 0.62, 0.12) * uHot * (0.35 + 0.9 * pow(1.0 - max(0.0, dot(n, v)), 1.5));
  float far = length(vPlace);
  c = mix(c, uHaze, uHazeMost * pow(clamp((far - uHazeFrom) / (uHazeTo - uHazeFrom), 0.0, 1.0), 0.6));
  c = c / (1.0 + 0.22 * dot(c, vec3(0.3, 0.6, 0.1)));             // soft shoulder, close to the renders
  outColour = vec4(pow(clamp(c, 0.0, 1.0), vec3(1.0 / 2.2)), 1.0);
}`;

const SHADOW_FRAGMENT = /* glsl */`
precision highp float;
in vec3 vPlace, vNormal;
in vec2 vAt;
out vec4 outColour;
uniform float uDark;
${HIDDEN}
void main() {
  if (behind(vPlace, 0.05)) discard;
  float r = length(vAt);
  outColour = vec4(0.05, 0.035, 0.03, uDark * pow(max(0.0, 1.0 - r), 1.4));
}`;

// ---------------------------------------------------------------- the stage

class Stage {
  constructor(container, THREE, GLTFLoader) {
    this.THREE = THREE;
    this.renderer = new THREE.WebGLRenderer({ antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance' });
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.renderer.autoClear = false;
    this.el = this.renderer.domElement;
    this.el.className = 'pictures';
    this.el.setAttribute('aria-hidden', 'true');
    container.prepend(this.el);
    this.small = Math.min(screen.width, screen.height) < 700 || this.renderer.capabilities.maxTextureSize < 8192;
    this.pictures = new Map();
    this.large = new Map();
    this.maps = new Map();       // name -> { distance, touch, ids, w, h }
    this.blank = new THREE.DataTexture(new Uint8Array([13, 20, 24, 255]), 1, 1);
    this.blank.needsUpdate = true;
    this.none = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
    this.none.needsUpdate = true;
    const kits = {};
    this.loadModels = name => (kits[name] ??= new Promise((done, fail) => new GLTFLoader().load(`models/${name}.glb`, g => done(g.scene), undefined, fail)));
    this.models = this.loadModels('actors');

    const flat = { depthTest: false, depthWrite: false, glslVersion: THREE.GLSL3 };
    this.lens = new THREE.PerspectiveCamera(60, 1, 0.002, 9000);
    this.flatCamera = new THREE.Camera();
    const quad = material => {
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
      mesh.frustumCulled = false;
      const scene = new THREE.Scene();
      scene.add(mesh);
      return scene;
    };
    const p = this.pictureUniforms = {
      uWeights: { value: new THREE.Vector4(1, 0, 0, 0) }, uTouch: { value: this.none },
      uTurn: { value: new THREE.Matrix3() }, uReach: { value: new THREE.Vector2(1, 1) }, uPixel: { value: new THREE.Vector2() },
      uFacing: { value: 0 }, uTime: { value: 0 }, uWater: { value: 0 }, uWaterToo: { value: 0 }, uWaterSize: { value: 1 }, uGlow: { value: new Array(10).fill(0) },
      uGlowing: { value: false }, uMoving: { value: false }, uEye: { value: new THREE.Vector3() }, uFar: { value: this.none }, uBehind: { value: this.blank }, uOpen: { value: false }, uGlobe: { value: new THREE.Vector4() }, uSteps: { value: this.small ? 34 : 52 },
    };
    for (let i = 0; i < SLOTS; i++) p[`uTex${i}`] = { value: this.blank };
    this.pictureScene = quad(new THREE.RawShaderMaterial({ ...flat, vertexShader: VERTEX, fragmentShader: PICTURE, uniforms: p }));

    const u = this.uniforms = {
      uWorld: { value: null }, uSheet: { value: this.blank },
      uWindow: { value: new THREE.Vector2(1, 1) }, uAspect: { value: 1 }, uTime: { value: 0 },
      uBurning: { value: false }, uOrigin: { value: new THREE.Vector2() },
      uHoles: { value: Array.from({ length: HOLES }, () => new THREE.Vector4()) },
      uThreshold: { value: 0 }, uUnit: { value: 1 }, uGrow: { value: 1 }, uSeed: { value: 1 },
      uBlend: { value: 0 }, uRush: { value: 0 },
    };
    this.finishScene = quad(new THREE.RawShaderMaterial({ ...flat, vertexShader: VERTEX, fragmentShader: FINISH, uniforms: u }));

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
    this.finishScene.add(this.emberPoints);
    this.embers = [];
    this.targets = [0, 1].map(() => new THREE.WebGLRenderTarget(4, 4, { samples: 4, depthBuffer: true, generateMipmaps: false }));
    this.resize();
  }

  resize() {
    const box = this.el.parentElement;
    this.width = box.clientWidth || innerWidth;
    this.height = box.clientHeight || innerHeight;
    this.ratio = Math.min(devicePixelRatio || 1, this.small ? 2 : 1.75);
    this.renderer.setPixelRatio(this.ratio);
    this.renderer.setSize(this.width, this.height, false);
    this.targets.forEach(t => t.setSize(Math.round(this.width * this.ratio), Math.round(this.height * this.ratio)));
    const long = Math.max(this.width, this.height);
    this.uniforms.uWindow.value.set(this.width / long, this.height / long);
    this.aspect = this.width / this.height;
    this.uniforms.uAspect.value = this.aspect;
    this.pictureUniforms.uPixel.value.set(1 / this.width, 1 / this.height);
    if (this.sheet) this.sheet.end = null;
  }

  show() { this.el.classList.add('ready'); }

  // ---- pictures and maps

  // Every picture has a small version that is always kept, and a large one that is only
  // held for the place the visitor is in.
  async loadPicture(name, fine = false) {
    const shelf = fine ? this.large : this.pictures;
    if (shelf.has(name) || (fine && this.small)) return;
    const { THREE } = this;
    const bitmap = await fetchBitmap(`pictures/${name}${fine ? '-large' : ''}.jpg`);
    if (fine && !this.wanted?.has(name)) { bitmap.close(); return; }
    await this.quiet;
    const texture = new THREE.Texture(bitmap);
    texture.colorSpace = THREE.NoColorSpace;
    texture.flipY = false;
    texture.generateMipmaps = false;
    texture.minFilter = texture.magFilter = THREE.LinearFilter;
    texture.wrapS = THREE.RepeatWrapping;
    texture.needsUpdate = true;
    this.renderer.initTexture(texture);
    bitmap.close();
    shelf.set(name, texture);
  }

  hasPicture(name) { return this.pictures.has(name); }

  // Holds the large versions of these pictures and lets go of any others.
  async sharpen(names) {
    this.wanted = new Set(names);
    for (const [name, texture] of this.large) if (!this.wanted.has(name)) { texture.dispose(); this.large.delete(name); }
    for (const name of names) await this.loadPicture(name, true).catch(() => {});
  }

  forget(name) {
    for (const shelf of [this.pictures, this.large]) { shelf.get(name)?.dispose(); shelf.delete(name); }
  }

  // solid: there is a second distance map, in which glass counts as a wall
  async loadMap(name, solid = false) {
    if (this.maps.has(name)) return;
    const { THREE } = this;
    const make = async (file, format, keep) => {
      const bitmap = await fetchBitmap(`maps/${name}-${file}.png`), all = pixelsOf(bitmap), n = bitmap.width * bitmap.height;
      const bytes = new Uint8Array(n * keep);
      for (let i = 0; i < n; i++) for (let k = 0; k < keep; k++) bytes[i * keep + k] = all[i * 4 + k];
      const t = new THREE.DataTexture(bytes, bitmap.width, bitmap.height, format);
      t.wrapS = THREE.RepeatWrapping;
      t.unpackAlignment = 1;
      t.needsUpdate = true;
      bitmap.close();
      return { t, bytes, w: t.image.width, h: t.image.height };
    };
    const [distance, touch, wall] = await Promise.all([make('distance', THREE.RGFormat, 2), make('touch', THREE.RedFormat, 1), solid ? make('far', THREE.RGFormat, 2) : null]), from = (wall ?? distance).bytes;
    // the same distances as plain numbers, smoothed between points, for flying through
    const fine = this.renderer.extensions.has('OES_texture_float_linear'), logs = fine ? new Float32Array(distance.w * distance.h) : new Uint16Array(distance.w * distance.h);
    for (let i = 0; i < logs.length; i++) { const v = (from[i * 2] * 256 + from[i * 2 + 1]) / 65535 * 30 - 14; logs[i] = fine ? v : THREE.DataUtils.toHalfFloat(v); }
    const far = new THREE.DataTexture(logs, distance.w, distance.h, THREE.RedFormat, fine ? THREE.FloatType : THREE.HalfFloatType);
    far.wrapS = THREE.RepeatWrapping;
    far.minFilter = far.magFilter = THREE.LinearFilter;
    far.needsUpdate = true;
    this.maps.set(name, { far, distance: distance.t, touch: touch.t, ids: touch.bytes, w: touch.w, h: touch.h });
  }

  hasMap(name) { return this.maps.has(name); }

  // ---- models

  // How a scene is lit: directions and colours chosen to match its Blender picture.
  makeLight({ facing, sun, sunColour, sky, ground, haze = [0, 0, 0], hazeFrom = 1e6, hazeTo = 2e6, hazeMost = 0, bright = 1 }) {
    const { THREE } = this, v = a => ({ value: new THREE.Vector3(...a) });
    const [az, el] = sun.map(d => d * Math.PI / 180);
    return {
      uFacing: { value: facing * Math.PI / 180 }, uDistance: { value: this.none },
      uSun: v([Math.cos(az) * Math.cos(el), Math.sin(el), -Math.sin(az) * Math.cos(el)]),
      uSunColour: v(sunColour), uSky: v(sky), uGround: v(ground), uHaze: v(haze),
      uHazeFrom: { value: hazeFrom }, uHazeTo: { value: hazeTo }, uHazeMost: { value: hazeMost }, uBright: { value: bright },
    };
  }

  dress(root, light, hot) {
    const { THREE } = this;
    const made = light.made ??= new Map();
    root.traverse(o => {
      if (!o.isMesh) return;
      const m = o.material, key = m.name + (hot ? hot.id : '');
      if (!made.has(key)) {
        const e = m.emissive || new THREE.Color(0), k = m.emissiveIntensity ?? 1;
        made.set(key, new THREE.ShaderMaterial({
          glslVersion: THREE.GLSL3, vertexShader: MODEL_VERTEX, fragmentShader: MODEL_FRAGMENT, side: THREE.DoubleSide,
          uniforms: {
            ...light, uBase: { value: new THREE.Vector3(m.color.r, m.color.g, m.color.b) },
            uShine: { value: new THREE.Vector3(e.r * k, e.g * k, e.b * k) },
            uMetal: { value: m.metalness }, uRough: { value: m.roughness }, uHot: hot ? hot.value : { value: 0 },
          },
        }));
      }
      o.material = made.get(key);
      o.frustumCulled = true;
    });
    return root;
  }

  makeShadow(light, dark = 0.5) {
    const { THREE } = this;
    const mesh = new THREE.Mesh(this.disc ??= new THREE.CircleGeometry(1, 28).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, transparent: true, depthWrite: false, uniforms: { ...light, uDark: { value: dark } },
      vertexShader: MODEL_VERTEX.replace('out vec3 vPlace', 'out vec2 vAt;\nout vec3 vPlace').replace('vPlace = p.xyz;', 'vPlace = p.xyz; vAt = position.xz;'),
      fragmentShader: SHADOW_FRAGMENT,
    }));
    mesh.renderOrder = -1;
    return mesh;
  }

  // ---- the burning sheet

  // at is where the torch touches, as fractions of the window
  startBurn(at) {
    const view = { x: 0.5, y: 0.5, w: 1, h: 1 };
    const p = { x: at.x * this.aspect, y: at.y };
    this.sheet = { origin: p, seed: Math.floor(Math.random() * 1e6) + 1, holes: [], end: null };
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

  // world: { scene, weights: [{ name, weight }], models, glow }
  drawWorld(world, view, target, time) {
    const { THREE } = this, p = this.pictureUniforms, map = this.maps.get(world.map);
    const used = world.layers.filter(l => l.weight > 0 && this.pictures.has(l.name)).sort((a, b) => b.weight - a.weight).slice(0, SLOTS);
    const sum = used.reduce((n, l) => n + l.weight, 0) || 1;
    for (let i = 0; i < SLOTS; i++) {
      p[`uTex${i}`].value = used[i] ? (this.large.get(used[i].name) || this.pictures.get(used[i].name)) : this.blank;
      p.uWeights.value.setComponent(i, used[i] ? used[i].weight / sum : 0);
    }
    const facing = world.facing * Math.PI / 180;
    // turning right takes the compass angle down
    const angle = facing - view.turn, lens = this.lens;
    lens.up.set(0, 1, 0);
    const [ex, ey, ez] = view.eye || [0, 0, 0];
    lens.position.set(ex, ey, ez);
    lens.lookAt(ex + Math.cos(angle) * Math.cos(view.tilt), ey + Math.sin(view.tilt), ez - Math.sin(angle) * Math.cos(view.tilt));
    lens.aspect = this.aspect;
    lens.fov = 2 * Math.atan(view.reach) * 180 / Math.PI;
    lens.near = world.near ?? 0.05;
    lens.far = lens.near * 60000;
    lens.updateProjectionMatrix();
    lens.updateMatrixWorld();
    p.uTurn.value.setFromMatrix4(lens.matrixWorld);
    p.uReach.value.set(view.reach * this.aspect, view.reach);
    p.uFacing.value = facing;
    p.uTime.value = time % 5000;
    p.uTouch.value = map?.touch ?? this.none;
    p.uFar.value = map?.far ?? this.none;
    p.uBehind.value = this.pictures.get(world.behind) ?? this.blank;
    p.uOpen.value = this.pictures.has(world.behind);
    if (world.globe) p.uGlobe.value.fromArray(world.globe);
    p.uEye.value.set(ex, ey, ez);
    p.uMoving.value = !!map && !world.empty && Math.hypot(ex, ey, ez) > 1e-7;
    p.uWater.value = world.water ?? 0;
    p.uWaterToo.value = world.waterToo ?? 0;
    p.uWaterSize.value = world.waterSize ?? 1;
    p.uGlow.value.fill(0);
    if (world.glow) for (const k in world.glow) if (k > 0) p.uGlow.value[k] = world.glow[k];
    p.uGlowing.value = p.uGlow.value.some(g => g > 0);
    this.renderer.setRenderTarget(target);
    this.renderer.clear();
    this.renderer.render(this.pictureScene, this.flatCamera);
    if (world.models && map) {
      world.models.light.uDistance.value = map.distance;
      this.renderer.render(world.models.root, lens);
    }
    this.renderer.setRenderTarget(null);
  }

  // next: another place to blend with this one, { world, view, share }
  render({ world, sheet, view, next, rush = 0, burn, dt, time }) {
    const u = this.uniforms;
    this.drawWorld(world, view, this.targets[0], time);
    u.uWorld.value = this.targets[0].texture;
    u.uTime.value = time % 1000;
    u.uBurning.value = !!(burn != null && this.sheet);
    if (u.uBurning.value) {
      this.drawWorld(sheet, view, this.targets[1], time);
      u.uSheet.value = this.targets[1].texture;
      if (this.sheet.end == null) this.measureSheet({ x: 0.5, y: 0.5, w: 1, h: 1 });
      const { unit, end } = this.sheet;
      // slow to catch, then faster and faster
      const eased = 0.14 * burn + 0.86 * burn ** 2.1;
      u.uUnit.value = unit;
      u.uGrow.value = 0.25 + 0.75 * smooth(0, 0.45, burn);
      u.uThreshold.value = -0.04 * unit + (end + 0.04 * unit) * eased;
    }
    if (this.sheet || this.embers.length) this.moveEmbers(dt, { x: 0.5, y: 0.5, w: 1, h: 1 }, time);
    u.uRush.value = rush;
    // slower computers take fewer, longer steps while flying
    this.slow = view.eye && dt > 0.03 ? (this.slow || 0) + 1 : 0;
    if (this.slow > 6 && this.pictureUniforms.uSteps.value > 24) { this.pictureUniforms.uSteps.value -= 7; this.slow = 0; }
    u.uBlend.value = next && !u.uBurning.value ? next.share : 0;
    if (u.uBlend.value > 0) { this.drawWorld(next.world, next.view, this.targets[1], time); u.uSheet.value = this.targets[1].texture; }
    this.renderer.render(this.finishScene, this.flatCamera);
  }

  // ---- what is under the pointer

  // x and y are fractions of the window
  directionAt(x, y, view, facing) {
    const { THREE } = this, angle = facing * Math.PI / 180 - view.turn;
    const m = new THREE.Matrix4().lookAt(
      new THREE.Vector3(),
      new THREE.Vector3(Math.cos(angle) * Math.cos(view.tilt), Math.sin(view.tilt), -Math.sin(angle) * Math.cos(view.tilt)),
      new THREE.Vector3(0, 1, 0));
    return new THREE.Vector3((x * 2 - 1) * view.reach * this.aspect, (1 - y * 2) * view.reach, -1).normalize().transformDirection(m);
  }

  idAt(name, d, facing) {
    const map = this.maps.get(name);
    if (!map) return 0;
    const u = (((0.5 - (Math.atan2(-d.z, d.x) - facing * Math.PI / 180) / TAU) % 1) + 1) % 1, v = 0.5 - Math.asin(clamp(d.y, -1, 1)) / Math.PI;
    const px = Math.min(map.w - 1, Math.floor(u * map.w)), py = Math.min(map.h - 1, Math.floor(v * map.h));
    return Math.round(map.ids[py * map.w + px] / 20);
  }
}
