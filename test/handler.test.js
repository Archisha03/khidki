import test from 'node:test';
import assert from 'node:assert/strict';
import { handler } from '../src/handler.js';
import { facts, onlyKnownNumbers } from '../src/explain.js';

// Local midnight today in IST, so the plan always starts inside the fixture.
const IST = 19800;
const midnight = new Date(Math.floor((Date.now() / 1000 + IST) / 86400) * 86400000).toISOString().slice(0, 16);
const pm = Array.from({ length: 72 }, (_, i) => (i % 24 >= 11 && i % 24 < 17 ? 40 : 150));
const upstream = (air) => async (url) => ({
  ok: true,
  json: async () => (String(url).includes('air-quality')
    ? { hourly: { pm2_5: air } }
    : {
      utc_offset_seconds: IST,
      hourly: { time: [midnight], temperature_2m: Array(72).fill(14), wind_speed_10m: Array(72).fill(1), precipitation: Array(72).fill(0) },
    }),
});
const call = async (rawPath, queryStringParameters) => {
  const res = await handler({ rawPath, queryStringParameters });
  return { ...res, data: JSON.parse(res.body) };
};

test('GET /api/plan returns a complete plan', async (t) => {
  t.mock.method(globalThis, 'fetch', upstream(pm));
  const { statusCode, data } = await call('/api/plan', { lat: '28.6', lon: '77.2' });
  assert.equal(statusCode, 200);
  assert.ok(data.airings.length > 0);
  assert.equal(data.outdoor.length, 96);
  assert.equal(data.indoor.length, 96);
  assert.ok(data.stats.plan.co2 < data.stats.shut.co2);
  assert.ok(data.stats.plan.airLetIn < data.stats.habit.airLetIn);
  for (const a of data.airings) assert.ok(a.from <= a.start && a.start <= a.to);
  assert.equal(facts(data).airings.length, data.airings.length);
});

test('a gap in the forecast is an error, not a wrong plan', async (t) => {
  t.mock.method(console, 'error', () => {});
  t.mock.method(globalThis, 'fetch', upstream(pm.map((v, i) => (i === 30 ? null : v))));
  assert.equal((await call('/api/plan', { lat: '10', lon: '70' })).statusCode, 502);
});

test('bad input is rejected', async () => {
  assert.equal((await call('/api/plan', {})).statusCode, 400);
  assert.equal((await call('/api/plan', { lat: '28', lon: '77', area: '0' })).statusCode, 400);
  assert.equal((await call('/nope', {})).statusCode, 404);
});

test('explanations with invented numbers are rejected', () => {
  const input = '{"at":"tomorrow 1:45 pm","minutes":30,"outdoorPm25":61,"co2":2280}';
  assert.ok(onlyKnownNumbers('Open at 1:45 pm for 30 minutes, when PM2.5 is 61. CO2 averages 2,280.', input, 1));
  assert.ok(onlyKnownNumbers('कल १:४५ बजे ३० मिनट खोलें।', input, 1));
  assert.ok(!onlyKnownNumbers('Open at 1:45 pm for 40 minutes.', input, 1));
});
