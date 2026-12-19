// Stress test: how much does the advice depend on what we assumed?
// This measures robustness, not accuracy. The error sizes below are our own choices.
//   node scripts/stress.js            run on the saved forecasts
//   node scripts/stress.js --fetch    save fresh forecasts first
import { readFile, writeFile } from 'node:fs/promises';
import { ASSUMPTIONS, DEFAULT_ROOM, morningHabit, plan, resample, simulate } from '../src/model.js';

const RUNS = 300;
const START = 1440 + 6 * 60; // 6 am on the second forecast day
const FILE = new URL('../test/fixtures/forecasts.json', import.meta.url);
const CITIES = {
  Delhi: [28.7, 77.2], Lucknow: [26.8, 80.9], Patna: [25.6, 85.1], Kolkata: [22.6, 88.4],
  Jaipur: [26.9, 75.8], Chandigarh: [30.7, 76.8], Mumbai: [19.1, 72.9], Bengaluru: [13.0, 77.6],
};

if (process.argv.includes('--fetch')) {
  const { getForecast } = await import('../src/forecast.js');
  const out = {};
  for (const [name, [lat, lon]] of Object.entries(CITIES)) out[name] = await getForecast(lat, lon);
  await writeFile(FILE, JSON.stringify(out));
}
const forecasts = JSON.parse(await readFile(FILE, 'utf8'));

// Seeded generator (mulberry32) so the results can be reproduced.
let seed = 2026;
const rand = () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let x = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
  return ((x ^ (x >>> 14)) >>> 0) / 2 ** 32;
};
const normal = () => Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand());
const factor = (limit) => limit ** (2 * rand() - 1); // between 1/limit and limit

const roomError = () => ({
  leakage: ASSUMPTIONS.leakage * factor(2),
  deposition: ASSUMPTIONS.deposition * factor(2),
  co2PerPerson: ASSUMPTIONS.co2PerPerson * factor(1.3),
  airflow: factor(2),
});
const weightError = () => ({
  smokeWeight: ASSUMPTIONS.smokeWeight * factor(2),
  stuffyWeight: ASSUMPTIONS.stuffyWeight * factor(2),
  coldWeight: ASSUMPTIONS.coldWeight * factor(2),
});
// PM2.5: a whole-day bias plus hour-to-hour error that drifts. Temperature +-2 C (1 sd), wind x/÷1.5.
function forecastError(h) {
  const bias = 0.3 * normal();
  let drift = 0.3 * normal();
  const warm = 2 * normal();
  const windy = factor(1.5);
  return {
    pm25: h.pm25.map((v) => {
      drift = 0.8 * drift + 0.6 * 0.3 * normal();
      return v * Math.exp(bias + drift);
    }),
    temp: h.temp.map((v) => v + warm),
    wind: h.wind.map((v) => v * windy),
    rain: h.rain,
  };
}

const airLetIn = (outdoor, airings) => {
  const steps = airings.flatMap((a) => outdoor.slice(a.start, a.start + a.len));
  return steps.reduce((s, o) => s + o.pm, 0) / steps.length;
};
const cleanest = (outdoor, airings) => airings.reduce((a, b) => (a && airLetIn(outdoor, [a]) <= airLetIn(outdoor, [b]) ? a : b), undefined);

const SCENARIOS = {
  'Room wrong': [roomError, null],
  'Weights wrong': [weightError, null],
  'Forecast wrong': [() => ({}), forecastError],
  'All wrong': [() => ({ ...roomError(), ...weightError() }), forecastError],
};
const COLUMNS = ['within1h', 'within2h', 'cleanerThanHabit', 'beatsHabit', 'beatsShut'];
const byScenario = {};
const byCity = {};

for (const [scenario, [assume, wrong]] of Object.entries(SCENARIOS)) {
  for (const [city, { hourly }] of Object.entries(forecasts)) {
    const expected = resample(hourly, START);
    const ours = plan(DEFAULT_ROOM, expected);
    const headline = cleanest(expected, ours);
    if (!headline) { console.log(`${city}: no opening planned, skipped`); continue; }
    for (let i = 0; i < RUNS; i++) {
      const room = { ...DEFAULT_ROOM, assume: assume() };
      const real = wrong ? resample(wrong(hourly), START) : expected;
      const habit = morningHabit(real);
      const ideal = cleanest(real, plan(room, real));
      const shift = ideal ? Math.abs(ideal.start - headline.start) * 5 : Infinity;
      const cost = simulate(room, real, ours).cost;
      const hits = [
        shift <= 60, shift <= 120, airLetIn(real, ours) < airLetIn(real, habit),
        cost < simulate(room, real, habit).cost, cost < simulate(room, real).cost,
      ];
      const groups = [byScenario[scenario] ??= { n: 0, sum: [0, 0, 0, 0, 0] }];
      if (scenario === 'All wrong') groups.push(byCity[city] ??= { n: 0, sum: [0, 0, 0, 0, 0] });
      for (const g of groups) { g.n++; hits.forEach((h, c) => { g.sum[c] += h; }); }
    }
  }
}

const show = (groups) => console.table(Object.fromEntries(Object.entries(groups).map(([name, g]) => [
  name, { runs: g.n, ...Object.fromEntries(COLUMNS.map((c, i) => [c, `${Math.round((100 * g.sum[i]) / g.n)}%`])) },
])));
show(byScenario);
console.log('All wrong, by city');
show(byCity);
