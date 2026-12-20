// 3D particle shapes drawn behind the page. Each [data-shape] element is a slot: its particles
// gather into the shape as the slot scrolls into view, turn with the pointer and burst when tapped.

const rnd = () => Math.random() * 2 - 1;
const smooth = (x) => { const v = Math.max(0, Math.min(1, x)); return v * v * (3 - 2 * v); };
const onSphere = (r) => {
  const z = rnd(), a = Math.random() * 6.2832, s = Math.sqrt(1 - z * z);
  return [r * s * Math.cos(a), r * s * Math.sin(a), r * z];
};
const move = ([x, y, z], dx, dy = 0, dz = 0) => [x + dx, y + dy, z + dz];

// Each shape returns [point, colour name] for particle number u in 0..1. Units are about -1..1, y up.
const CLOUD = [[-0.5, -0.1, 0.36], [0, 0.14, 0.5], [0.5, -0.04, 0.4], [0.16, -0.22, 0.36], [-0.22, -0.2, 0.32]];
const SHAPES = {
  // A ring of drifting smoke around the window.
  ring(u) {
    const a = u * 6.2832, r = 1.12 + rnd() * 0.13;
    return [[Math.cos(a) * r, rnd() * 0.16 + Math.sin(a * 2) * 0.1, Math.sin(a) * r], u * 97 % 1 < 0.3 ? 'sun' : 'blue'];
  },
  house(u) {
    const w = 0.62, d = 0.5, top = 0.12, floor = -0.72;
    if (u < 0.36) { // walls
      const y = floor + Math.random() * (top - floor), side = Math.random() < 0.5 ? -1 : 1;
      return [Math.random() < w / (w + d) ? [rnd() * w, y, side * d] : [side * w, y, rnd() * d], 'blue'];
    }
    if (u < 0.6) { // roof, ridge running front to back so the gable faces us
      const f = Math.random();
      return [[(Math.random() < 0.5 ? -1 : 1) * f * (w + 0.14), top + (1 - f) * 0.62 - 0.04, rnd() * (d + 0.08)], 'orange'];
    }
    if (u < 0.72) { // front edge of the roof, drawn solid
      const f = rnd();
      return [[f * (w + 0.14), top + (1 - Math.abs(f)) * 0.62 - 0.04 + rnd() * 0.025, d + 0.08], 'orange'];
    }
    if (u < 0.86) return [[-0.28 + rnd() * 0.17, -0.22 + rnd() * 0.17, d + 0.02], 'sun']; // window
    if (u < 0.95) return [[0.27 + rnd() * 0.13, floor + Math.random() * 0.5, d + 0.02], 'frame']; // door
    return [[0.36 + rnd() * 0.07, 0.5 + Math.random() * 0.36, rnd() * 0.07 - 0.12], 'frame']; // chimney
  },
  cloud(u) {
    const [x, y, r] = CLOUD[Math.floor(u * CLOUD.length)];
    return [move(onSphere(r), x, y, rnd() * 0.08), u * 89 % 1 < 0.35 ? 'frame' : 'blue'];
  },
  co2(u) {
    if (u < 0.34) return [onSphere(0.36), 'frame'];
    if (u < 0.88) return [move(onSphere(0.29), u < 0.61 ? -0.78 : 0.78), 'orange'];
    return [[(Math.random() < 0.5 ? -1 : 1) * (0.34 + Math.random() * 0.17), (Math.random() < 0.5 ? -1 : 1) * 0.09, 0], 'blue']; // the two double bonds
  },
  sun(u) {
    if (u < 0.6) return [onSphere(0.5), 'sun'];
    const a = Math.floor(Math.random() * 12) / 12 * 6.2832, r = 0.64 + Math.random() * 0.3;
    return [[Math.cos(a) * r + rnd() * 0.02, Math.sin(a) * r + rnd() * 0.02, rnd() * 0.04], 'orange'];
  },
};
const VARS = { blue: '--series-1', orange: '--series-2', sun: '--sun', frame: '--frame-2' };

const VERTEX = `attribute vec3 p; attribute vec4 c; uniform vec2 size; varying vec4 col;
void main() { gl_Position = vec4(p.x / size.x * 2. - 1., 1. - p.y / size.y * 2., 0., 1.); gl_PointSize = p.z; col = c; }`;
const FRAGMENT = `precision mediump float; varying vec4 col;
void main() { float a = col.a * smoothstep(.5, .32, length(gl_PointCoord - .5)); gl_FragColor = vec4(col.rgb * a, a); }`;

/** Returns set(pm): smokier air makes the cloud denser. Decorative only, so it is skipped without WebGL. */
export function createParticles(canvas, calm) {
  const gl = canvas.getContext('webgl', { antialias: false });
  if (!gl) return () => {};
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  for (const [name, count, offset] of [['p', 3, 0], ['c', 4, 12]]) {
    const at = gl.getAttribLocation(program, name);
    gl.enableVertexAttribArray(at);
    gl.vertexAttribPointer(at, count, gl.FLOAT, false, 28, offset);
  }
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  const perShape = innerWidth < 760 ? 1100 : 2000;
  const sets = [...document.querySelectorAll('[data-shape]')].map((slot) => {
    const name = slot.dataset.shape;
    const points = Array.from({ length: perShape }, (_, i) => {
      const [at, colour] = SHAPES[name](i / perShape);
      return { at, colour, away: [rnd(), rnd(), rnd()], size: 1.5 + Math.random() * 1.7, order: Math.random() };
    });
    const set = { slot, name, points, burst: 0, spin: 0 };
    if (name !== 'ring') slot.addEventListener('pointerdown', () => { set.burst = 1; wake(); });
    return set;
  });
  const out = new Float32Array(sets.length * perShape * 7);
  const pointer = { x: -999, y: -999 };
  let colours = {};
  let smoke = 100;
  let ratio = 1;
  let frame = 0;
  let last = 0;

  function readColours() {
    const css = getComputedStyle(document.documentElement);
    for (const [name, variable] of Object.entries(VARS)) {
      const hex = css.getPropertyValue(variable).trim();
      colours[name] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
    }
  }

  function resize() {
    ratio = Math.min(devicePixelRatio, 2);
    canvas.width = innerWidth * ratio;
    canvas.height = innerHeight * ratio;
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform2f(gl.getUniformLocation(program, 'size'), innerWidth, innerHeight);
    wake();
  }

  function draw(dt) {
    let n = 0;
    for (const set of sets) {
      const box = set.slot.getBoundingClientRect();
      if (!box.width || box.bottom < -80 || box.top > innerHeight + 80) continue;
      const ring = set.name === 'ring';
      const cx = box.left + box.width / 2;
      const cy = box.top + box.height / 2;
      const scale = Math.min(box.width, box.height) * (ring ? 0.5 : 0.48);
      const off = Math.abs(cy - innerHeight / 2) / (innerHeight / 2 + box.height / 2);
      const apart = calm.matches || ring ? 0 : smooth((off - 0.62) / 0.38);
      set.burst *= Math.exp(-2.6 * dt);
      if (set.burst < 0.003) set.burst = 0;
      const scatter = apart + (calm.matches ? 0 : set.burst * 0.8);
      if (!calm.matches) set.spin += dt * (ring ? 0.25 : 0.5);
      // Shapes rock from side to side; the ring turns all the way round.
      const rocks = !ring;
      const lean = calm.matches || pointer.x < 0 ? 0 : (pointer.x / innerWidth - 0.5) * 0.7;
      const turn = (rocks ? Math.sin(set.spin) * 0.6 - (set.name === 'house' ? 0.35 : 0) : set.spin) + lean;
      const tilt = ring ? 0.32 : 0.2;
      const [sy, cyaw, sx, cxp] = [Math.sin(turn), Math.cos(turn), Math.sin(tilt), Math.cos(tilt)];
      const shown = set.name === 'cloud' ? 0.35 + 0.65 * Math.min(1, smoke / 160) : 1;
      for (const point of set.points) {
        if (point.order > shown) continue;
        const x0 = point.at[0] + point.away[0] * scatter * 1.6;
        const y0 = point.at[1] + point.away[1] * scatter * 1.6;
        const z0 = point.at[2] + point.away[2] * scatter * 1.6;
        const x1 = x0 * cyaw + z0 * sy;
        const z1 = z0 * cyaw - x0 * sy;
        const y2 = y0 * cxp - z1 * sx;
        const z2 = z1 * cxp + y0 * sx;
        const depth = 3.4 / (3.4 - z2);
        let x = cx + x1 * scale * depth;
        let y = cy - y2 * scale * depth;
        const dx = x - pointer.x, dy = y - pointer.y, near = Math.hypot(dx, dy);
        if (near < 60 && near > 0 && !calm.matches) {
          const push = (60 - near) * 0.45 / near;
          x += dx * push;
          y += dy * push;
        }
        const [r, g, b] = colours[point.colour];
        out.set([x, y, point.size * depth * ratio * 1.25, r, g, b, (0.5 + 0.45 * smooth((z2 + 0.8) / 1.6)) * (1 - apart * 0.85)], n * 7);
        n++;
      }
    }
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.bufferData(gl.ARRAY_BUFFER, out.subarray(0, n * 7), gl.DYNAMIC_DRAW);
    gl.drawArrays(gl.POINTS, 0, n);
  }

  // Runs continuously, or one frame per change when the visitor prefers reduced motion.
  function wake() {
    cancelAnimationFrame(frame);
    if (document.hidden) return;
    last = performance.now();
    frame = requestAnimationFrame(function loop(now) {
      draw(Math.max(0, Math.min(0.05, (now - last) / 1000)));
      last = now;
      if (!calm.matches) frame = requestAnimationFrame(loop);
    });
  }

  readColours();
  resize();
  addEventListener('resize', resize);
  addEventListener('scroll', () => { if (calm.matches) wake(); }, { passive: true });
  addEventListener('pointermove', (e) => { pointer.x = e.clientX; pointer.y = e.clientY; }, { passive: true });
  document.addEventListener('pointerleave', () => { pointer.x = pointer.y = -999; });
  document.addEventListener('visibilitychange', wake);
  calm.addEventListener('change', wake);
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { readColours(); wake(); });
  new ResizeObserver(() => { if (calm.matches) wake(); }).observe(document.body);
  return (pm) => { smoke = pm; };
}
