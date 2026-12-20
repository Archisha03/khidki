import { readFile } from 'node:fs/promises';
import { explain } from './explain.js';
import { getForecast, searchPlaces } from './forecast.js';
import { DEFAULT_ROOM, STEP_MIN, flexibility, morningHabit, plan, pmBand, resample, simulate } from './model.js';

const FILES = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/app.js': ['app.js', 'text/javascript; charset=utf-8'],
  '/particles.js': ['particles.js', 'text/javascript; charset=utf-8'],
  '/scene.js': ['scene.js', 'text/javascript; charset=utf-8'],
  '/text.js': ['text.js', 'text/javascript; charset=utf-8'],
  '/style.css': ['style.css', 'text/css; charset=utf-8'],
};
const SECURITY = {
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
  'content-security-policy':
    "default-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data:; frame-ancestors 'none'",
};

class BadRequest extends Error {}

const json = (statusCode, body) => ({
  statusCode,
  headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...SECURITY },
  body: JSON.stringify(body),
});

function number(q, name, min, max, fallback) {
  if (q[name] === undefined && fallback !== undefined) return fallback;
  const n = q[name] === undefined || q[name] === '' ? NaN : Number(q[name]);
  if (!Number.isFinite(n) || n < min || n > max) throw new BadRequest(`${name} must be between ${min} and ${max}`);
  return n;
}

const round = (n, d = 0) => Number(n.toFixed(d));

export async function buildPlan(q, nowMs = Date.now()) {
  const lat = number(q, 'lat', -90, 90);
  const lon = number(q, 'lon', -180, 180);
  const room = {
    area: number(q, 'area', 4, 100, DEFAULT_ROOM.area),
    people: number(q, 'people', 1, 12, DEFAULT_ROOM.people),
    window: number(q, 'window', 0.1, 4, DEFAULT_ROOM.window),
    purifier: number(q, 'purifier', 0, 1000, DEFAULT_ROOM.purifier),
    sensitive: q.sensitive === '1',
  };
  const { firstHour, offset, hourly } = await getForecast(lat, lon);
  const originMs = Date.parse(`${firstHour}:00Z`) - offset * 1000;
  // A cached forecast can be up to 30 min old, so just after midnight this may exceed 1440.
  const startMin = Math.ceil((nowMs - originMs) / 60000 / 15) * 15;
  const outdoor = resample(hourly, startMin);
  const airings = plan(room, outdoor);
  const runs = {
    plan: simulate(room, outdoor, airings, true),
    shut: simulate(room, outdoor, [], true),
    habit: simulate(room, outdoor, morningHabit(outdoor)),
  };
  const mean = (list, key) => {
    const steps = list.flatMap((a) => outdoor.slice(a.start, a.start + a.len));
    return steps.length ? steps.reduce((s, o) => s + o[key], 0) / steps.length : null;
  };
  const stat = (r, list) => ({
    co2: Math.round(r.co2Mean / 10) * 10, pm: round(r.pmMean),
    openMinutes: list.reduce((s, a) => s + a.len * STEP_MIN, 0),
    airLetIn: list.length ? round(mean(list, 'pm')) : null,
  });

  return {
    originMs, offset, room,
    airings: airings.map((a, i) => {
      const { from, to } = flexibility(room, outdoor, airings, i);
      const pm = mean([a], 'pm');
      return {
        start: outdoor[a.start].min, from: outdoor[from].min, to: outdoor[to].min, minutes: a.len * STEP_MIN, pm: round(pm), band: pmBand(pm), temp: round(mean([a], 'temp')),
      };
    }),
    stats: { plan: stat(runs.plan, airings), shut: stat(runs.shut, []), habit: stat(runs.habit, morningHabit(outdoor)) },
    outdoor: outdoor.filter((_, i) => i % 3 === 0).map((o) => ({ min: o.min, pm: round(o.pm), band: pmBand(o.pm), temp: round(o.temp) })),
    indoor: runs.plan.series.filter((_, i) => i % 3 === 0).map((s, i) => ({ plan: round(s.co2), shut: round(runs.shut.series[i * 3].co2) })),
    canExplain: Boolean(process.env.MODEL_ID),
  };
}

export async function handler(event) {
  const path = event.rawPath ?? '/';
  const q = event.queryStringParameters ?? {};
  try {
    if (FILES[path]) {
      const [file, type] = FILES[path];
      return {
        statusCode: 200,
        headers: { 'content-type': type, 'cache-control': 'no-cache', ...SECURITY },
        body: await readFile(new URL(`./public/${file}`, import.meta.url), 'utf8'),
      };
    }
    if (path === '/api/places') return json(200, await searchPlaces(q.q ?? ''));
    if (path === '/api/plan') return json(200, await buildPlan(q));
    if (path === '/api/explain') {
      if (!process.env.MODEL_ID) return json(503, { error: 'explain_unavailable' });
      const lang = q.lang === 'hi' ? 'hi' : 'en';
      return json(200, { ...(await explain(await buildPlan(q), lang)), lang });
    }
    return json(404, { error: 'not_found' });
  } catch (err) {
    if (err instanceof BadRequest) return json(400, { error: err.message });
    console.error(path, err.name, err.message);
    return json(502, { error: 'upstream_failed' });
  }
}
