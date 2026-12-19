import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_ROOM, STEPS, morningHabit, openAch, plan, pmBand, resample, simulate } from '../src/model.js';

// Delhi-like winter day: smoky morning and evening, cleaner afternoon.
const day = [95, 93, 92, 92, 93, 95, 97, 104, 111, 108, 102, 90, 78, 68, 61, 62, 68, 98, 132, 160, 184, 175, 164, 120];
const hourly = {
  pm25: [...day, ...day, ...day],
  temp: Array.from({ length: 72 }, (_, i) => 15 - 5 * Math.cos(((i % 24) - 3) * Math.PI / 12)),
  wind: Array(72).fill(1.3),
  rain: Array(72).fill(0),
};
const outdoor = resample(hourly, 22 * 60);
const hour = (a) => Math.floor(outdoor[a.start].min / 60) % 24;

test('resample interpolates and covers 24 hours', () => {
  assert.equal(outdoor.length, STEPS);
  assert.equal(outdoor[0].pm, 164);
  assert.equal(outdoor[6].pm, 142);
});

test('closed room reaches the analytic CO2 steady state', () => {
  const r = simulate(DEFAULT_ROOM, outdoor, [], true);
  const steady = 420 + (2 * 0.018 * 1e6) / (12 * 2.8) / 0.35;
  assert.ok(Math.abs(r.series.at(-1).co2 - steady) < 5);
});

test('room full of outdoor-tight air never exceeds outdoor PM peak', () => {
  const r = simulate(DEFAULT_ROOM, outdoor, morningHabit(outdoor), true);
  assert.ok(r.series.every((s) => s.pm > 0 && s.pm < 184));
});

test('plan avoids the evening smoke and stays in waking hours', () => {
  const airings = plan(DEFAULT_ROOM, outdoor);
  assert.ok(airings.length > 0);
  for (const a of airings) assert.ok(hour(a) >= 7 && hour(a) < 18, `airing at ${hour(a)}h`);
  assert.ok(airings.some((a) => hour(a) >= 11 && hour(a) < 17));
});

test('plan beats both baselines on total cost', () => {
  const planned = simulate(DEFAULT_ROOM, outdoor, plan(DEFAULT_ROOM, outdoor)).cost;
  assert.ok(planned < simulate(DEFAULT_ROOM, outdoor).cost);
  assert.ok(planned < simulate(DEFAULT_ROOM, outdoor, morningHabit(outdoor)).cost);
});

test('never plans an airing in the rain', () => {
  const wet = outdoor.map((o) => ({ ...o, rain: 3 }));
  assert.deepEqual(plan(DEFAULT_ROOM, wet), []);
});

test('bigger window and colder air move more air; bands follow CPCB', () => {
  assert.ok(openAch({ ...DEFAULT_ROOM, window: 1.2 }, 10, 1) > openAch(DEFAULT_ROOM, 10, 1));
  assert.ok(openAch(DEFAULT_ROOM, 2, 1) > openAch(DEFAULT_ROOM, 18, 1));
  assert.deepEqual([30, 60, 90, 120, 250, 251].map(pmBand),
    ['good', 'satisfactory', 'moderate', 'poor', 'veryPoor', 'severe']);
});
