import { createParticles } from './particles.js';
import { createScene } from './scene.js';
import { TEXT } from './text.js';

const $ = (id) => document.getElementById(id);
const DEFAULTS = {
  lang: 'en', place: { name: 'Delhi', lat: 28.65, lon: 77.23 },
  area: 12, people: 2, window: '0.6', purifier: false, sensitive: false,
};
let saved = {};
try { saved = JSON.parse(localStorage.getItem('khidki')) ?? {}; } catch { /* blocked storage */ }
const state = { ...DEFAULTS, ...saved };
let data = null;
let status = 'loading';
let request = 0;
const sim = { pos: 0, playing: false, tapped: null, frame: 0 }; // pos counts 15-minute steps
let markers = []; // one function per chart, moves its time marker
let drawLines = false; // animate the chart lines once per new plan

const save = () => { try { localStorage.setItem('khidki', JSON.stringify(state)); } catch { /* private mode */ } };
const t = (key, vars = {}) => TEXT[state.lang][key].replace(/\{(\w+)\}/g, (_, k) => vars[k]);
const band = (key) => TEXT[state.lang].bands[key];
const placeName = () => state.place.name || t('here');
const clock = (min) => new Date(min * 60000).toLocaleTimeString(state.lang === 'hi' ? 'hi-IN' : 'en-IN', {
  hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'UTC',
});
const nowMin = () => (Date.now() - data.originMs) / 60000;
const day = (min) => t(Math.floor(min / 1440) > Math.floor(nowMin() / 1440) ? 'tomorrow' : 'today');
const el = (tag, text, cls) => {
  const n = document.createElement(tag);
  if (text !== undefined) n.textContent = text;
  if (cls) n.className = cls;
  return n;
};

function params() {
  return new URLSearchParams({
    lat: state.place.lat.toFixed(1), lon: state.place.lon.toFixed(1), area: state.area, people: state.people,
    window: state.window, purifier: state.purifier ? 200 : 0, sensitive: state.sensitive ? 1 : 0,
  });
}

async function load() {
  const id = ++request;
  pause();
  status = 'loading';
  render();
  let next;
  try {
    const res = await fetch(`/api/plan?${params()}`);
    if (!res.ok) throw new Error(res.status);
    next = await res.json();
  } catch { /* shown as failed below */ }
  if (id !== request) return;
  if (next) {
    data = next;
    renderHills();
    drawLines = true;
    const best = cleanestAiring();
    sim.pos = best ? Math.round((best.start - data.outdoor[0].min) / 15) : 0;
    sim.tapped = null;
  }
  status = next ? 'ready' : 'failed';
  render();
}

function render() {
  document.documentElement.lang = state.lang;
  document.title = t('title');
  document.querySelectorAll('[data-t]').forEach((n) => { n.textContent = t(n.dataset.t); });
  document.querySelectorAll('[data-label]').forEach((n) => n.setAttribute('aria-label', t(n.dataset.label)));
  $('lang').textContent = state.lang === 'en' ? 'हिंदी' : 'English';
  $('lang').lang = state.lang === 'en' ? 'hi' : 'en';
  $('city').placeholder = t('search');
  if (document.activeElement !== $('city')) $('city').value = placeName();
  $('where').textContent = placeName();

  // While a new plan loads, keep the old one on screen, dimmed, so the page does not jump.
  const refreshing = status === 'loading' && data !== null;
  $('hero').classList.toggle('busy', refreshing);
  $('hero').setAttribute('aria-busy', String(status === 'loading'));
  $('results').classList.toggle('busy', refreshing);
  if (refreshing) return;

  const ready = status === 'ready';
  $('retry').hidden = status !== 'failed';
  $('results').hidden = !data || status === 'failed';
  $('explanation').hidden = true;
  $('player').hidden = !ready;
  $('pane').disabled = !ready;
  $('explain').hidden = !ready || !data.canExplain;
  $('explain').disabled = false;
  $('calendar').hidden = !ready || !data.airings.length;
  if (!ready) {
    $('headline').textContent = t(status);
    $('duration').textContent = '';
    $('why').textContent = '';
    $('range').textContent = '';
    $('pane').classList.remove('open');
    return;
  }
  renderVerdict();
  renderPlan();
  renderCharts();
  renderTables();
  renderScene();
}

const cleanestAiring = () => data.airings.reduce((a, b) => (a && a.pm <= b.pm ? a : b), undefined);

function renderVerdict() {
  // Headline an opening that is due now; otherwise the cleanest one of the day.
  const due = data.airings.length > 0 && data.airings[0].start - nowMin() <= 15;
  const next = due ? data.airings[0] : cleanestAiring();
  const worst = data.outdoor.reduce((a, b) => (b.pm > a.pm ? b : a));
  if (!next) {
    $('headline').textContent = t('keepShut');
    $('duration').textContent = '';
    $('why').textContent = t('keepShutWhy');
    $('range').textContent = '';
    return;
  }
  $('headline').textContent = due
    ? t('openNow')
    : t('openAt', { day: day(next.start), time: clock(next.start) });
  $('duration').textContent = t('forMin', { n: next.minutes });
  $('why').textContent = t(due ? 'why' : 'whyBest', { pm: next.pm, band: band(next.band), worst: worst.pm, worstTime: clock(worst.min) });
  $('range').textContent = rangeText(next);
}

const rangeText = (a) => (a.to - a.from >= 30 ? t('range', { from: clock(a.from), to: clock(a.to) }) : '');

function renderPlan() {
  $('planSection').hidden = !data.airings.length;
  $('airings').replaceChildren(...data.airings.map((a) => {
    const li = el('li');
    const button = el('button');
    button.type = 'button';
    button.addEventListener('click', () => {
      seek((a.start - data.outdoor[0].min) / 15);
      $('pane').scrollIntoView({ behavior: calm.matches ? 'auto' : 'smooth', block: 'center' });
    });
    li.append(button);
    tilt(button, button, 9);
    button.append(
      el('b', `${day(a.start)} ${clock(a.start)}`),
      el('span', t('minutes', { n: a.minutes }), 'long'),
      el('span', t('outside', { temp: a.temp, pm: a.pm })),
    );
    return li;
  }));
}

// The scene and its controls
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const show = createScene($('pane'));
const setSmoke = createParticles($('particles'), calm);
const SVG = 'http://www.w3.org/2000/svg';
const shape = (tag, attrs) => {
  const n = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  return n;
};

// The time slider: a sun (or moon) rides over the day's smoke, smiling in clean air.
const hillY = (pm) => 88 - 46 * (pm / Math.max(120, ...data.outdoor.map((o) => o.pm)));

function renderHills() {
  const last = data.outdoor.length - 1;
  const first = data.outdoor[0].min;
  const line = data.outdoor.map((o, i) => `${((i / last) * 100).toFixed(2)},${hillY(o.pm).toFixed(1)}`).join(' ');
  $('hills').replaceChildren(
    ...data.airings.map((a) => shape('rect', { x: ((a.start - first) / 15 / last) * 100, width: (a.minutes / 15 / last) * 100, y: 0, height: 100, class: 'slot-open' })),
    shape('polygon', { points: `0,100 ${line} 100,100`, class: 'hill' }),
  );
}

function renderRider(min) {
  const last = data.outdoor.length - 1;
  const at = (pos) => {
    const i = Math.max(0, Math.min(last, Math.floor(pos)));
    const next = data.outdoor[Math.min(last, i + 1)].pm;
    return hillY(data.outdoor[i].pm + (next - data.outdoor[i].pm) * (pos - i));
  };
  const hour = (min / 60) % 24;
  const pm = data.outdoor[Math.min(last, Math.floor(sim.pos))].pm;
  const curve = Math.max(-5, Math.min(5, (90 - pm) / 10)); // smile below 90, frown above
  const slope = at(Math.min(last, sim.pos + 2)) - at(Math.max(0, sim.pos - 2));
  $('rider').style.left = `calc(22px + (100% - 44px) * ${(sim.pos / last).toFixed(4)})`;
  $('rider').style.top = `${at(sim.pos)}%`;
  $('rider').style.rotate = `${Math.max(-28, Math.min(28, slope * 1.6)).toFixed(1)}deg`;
  $('rider').classList.toggle('moon', hour < 6.8 || hour > 17.8);
  $('mouth').setAttribute('d', `M16 ${27 - curve / 4}Q22 ${27 + curve} 28 ${27 - curve / 4}`);
}
for (let i = 0; i < 8; i++) {
  document.querySelector('#rider .rays').append(shape('rect', { x: 20.5, y: 0.5, width: 3, height: 5, rx: 1.5, transform: `rotate(${i * 45} 22 22)` }));
}

// Tilt towards the pointer. Touch and reduced motion keep things level.
function tilt(node, area, strength) {
  area.addEventListener('pointermove', (e) => {
    if (calm.matches || e.pointerType === 'touch') return;
    const b = node.getBoundingClientRect();
    const f = (v, size) => Math.max(-1, Math.min(1, (v / size - 0.5) * 2));
    node.style.setProperty('--ry', (f(e.clientX - b.left, b.width) * strength).toFixed(2));
    node.style.setProperty('--rx', (-f(e.clientY - b.top, b.height) * strength).toFixed(2));
  });
  area.addEventListener('pointerleave', () => { node.style.removeProperty('--ry'); node.style.removeProperty('--rx'); });
}
tilt($('pane'), $('hero'), 16);

function renderCrowd() {
  const crowd = $('crowd');
  const count = Math.max(0, Math.min(12, Number($('people').value) || 0));
  while (crowd.children.length > count) crowd.lastChild.remove();
  while (crowd.children.length < count) crowd.append(el('i'));
}
const airingAt = (min) => data.airings.find((a) => min >= a.start && min < a.start + a.minutes);

function renderScene() {
  const i = Math.min(data.outdoor.length - 1, Math.floor(sim.pos));
  const min = data.outdoor[0].min + sim.pos * 15;
  const now = data.outdoor[i];
  const planned = airingAt(min);
  const open = sim.tapped ?? Boolean(planned);
  show(min, now.pm, open);
  setSmoke(now.pm);
  renderRider(min);
  markers.forEach((mark) => mark(sim.pos));

  const time = clock(now.min);
  $('pane').setAttribute('aria-pressed', String(open));
  $('play').textContent = t(sim.playing ? 'pause' : 'play');
  $('scrub').max = data.outdoor.length - 1;
  $('scrub').value = i;
  $('scrub').setAttribute('aria-valuetext', time);
  $('simTime').textContent = time;
  $('simPm').textContent = `PM2.5 ${now.pm}`;
  // The CO₂ series belongs to the plan, so it does not apply to an opening you are only trying out.
  $('simCo2').textContent = sim.tapped !== null ? '' : `CO₂ ${data.indoor[i].plan.toLocaleString('en-IN')} ppm`;

  const best = cleanestAiring();
  let message = t('tryHint');
  if (planned && open) message = t('tryPlanned');
  else if (sim.tapped && !best) message = t('tryOnly', { time, pm: now.pm });
  else if (sim.tapped && now.pm <= best.pm * 1.15) message = t('tryClean', { time, pm: now.pm });
  else if (sim.tapped) message = t('tryWorse', { time, pm: now.pm, best: clock(best.start), bestPm: best.pm });
  if (sim.playing) message = planned ? t('tryPlanned') : '';
  if ($('tryout').textContent !== message) $('tryout').textContent = message;
}

function pause() {
  sim.playing = false;
  cancelAnimationFrame(sim.frame);
}

function seek(pos) {
  pause();
  sim.pos = Math.max(0, Math.min(data.outdoor.length - 1, Math.round(pos)));
  sim.tapped = null;
  renderScene();
}

function play() {
  const end = data.outdoor.length - 1;
  if (sim.pos >= end) sim.pos = 0;
  sim.playing = true;
  sim.tapped = null;
  let last = performance.now();
  const tick = (now) => {
    // The first frame can be stamped earlier than performance.now(), so never step backwards.
    const dt = Math.max(0, Math.min(0.1, (now - last) / 1000));
    last = now;
    // Slow down while the window is open, so each opening can be seen.
    const speed = airingAt(data.outdoor[0].min + sim.pos * 15) ? 1.4 : 8;
    sim.pos = Math.min(end, sim.pos + speed * dt);
    if (sim.pos >= end) sim.playing = false;
    renderScene();
    if (sim.playing) sim.frame = requestAnimationFrame(tick);
  };
  renderScene();
  sim.frame = requestAnimationFrame(tick);
}

$('play').addEventListener('click', () => {
  if (sim.playing) { pause(); renderScene(); } else play();
});
$('scrub').addEventListener('input', () => seek(Number($('scrub').value)));
$('pane').addEventListener('click', () => {
  const wasOpen = $('pane').getAttribute('aria-pressed') === 'true';
  pause();
  sim.pos = Math.floor(sim.pos);
  sim.tapped = !wasOpen;
  renderScene();
});

function renderCharts() {
  markers = [];
  const bands = data.airings.map((a) => [a.start, a.start + a.minutes]);
  chart($('pmChart'), {
    title: t('pmChart'), unit: t('pmUnit'), bands,
    series: [{ name: 'PM2.5', color: 'var(--series-1)', values: data.outdoor.map((o) => o.pm) }],
    extra: (i) => `, ${band(data.outdoor[i].band)}`,
  });
  chart($('co2Chart'), {
    title: t('co2Chart'), unit: t('co2Unit'), bands,
    series: [
      { name: t('withPlan'), color: 'var(--series-1)', values: data.indoor.map((o) => o.plan) },
      { name: t('shut'), color: 'var(--series-2)', values: data.indoor.map((o) => o.shut) },
    ],
  });
  drawLines = false;
  markers.forEach((mark) => mark(sim.pos));
}

function chart(root, { title, unit, bands, series, extra = () => '' }) {
  const W = Math.max(260, root.clientWidth - 28), H = 230, L = 44, R = 10, T = 12, B = 28;
  const mins = data.outdoor.map((o) => o.min);
  const max = Math.max(1, ...series.flatMap((s) => s.values));
  const step = [10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 5000].find((s) => max / s <= 5) ?? 10000;
  const top = Math.ceil(max / step) * step;
  const span = mins.at(-1) - mins[0];
  const x = (m) => L + ((m - mins[0]) / span) * (W - L - R);
  const y = (v) => H - B - (v / top) * (H - T - B);
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const add = (tag, attrs, text) => {
    const n = document.createElementNS(svg.namespaceURI, tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    if (text !== undefined) n.textContent = text;
    svg.append(n);
    return n;
  };
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', title);

  for (let v = 0; v <= top; v += step) {
    add('line', { x1: L, x2: W - R, y1: y(v), y2: y(v), stroke: 'var(--line)' });
    add('text', { x: L - 7, y: y(v) + 4, 'text-anchor': 'end' }, v);
  }
  const every = W < 520 ? 360 : 180;
  for (let m = Math.ceil(mins[0] / every) * every; m <= mins.at(-1); m += every) {
    if (x(m) > L + 14 && x(m) < W - 26) {
      add('text', { x: x(m), y: H - 8, 'text-anchor': 'middle' }, clock(m).replace(':00', ''));
    }
  }
  for (const [a, b] of bands) {
    add('rect', { x: x(a), width: Math.max(3, x(b) - x(a)), y: T, height: H - T - B, fill: 'var(--open)', stroke: 'var(--sun)' });
  }
  for (const s of series) {
    const line = add('polyline', {
      points: s.values.map((v, i) => `${x(mins[i]).toFixed(1)},${y(v).toFixed(1)}`).join(' '),
      fill: 'none', stroke: s.color, 'stroke-width': 2, 'stroke-linejoin': 'round',
    });
    if (drawLines) {
      line.setAttribute('pathLength', 1);
      line.classList.add('draw');
      line.addEventListener('animationend', () => { line.classList.remove('draw'); line.removeAttribute('pathLength'); });
    }
  }

  const marker = add('line', { y1: T, y2: H - B, stroke: 'var(--ink)', 'stroke-width': 2 });
  markers.push((pos) => {
    const at = x(mins[0] + pos * 15);
    marker.setAttribute('x1', at);
    marker.setAttribute('x2', at);
  });
  const cross = add('line', { y1: T, y2: H - B, stroke: 'var(--muted)', visibility: 'hidden' });
  const dots = series.map((s) => add('circle', { r: 4.5, fill: s.color, stroke: 'var(--surface)', 'stroke-width': 2, visibility: 'hidden' }));
  const tip = el('div', undefined, 'tip');
  tip.hidden = true;
  const indexAt = (e) => {
    const box = svg.getBoundingClientRect();
    const px = ((e.clientX - box.left) / box.width) * W;
    return Math.max(0, Math.min(mins.length - 1, Math.round(((px - L) / (W - L - R)) * (mins.length - 1))));
  };
  const move = (e) => {
    const box = svg.getBoundingClientRect();
    const i = indexAt(e);
    const cx = x(mins[i]);
    cross.setAttribute('x1', cx);
    cross.setAttribute('x2', cx);
    dots.forEach((d, k) => { d.setAttribute('cx', cx); d.setAttribute('cy', y(series[k].values[i])); });
    [cross, ...dots].forEach((n) => n.setAttribute('visibility', 'visible'));
    tip.replaceChildren(el('b', clock(mins[i])), ...series.map((s) => el('div', `${s.name}: ${s.values[i]} ${unit}${extra(i)}`)));
    tip.hidden = false;
    const at = (cx / W) * box.width + 14;
    const flip = at + tip.offsetWidth + 24 > box.width;
    tip.style.left = `${Math.max(4, flip ? at - tip.offsetWidth - 12 : at + 12)}px`;
  };
  svg.addEventListener('pointermove', move);
  svg.addEventListener('pointerdown', move);
  svg.addEventListener('click', (e) => seek(indexAt(e)));
  svg.addEventListener('pointerleave', () => {
    tip.hidden = true;
    [cross, ...dots].forEach((n) => n.setAttribute('visibility', 'hidden'));
  });

  const legend = el('div', undefined, 'legend');
  const item = (name, color) => {
    const s = el('span');
    const key = el('i', undefined, color ? '' : 'box');
    if (color) key.style.background = color;
    s.append(key, name);
    return s;
  };
  legend.append(el('span', unit));
  if (series.length > 1) series.forEach((s) => legend.append(item(s.name, s.color)));
  if (bands.length) legend.append(item(t('openBand')));
  root.replaceChildren(legend, svg, tip);
}

function table(node, head, rows) {
  const cells = (tag, scope, list) => {
    const tr = el('tr');
    list.forEach((c, i) => {
      const cell = el(i ? tag : 'th', c);
      if (cell.tagName === 'TH') cell.scope = scope;
      tr.append(cell);
    });
    return tr;
  };
  const thead = el('thead');
  const tbody = el('tbody');
  thead.append(cells('th', 'col', head));
  tbody.append(...rows.map((r) => cells('td', 'row', r)));
  node.replaceChildren(thead, tbody);
}

function renderTables() {
  const { plan, habit, shut } = data.stats;
  const runs = [plan, habit, shut];
  const row = (label, key, unit) => [t(label), ...runs.map((s) => (s[key] == null ? t('none') : `${s[key].toLocaleString('en-IN')} ${t(unit)}`))];
  table($('compare'), ['', t('colPlan'), t('colHabit'), t('colShut')], [
    row('airLetIn', 'airLetIn', 'pmUnit'),
    row('co2', 'co2', 'co2Unit'),
    row('indoorPm', 'pm', 'pmUnit'),
    [t('openFor'), ...runs.map((s) => t('minutes', { n: s.openMinutes }))],
  ]);
  $('compare').querySelectorAll('tr > :nth-child(2)').forEach((c) => c.classList.add('mine'));
  table(
    $('hourly'),
    [t('time'), `PM2.5 (${t('pmUnit')})`, '°C', `CO₂: ${t('withPlan')}`, `CO₂: ${t('shut')}`],
    data.outdoor.map((o, i) => [clock(o.min), o.pm, o.temp, data.indoor[i].plan, data.indoor[i].shut]).filter((_, i) => i % 4 === 0),
  );
}

function downloadCalendar() {
  const stamp = (ms) => new Date(ms).toISOString().replace(/[-:]|\.\d{3}/g, '');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Khidki//EN'];
  for (const a of data.airings) {
    const start = data.originMs + a.start * 60000;
    const title = t('event', { n: a.minutes });
    lines.push(
      'BEGIN:VEVENT', `UID:${start}@khidki`, `DTSTAMP:${stamp(Date.now())}`,
      `DTSTART:${stamp(start)}`, `DTEND:${stamp(start + a.minutes * 60000)}`, `SUMMARY:${title}`,
      'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${title}`, 'TRIGGER:PT0M', 'END:VALARM', 'END:VEVENT',
    );
  }
  lines.push('END:VCALENDAR', '');
  const link = el('a');
  link.href = URL.createObjectURL(new Blob([lines.join('\r\n')], { type: 'text/calendar' }));
  link.download = 'khidki.ics';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

async function explainPlan() {
  const id = request;
  const lang = state.lang;
  $('explanation').hidden = false;
  $('explainNote').hidden = true;
  $('explain').disabled = true;
  $('explainText').textContent = t('explaining');
  let reply;
  try {
    const res = await fetch(`/api/explain?${params()}&lang=${lang}`);
    if (!res.ok) throw new Error(res.status);
    reply = await res.json();
  } catch { /* shown as unavailable below */ }
  if (id !== request || lang !== state.lang) return;
  $('explain').disabled = false;
  $('explainText').textContent = reply?.text ?? t('explainFailed');
  $('explainNote').hidden = reply?.source !== 'bedrock';
}

// City search
let places = [];
let active = -1;
let timer;
let searchId = 0;

function showPlaces() {
  const input = $('city');
  $('places').hidden = !places.length;
  input.setAttribute('aria-expanded', String(places.length > 0));
  if (active >= 0) input.setAttribute('aria-activedescendant', `place${active}`);
  else input.removeAttribute('aria-activedescendant');
  $('places').replaceChildren(...places.map((p, i) => {
    const li = el('li', `${p.name} `);
    li.id = `place${i}`;
    li.setAttribute('role', 'option');
    li.setAttribute('aria-selected', String(i === active));
    li.append(el('span', p.region));
    li.addEventListener('pointerdown', (e) => { e.preventDefault(); choose(p); });
    return li;
  }));
}

function closePlaces() {
  clearTimeout(timer);
  searchId++;
  places = [];
  active = -1;
  showPlaces();
}

function choose(p) {
  state.place = { name: p.name, lat: p.lat, lon: p.lon };
  $('city').value = placeName();
  $('cityMsg').textContent = '';
  closePlaces();
  save();
  load();
}

$('city').addEventListener('input', () => {
  clearTimeout(timer);
  const id = ++searchId;
  const q = $('city').value.trim();
  $('cityMsg').textContent = '';
  if (q.length < 2) return closePlaces();
  timer = setTimeout(async () => {
    let found;
    try {
      const res = await fetch(`/api/places?q=${encodeURIComponent(q)}`);
      if (res.ok) found = await res.json();
    } catch { /* message below */ }
    if (id !== searchId) return;
    places = found ?? [];
    active = -1;
    showPlaces();
    $('cityMsg').textContent = !found ? t('failed') : found.length ? '' : t('noPlaces');
  }, 250);
});
$('city').addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closePlaces();
  if (e.key === 'Enter') {
    e.preventDefault();
    if (places.length) choose(places[Math.max(0, active)]);
  }
  if (!places.length || !['ArrowDown', 'ArrowUp'].includes(e.key)) return;
  e.preventDefault();
  active = e.key === 'ArrowDown' ? (active + 1) % places.length : (Math.max(active, 0) - 1 + places.length) % places.length;
  showPlaces();
});
$('city').addEventListener('focus', () => $('city').select());
$('city').addEventListener('blur', () => { closePlaces(); $('city').value = placeName(); });

$('locate').addEventListener('click', () => {
  const fail = () => { $('cityMsg').textContent = t('locateFailed'); };
  if (!navigator.geolocation) return fail();
  navigator.geolocation.getCurrentPosition(
    ({ coords }) => choose({ name: '', lat: Number(coords.latitude.toFixed(1)), lon: Number(coords.longitude.toFixed(1)) }),
    fail,
    { timeout: 10000 },
  );
});

for (const id of ['area', 'people', 'window', 'purifier', 'sensitive']) {
  const input = $(id);
  const box = input.type === 'checkbox';
  if (box) input.checked = state[id]; else input.value = state[id];
  input.addEventListener('change', () => {
    if (!input.reportValidity()) return;
    state[id] = box ? input.checked : input.value;
    save();
    load();
  });
}
// The − and + buttons wait for a pause in clicking before asking for a new plan.
let stepping;
document.querySelectorAll('[data-step]').forEach((button) => button.addEventListener('click', () => {
  const input = $(button.dataset.for);
  if (Number(button.dataset.step) > 0) input.stepUp(); else input.stepDown();
  input.classList.remove('pop');
  void input.offsetWidth; // restart the animation
  input.classList.add('pop');
  renderCrowd();
  clearTimeout(stepping);
  stepping = setTimeout(() => input.dispatchEvent(new Event('change')), 350);
}));
$('people').addEventListener('input', renderCrowd);
renderCrowd();
$('form').addEventListener('submit', (e) => e.preventDefault());
$('lang').addEventListener('click', () => { state.lang = state.lang === 'en' ? 'hi' : 'en'; save(); render(); });
$('calendar').addEventListener('click', downloadCalendar);
$('explain').addEventListener('click', explainPlan);
$('retry').addEventListener('click', load);
let resizing;
addEventListener('resize', () => {
  clearTimeout(resizing);
  resizing = setTimeout(() => { if (status === 'ready') renderCharts(); }, 120);
});
load();
