/* The globe of photos behind «الأوائل» (TopStudents.tsx): square tiles standing
   on a ball that turns by itself and by hand. As the page scrolls the ball grows
   and opens into a wall of photos that bends around the visitor.

   One idea does both. A tile has a place on the ball, a longitude and a latitude,
   and the ball has a bend: 1 = a ball seen from outside, 0 = a flat wall,
   below 0 = a wall bending towards the visitor. Everything is one instanced draw
   (WebGL 2, no library), so it costs the same with 6 students or 60. */

/** Tiles around the ball, and rows on each side of its middle. */
const COLS = 20;
const ROWS = 4;
const STEP = (Math.PI * 2) / COLS;
/** Half a tile; the rest of the step is the gap. */
const HALF = STEP * 0.43;
/** Squares each tile is cut into, so it bends with the ball. */
const CUTS = 8;
/** How far the wall bends towards the visitor. */
const WALL_BEND = -0.5;
const LABEL_W = 512;
const LABEL_H = 96;

export type GlobeFace = { name: string; url: string };

export type Globe = {
  /** 0 = the ball, 1 = the wall. */
  setOpen(open: number): void;
  /** Screen pixels, 1:1 with the photos in front. */
  drag(dx: number, dy: number): void;
  /** Let go: it goes on at this speed (pixels a second) and slows down. */
  release(vx: number, vy: number): void;
  /** Turns until the photo under this point of the screen is in front. */
  bringUp(x: number, y: number): void;
  /** One photo to the side or up, for the keyboard. */
  step(cols: number, rows: number): void;
  setPaper(css: string): void;
  destroy(): void;
};

const VERTEX = `#version 300 es
precision highp float;
layout(location=0) in vec2 corner;   // -1..1 on the tile
layout(location=1) in vec4 place;    // longitude, latitude, which face, 1 = only on the wall
layout(location=2) in float born;    // when its photo arrived, seconds; < 0 = not yet
uniform vec2 stage;                  // half of it, pixels
uniform float unit, depth, bend, yaw, pitch, middle, now;
out vec2 at;
flat out float face;
out float light, shown;
const float PI = 3.14159265;
void main() {
  float ball = clamp(bend, 0.0, 1.0);
  float lon = mod(place.x - yaw + PI, 2.0 * PI) - PI;
  // Towards the poles the columns meet: tiles keep their width as far as there is room.
  float room = abs(place.y) > 1.1 ? 2.2 : 1.1;
  float wide = mix(1.0, min(1.0 / cos(min(abs(place.y), 1.4)), room), ball);
  float grown = mix(1.0, 1.0 - smoothstep(0.0, 0.5, ball), place.w);
  float age = born < 0.0 ? 0.0 : clamp((now - born) / 0.6, 0.0, 1.0);
  float size = ${HALF.toFixed(6)} * grown * mix(0.8, 1.0, age);
  float a = bend * (lon + corner.x * size * wide);
  float b = bend * (place.y + corner.y * size);
  float p = bend * pitch;
  vec3 s = vec3(sin(a) * cos(b), sin(b), cos(a) * cos(b));
  s = vec3(s.x, s.y * cos(p) - s.z * sin(p), s.y * sin(p) + s.z * cos(p));
  vec3 q = vec3(s.xy, s.z - 1.0) / bend;
  float w = 1.0 - q.z * depth;
  // On the ball: how squarely it faces the visitor; behind the edge = gone.
  float facing = bend > 0.0 ? (s.z * (1.0 + bend / depth) - 1.0) * depth / max(bend, 0.05) : 1.0;
  light = mix(1.0, smoothstep(0.0, 0.75, facing), ball);
  shown = age * smoothstep(0.0, 0.12, facing);
  if (facing <= 0.0 || size <= 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  gl_Position = vec4((q.x * unit) / stage.x, (q.y * unit + middle * w) / stage.y, 0.0, w);
  at = corner;
  face = place.z;
}`;

const FRAGMENT = `#version 300 es
precision highp float;
precision highp sampler2DArray;
in vec2 at;
flat in float face;
in float light, shown;
uniform sampler2DArray photos, names;
uniform vec3 paper;
uniform float naming;
out vec4 color;
void main() {
  // Rounded corners, smooth at any size.
  vec2 d = abs(at) - vec2(0.8);
  float edge = length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - 0.2;
  float soft = max(fwidth(edge), 0.0001);
  float inside = 1.0 - smoothstep(-soft, soft * 0.25, edge);
  vec2 uv = at * vec2(0.5, -0.5) + 0.5;
  vec3 c = texture(photos, vec3(uv, face)).rgb;
  float foot = smoothstep(0.58, 1.0, uv.y);
  c = mix(c, vec3(0.05, 0.03, 0.06), foot * 0.78 * naming);
  // The name's strip: ${(LABEL_H / LABEL_W).toFixed(4)} of the tile's width, just above its lower edge.
  vec2 n = vec2(uv.x, (uv.y - 0.775) / ${(LABEL_H / LABEL_W).toFixed(4)});
  float ink = n.y > 0.0 && n.y < 1.0 ? texture(names, vec3(n, face)).r : 0.0;
  c = mix(c, vec3(1.0), ink * naming);
  c = mix(paper, c, 0.25 + 0.75 * light);
  float alpha = inside * shown;
  color = vec4(c * alpha, alpha);
}`;

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
/** The short way round. */
const turn = (a: number) => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));

type Place = { lon: number; lat: number; face: number; wallOnly: boolean };

/** Who stands where: everybody about equally often, and the same face as far
 *  from itself as the ball allows. The first ones stand in the middle. */
export function arrange(faces: number): Place[] {
  const spots: Omit<Place, "face">[] = [];
  for (let r = -ROWS; r <= ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      spots.push({ lon: turn(c * STEP), lat: r * STEP, wallOnly: Math.abs(r) === ROWS && c % 2 === 1 });
    }
  }
  spots.sort((a, b) => Math.hypot(a.lon, a.lat) - Math.hypot(b.lon, b.lat));
  // Far enough counts as far: from there on whoever was used least comes first.
  const far = STEP * 1.1 * Math.sqrt(faces);
  const used: number[] = Array(faces).fill(0);
  const placed: Place[] = [];
  for (const s of spots) {
    const near: number[] = Array(faces).fill(Infinity);
    for (const p of placed) {
      const d = Math.hypot(turn(p.lon - s.lon), p.lat - s.lat);
      if (d < near[p.face]) near[p.face] = d;
    }
    let best = 0;
    const score = (f: number) => Math.min(near[f], far) - used[f] * STEP * 0.5;
    for (let f = 1; f < faces; f++) if (score(f) > score(best) + 1e-6) best = f;
    used[best]++;
    placed.push({ ...s, face: best });
  }
  return placed;
}

function program(gl: WebGL2RenderingContext) {
  const p = gl.createProgram()!;
  for (const [type, source] of [
    [gl.VERTEX_SHADER, VERTEX],
    [gl.FRAGMENT_SHADER, FRAGMENT],
  ] as const) {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, source);
    gl.compileShader(s);
    gl.attachShader(p, s);
    gl.deleteShader(s);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || "globe shader");
  return p;
}

/** The name in white, as large as it fits, cut with dots when it never does. */
function writeName(ctx: CanvasRenderingContext2D, name: string) {
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, LABEL_W, LABEL_H);
  ctx.fillStyle = "#fff";
  ctx.direction = "rtl";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const max = LABEL_W - 48;
  let size = 46;
  const font = () => (ctx.font = `700 ${size}px "Noto Kufi Arabic", sans-serif`);
  font();
  while (size > 28 && ctx.measureText(name).width > max) {
    size -= 2;
    font();
  }
  let text = name;
  while (text.length > 1 && ctx.measureText(text).width > max) text = `${text.replace(/…$/, "").slice(0, -1).trimEnd()}…`;
  ctx.fillText(text, LABEL_W / 2, LABEL_H / 2);
}

/** Fills `host` with the globe. null: this device cannot draw it; `onLost`: it
 *  no longer can (the system took the graphics memory back). */
export function createGlobe(host: HTMLElement, faces: GlobeFace[], onLost: () => void): Globe | null {
  // A canvas of its own every time: one that was given up cannot be drawn on again.
  const canvas = document.createElement("canvas");
  canvas.style.cssText = "display:block;width:100%;height:100%";
  const gl = canvas.getContext("webgl2", { alpha: true, antialias: true, premultipliedAlpha: true });
  if (!gl) return null;
  let prog: WebGLProgram;
  try {
    prog = program(gl);
  } catch {
    return null;
  }
  const uniform = Object.fromEntries(
    ["stage", "unit", "depth", "bend", "yaw", "pitch", "middle", "now", "photos", "names", "paper", "naming"].map((n) => [
      n,
      gl.getUniformLocation(prog, n),
    ]),
  );
  gl.useProgram(prog);
  host.appendChild(canvas);

  // One tile, cut into small squares.
  const corners: number[] = [];
  const cell = (x: number, y: number) => corners.push((x / CUTS) * 2 - 1, (y / CUTS) * 2 - 1);
  for (let y = 0; y < CUTS; y++)
    for (let x = 0; x < CUTS; x++) for (const [i, j] of [[0, 0], [1, 0], [0, 1], [0, 1], [1, 0], [1, 1]]) cell(x + i, y + j);
  const attribute = (index: number, size: number, data: Float32Array<ArrayBuffer>, each: number) => {
    const b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, data, each ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW);
    gl.enableVertexAttribArray(index);
    gl.vertexAttribPointer(index, size, gl.FLOAT, false, 0, 0);
    gl.vertexAttribDivisor(index, each);
    return b;
  };
  const places = arrange(faces.length);
  const born = new Float32Array(places.length).fill(-1);
  attribute(0, 2, new Float32Array(corners), 0);
  attribute(1, 4, new Float32Array(places.flatMap((p) => [p.lon, p.lat, p.face, p.wallOnly ? 1 : 0])), 1);
  const bornBuffer = attribute(2, 1, born, 1);

  // Photos and names: one layer each. Phones have smaller tiles and less memory.
  const side = Math.min(window.innerWidth, window.innerHeight) < 700 || faces.length > 40 ? 384 : 512;
  const sharp = gl.getExtension("EXT_texture_filter_anisotropic");
  const layers = (unit: number, format: number, w: number, h: number) => {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, gl.createTexture());
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, Math.floor(Math.log2(Math.max(w, h))) + 1, format, w, h, faces.length);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (sharp) gl.texParameterf(gl.TEXTURE_2D_ARRAY, sharp.TEXTURE_MAX_ANISOTROPY_EXT, 4);
  };
  layers(0, gl.RGBA8, side, side);
  layers(1, gl.R8, LABEL_W, LABEL_H);
  gl.uniform1i(uniform.photos, 0);
  gl.uniform1i(uniform.names, 1);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  const start = performance.now();
  const seconds = () => (performance.now() - start) / 1000;
  const stop = new AbortController();
  canvas.addEventListener("webglcontextlost", () => !stop.signal.aborted && onLost());
  let stale = false; // photos arrived since their small copies were made

  const pen = document.createElement("canvas");
  pen.width = LABEL_W;
  pen.height = LABEL_H;
  const ctx = pen.getContext("2d", { willReadFrequently: true })!;
  // The platform's font first: a name drawn before it is in would stay in another one.
  const fonts = document.fonts?.load('700 40px "Noto Kufi Arabic"', "ع").catch(() => null) ?? Promise.resolve(null);
  void Promise.race([fonts, new Promise((r) => setTimeout(r, 2000))]).then(() => {
    if (stop.signal.aborted) return;
    gl.activeTexture(gl.TEXTURE1);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    faces.forEach((f, i) => {
      writeName(ctx, f.name);
      gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, LABEL_W, LABEL_H, 1, gl.RED, gl.UNSIGNED_BYTE, pen);
    });
    gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
    wake();
  });

  async function load(i: number) {
    const res = await fetch(faces[i].url, { signal: stop.signal });
    if (!res.ok) throw new Error(String(res.status));
    const picture = await createImageBitmap(await res.blob(), { resizeWidth: side, resizeHeight: side, resizeQuality: "high" });
    if (stop.signal.aborted) return picture.close();
    gl!.activeTexture(gl!.TEXTURE0);
    gl!.texSubImage3D(gl!.TEXTURE_2D_ARRAY, 0, 0, 0, i, side, side, 1, gl!.RGBA, gl!.UNSIGNED_BYTE, picture);
    picture.close();
    stale = true;
    const at = seconds();
    // Not all at once: from the front of the ball outwards.
    places.forEach((p, n) => {
      if (p.face === i) born[n] = at + (n / places.length) * 0.5;
    });
    gl!.bindBuffer(gl!.ARRAY_BUFFER, bornBuffer);
    gl!.bufferSubData(gl!.ARRAY_BUFFER, 0, born);
    wake();
  }
  // Six at a time; a photo that fails leaves its places empty.
  const queue = faces.map((_, i) => i);
  for (let n = 0; n < 6; n++) {
    void (async () => {
      for (let i = queue.shift(); i != null && !stop.signal.aborted; i = queue.shift()) await load(i).catch(() => null);
    })();
  }

  // ── movement ──────────────────────────────────────────────────────────────
  let open = 0;
  let wanted = 0;
  let yaw = 0;
  let pitch = 0;
  let vx = 0;
  let vy = 0;
  let held = false;
  /** Where it is being turned to (a tap, the keyboard). */
  let goal: { yaw: number; pitch: number } | null = null;
  let width = 0;
  let height = 0;
  let frame = 0;
  let last = 0;
  let seen = false;

  /** Everything that depends on how far it has opened. */
  function shape() {
    const e = open * open * (3 - 2 * open);
    let bend = mix(1, WALL_BEND, Math.pow(e, 0.85));
    if (Math.abs(bend) < 0.02) bend = bend < 0 ? -0.02 : 0.02;
    const depth = mix(0.4, 0.34, e);
    const radius = Math.min(width * 0.45, height * 0.36);
    const tile = clamp(Math.min(width / 2.3, height / 2.7), 130, 340);
    const unit = Math.exp(mix(Math.log(radius * Math.sqrt(1 + 2 * depth)), Math.log(tile / STEP), e));
    // The ball leaves room for the heading above it; on a tall screen it has room enough.
    const middle = -mix(height * (radius < height * 0.3 ? 0.03 : 0.09), 0, e);
    // On the wall the last row stops at the stage's edge; the ball tilts up to its caps.
    const rows = Math.max(0, (ROWS + 0.5) * STEP - (height / 2 / unit) * 0.92);
    return { e, bend, depth, unit, middle, maxPitch: mix(0.7, Math.min(rows, 0.9), e) };
  }

  function draw(t: number) {
    frame = 0;
    const dt = Math.min(0.05, last ? (t - last) / 1000 : 0.016);
    last = t;
    // The wheel scrolls in jumps; the ball opens smoothly.
    open += (wanted - open) * (1 - Math.exp(-dt * 9));
    if (Math.abs(wanted - open) < 0.0005) open = wanted;
    const s = shape();
    if (goal) {
      const near = 1 - Math.exp(-dt * 7);
      yaw += turn(goal.yaw - yaw) * near;
      pitch += (goal.pitch - pitch) * near;
      if (Math.abs(turn(goal.yaw - yaw)) + Math.abs(goal.pitch - pitch) < 0.0005) goal = null;
    } else if (!held) {
      // By itself only as a ball: on the wall the names are being read.
      yaw += (vx + 0.13 * (1 - s.e)) * dt;
      pitch += vy * dt;
      const slow = Math.exp(-dt * 2.6);
      vx *= slow;
      vy *= slow;
    }
    pitch = clamp(pitch, -s.maxPitch, s.maxPitch);
    yaw = turn(yaw);

    if (stale) {
      stale = false;
      gl!.activeTexture(gl!.TEXTURE0);
      gl!.generateMipmap(gl!.TEXTURE_2D_ARRAY);
    }
    gl!.viewport(0, 0, canvas.width, canvas.height);
    gl!.clearColor(0, 0, 0, 0);
    gl!.clear(gl!.COLOR_BUFFER_BIT);
    gl!.uniform2f(uniform.stage, width / 2, height / 2);
    gl!.uniform1f(uniform.unit, s.unit);
    gl!.uniform1f(uniform.depth, s.depth);
    gl!.uniform1f(uniform.bend, s.bend);
    gl!.uniform1f(uniform.yaw, yaw);
    gl!.uniform1f(uniform.pitch, pitch);
    gl!.uniform1f(uniform.middle, s.middle);
    gl!.uniform1f(uniform.now, seconds());
    gl!.uniform1f(uniform.naming, clamp((s.unit * STEP - 90) / 60, 0, 1));
    gl!.drawArraysInstanced(gl!.TRIANGLES, 0, corners.length / 2, places.length);
    // The wall at rest costs nothing: it is drawn again when something moves.
    const moving = goal || held || open !== wanted || s.e < 0.999 || Math.abs(vx) + Math.abs(vy) > 0.001 || seconds() < lastBorn() + 1;
    if (moving) wake();
    else last = 0;
  }
  const lastBorn = () => born.reduce((a, b) => Math.max(a, b), 0);

  function wake() {
    if (!frame && seen && width && !stop.signal.aborted) frame = requestAnimationFrame(draw);
  }

  const eye = new IntersectionObserver(([entry]) => {
    seen = entry.isIntersecting;
    last = 0;
    if (seen) wake();
  });
  eye.observe(canvas);
  const ruler = new ResizeObserver(() => {
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    const dots = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * dots);
    canvas.height = Math.round(height * dots);
    if (width && seen) {
      // Drawn at once: a resized canvas is empty until then.
      cancelAnimationFrame(frame);
      draw(performance.now());
    }
  });
  ruler.observe(canvas);

  /** The page is zoomed on large screens (index.css): pointers are not in the canvas's own pixels. */
  const own = () => width / (canvas.getBoundingClientRect().width || 1);

  /** The tile in front whose middle is nearest to a point of the screen. */
  function nearest(clientX: number, clientY: number): Place | null {
    const box = canvas.getBoundingClientRect();
    const x = (clientX - box.left) * own();
    const y = (clientY - box.top) * own();
    const s = shape();
    let best: Place | null = null;
    let least = (s.unit * STEP * 0.6) ** 2;
    for (const p of places) {
      if (p.wallOnly && s.bend > 0.5) continue;
      const a = s.bend * turn(p.lon - yaw);
      const b = s.bend * p.lat;
      const c = s.bend * pitch;
      const z0 = Math.cos(a) * Math.cos(b);
      const z = Math.sin(b) * Math.sin(c) + z0 * Math.cos(c);
      const w = 1 - ((z - 1) / s.bend) * s.depth;
      if (w <= 0 || (s.bend > 0 && z * (1 + s.bend / s.depth) < 1)) continue;
      const px = width / 2 + ((Math.sin(a) * Math.cos(b)) / s.bend) * (s.unit / w);
      const py = height / 2 - (((Math.sin(b) * Math.cos(c) - z0 * Math.sin(c)) / s.bend) * (s.unit / w) + s.middle);
      const d = (px - x) ** 2 + (py - y) ** 2;
      if (d < least) {
        least = d;
        best = p;
      }
    }
    return best;
  }

  return {
    setOpen(o) {
      if (o === wanted) return;
      wanted = o;
      wake();
    },
    drag(dx, dy) {
      const unit = shape().unit / own();
      held = true;
      goal = null;
      yaw -= dx / unit;
      pitch += dy / unit;
      wake();
    },
    release(px, py) {
      const unit = shape().unit / own();
      held = false;
      vx = clamp(-px / unit, -4, 4);
      vy = clamp(py / unit, -4, 4);
      wake();
    },
    bringUp(x, y) {
      const p = nearest(x, y);
      if (!p) return;
      vx = vy = 0;
      goal = { yaw: p.lon, pitch: clamp(p.lat, -shape().maxPitch, shape().maxPitch) };
      wake();
    },
    step(cols, rows) {
      const from = goal ?? { yaw, pitch };
      const max = shape().maxPitch;
      vx = vy = 0;
      goal = {
        yaw: (Math.round(from.yaw / STEP) + cols) * STEP,
        pitch: clamp((Math.round(from.pitch / STEP) + rows) * STEP, -max, max),
      };
      wake();
    },
    setPaper(css) {
      ctx.fillStyle = css;
      ctx.fillRect(0, 0, 1, 1);
      const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
      gl.uniform3f(uniform.paper, r / 255, g / 255, b / 255);
      wake();
    },
    destroy() {
      stop.abort();
      cancelAnimationFrame(frame);
      eye.disconnect();
      ruler.disconnect();
      gl.getExtension("WEBGL_lose_context")?.loseContext();
      canvas.remove();
    },
  };
}
