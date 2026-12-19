import test from 'node:test';
import assert from 'node:assert/strict';
import { handler } from '../src/handler.js';
import { explain, facts, isFaithful } from '../src/explain.js';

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

const sample = {
  airings: [{ start: 1860, minutes: 15, pm: 106 }, { start: 2265, minutes: 30, pm: 61 }],
  outdoor: [{ min: 1500, pm: 95 }, { min: 2670, pm: 185 }],
  stats: { plan: { co2: 2270 }, shut: { co2: 3190 } },
};

test('our own wording is faithful in both languages', () => {
  for (const lang of ['en', 'hi']) {
    const lines = facts(sample, lang);
    assert.equal(lines.length, 3);
    assert.ok(isFaithful(lines.join(' '), lines, sample));
  }
  assert.match(facts(sample, 'en')[0], /tomorrow at 1:45 pm, for 30 minutes/);
  assert.match(facts(sample, 'hi')[0], /कल दोपहर 1:45 बजे 30 मिनट/);
  assert.equal(facts({ ...sample, airings: [] }, 'en').length, 1);
});

test('replies with invented numbers or a missing time are rejected', () => {
  const lines = facts(sample, 'en');
  assert.ok(isFaithful('Open it at 1:45 pm for 30 minutes. CO2 averages 2,270.', lines, sample));
  assert.ok(isFaithful('कल १:४५ बजे ३० मिनट खोलें।', lines, sample));
  assert.ok(!isFaithful('Open it at 1:45 pm for 40 minutes.', lines, sample));
  assert.ok(!isFaithful('Open it at 1:45 pm, when it is above 10°C.', lines, sample));
  assert.ok(!isFaithful('Open it in the afternoon.', lines, sample));
});

test('without Bedrock the reader still gets an explanation', async (t) => {
  t.mock.method(console, 'error', () => {});
  const reply = await explain(sample, 'en');
  assert.equal(reply.source, 'plan');
  assert.match(reply.text, /1:45 pm/);
});
