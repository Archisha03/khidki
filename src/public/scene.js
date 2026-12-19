// The window scene: sky, sun or moon, smoke and shutters for any moment in the next 24 hours.

// [hour, sky at the top, sky at the horizon]
const SKY = [
  [0, [10, 20, 44], [30, 44, 76]],
  [5.5, [16, 28, 58], [52, 62, 98]],
  [7, [96, 128, 178], [240, 172, 122]],
  [9, [91, 166, 220], [207, 230, 243]],
  [16, [91, 166, 220], [214, 228, 232]],
  [17.8, [74, 88, 146], [242, 142, 82]],
  [19.3, [16, 28, 58], [52, 62, 98]],
  [24, [10, 20, 44], [30, 44, 76]],
];
const SUNRISE = 6.8;
const SUNSET = 17.8;
const MAX_PUFFS = 70;

const mix = (a, b, f) => a.map((v, i) => Math.round(v + (b[i] - v) * f));
const rgb = (c) => `rgb(${c.join(' ')})`;

function skyAt(hour) {
  const i = Math.max(1, SKY.findIndex(([h]) => h >= hour));
  const [h0, top0, low0] = SKY[i - 1];
  const [h1, top1, low1] = SKY[i];
  const f = (hour - h0) / (h1 - h0);
  return [mix(top0, top1, f), mix(low0, low1, f)];
}

// One soft, blurred puff, drawn once and reused.
function puffSprite() {
  const sprite = document.createElement('canvas');
  sprite.width = sprite.height = 64;
  const c = sprite.getContext('2d');
  const glow = c.createRadialGradient(32, 32, 0, 32, 32, 32);
  glow.addColorStop(0, 'rgb(126 112 98 / .5)');
  glow.addColorStop(1, 'rgb(126 112 98 / 0)');
  c.fillStyle = glow;
  c.fillRect(0, 0, 64, 64);
  return sprite;
}

export function createScene(pane) {
  const sky = pane.querySelector('.sky');
  const orb = pane.querySelector('.orb');
  const lights = pane.querySelector('.lights');
  const canvas = pane.querySelector('canvas');
  const ctx = canvas.getContext('2d');
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const sprite = puffSprite();
  const puffs = Array.from({ length: MAX_PUFFS }, () => ({
    x: Math.random(), y: Math.random(), r: 0.07 + Math.random() * 0.13, v: 0.02 + Math.random() * 0.05, phase: Math.random() * 6.3,
  }));
  let pm = 0;
  let open = false;
  let visible = true;
  let frame = 0;
  let last = 0;

  function resize() {
    const ratio = Math.min(devicePixelRatio, 2);
    canvas.width = canvas.clientWidth * ratio;
    canvas.height = canvas.clientHeight * ratio;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    draw(0);
  }

  function draw(dt) {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    ctx.clearRect(0, 0, w, h);
    const count = Math.min(MAX_PUFFS, Math.round((pm / 200) * MAX_PUFFS));
    for (const m of puffs.slice(0, count)) {
      m.phase += dt;
      // Positions run past both edges so a puff never pops in or out of view.
      m.x = (m.x + m.v * dt * (open ? 2.5 : 1)) % 1;
      // With the window open, smoke drifts down and grows as it comes towards you.
      m.y = (m.y + (open ? 0.06 * dt : 0) + Math.sin(m.phase) * 0.0006 + 1) % 1;
      const size = w * m.r * (open ? 1 + m.y : 1);
      ctx.drawImage(sprite, m.x * (w + 2 * size) - 2 * size, m.y * (h + 2 * size) - 2 * size, size * 2, size * 2);
    }
  }

  function loop(now) {
    draw(Math.max(0, Math.min(0.05, (now - last) / 1000)));
    last = now;
    frame = requestAnimationFrame(loop);
  }

  function update() {
    cancelAnimationFrame(frame);
    if (visible && !document.hidden && !still.matches) {
      last = performance.now();
      frame = requestAnimationFrame(loop);
    } else draw(0);
  }

  new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; update(); }).observe(pane);
  new ResizeObserver(resize).observe(canvas);
  document.addEventListener('visibilitychange', update);
  still.addEventListener('change', update);

  return function show(min, smoke, isOpen) {
    const hour = (min / 60) % 24;
    const day = hour >= SUNRISE && hour <= SUNSET;
    const night = SUNRISE + 24 - SUNSET;
    const f = day ? (hour - SUNRISE) / (SUNSET - SUNRISE) : ((hour - SUNSET + 24) % 24) / night;
    const [top, low] = skyAt(hour);
    pm = smoke;
    open = isOpen;
    sky.style.background = `linear-gradient(${rgb(top)}, ${rgb(low)} 78%)`;
    orb.classList.toggle('moon', !day);
    orb.style.left = `${8 + f * 84}%`;
    orb.style.top = `${62 - Math.sin(f * Math.PI) * 44}%`;
    lights.style.opacity = hour > 18 || hour < 6.2 ? 1 : 0;
    const dark = hour > 18.3 || hour < 6;
    pane.style.setProperty('--haze', Math.min(dark ? 0.5 : 0.75, pm / 280).toFixed(2));
    pane.classList.toggle('dark', dark);
    pane.classList.toggle('open', open);
    if (still.matches) draw(0);
  };
}
