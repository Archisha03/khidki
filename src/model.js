// Single-room air model and airing planner. Pure functions: no I/O, no clock.
//
// Ventilation through one open window: de Gids & Phaff (1982)
//   Q = A/2 * sqrt(0.001 U^2 + 0.0035 H |dT| + 0.01)          [m3/s]
// Indoor PM2.5 losses: penetration 1.0, deposition 0.39 /h (Ozkaynak et al., 1996)

export const STEP_MIN = 5;
export const STEPS = (24 * 60) / STEP_MIN;

const OUTDOOR_CO2 = 420; // ppm
const CO2_PER_PERSON = 0.018; // m3/h, seated adult
const DEPOSITION = 0.39; // 1/h
const LEAKAGE_ACH = 0.35; // closed, reasonably tight room
const CEILING = 2.8; // m
const WINDOW_HEIGHT = 1.0; // m
const INDOOR_TEMP = 20; // C, used for buoyancy and the cold penalty
const DURATIONS = [5, 10, 15, 20, 30];
const MAX_AIRINGS = 4;
const MIN_GAP_MIN = 90;
const MIN_GAIN = 0.15; // an extra airing must be worth the bother

export const DEFAULT_ROOM = { area: 12, people: 2, window: 0.6, purifier: 0, sensitive: false };

/** CPCB (India) PM2.5 breakpoints, ug/m3. */
export function pmBand(pm) {
  if (pm <= 30) return 'good';
  if (pm <= 60) return 'satisfactory';
  if (pm <= 90) return 'moderate';
  if (pm <= 120) return 'poor';
  if (pm <= 250) return 'veryPoor';
  return 'severe';
}

/** Air changes per hour with the window open. wind in m/s. */
export function openAch(room, tempOut, wind) {
  const speed = Math.sqrt(
    0.001 * wind * wind + 0.0035 * WINDOW_HEIGHT * Math.abs(INDOOR_TEMP - tempOut) + 0.01,
  );
  return ((room.window / 2) * speed * 3600) / (room.area * CEILING);
}

/** Hourly forecast -> 5-minute outdoor series for 24h from startMin (minutes into the forecast). */
export function resample(hourly, startMin) {
  const at = (arr, min) => {
    const i = Math.floor(min / 60);
    const f = (min % 60) / 60;
    return arr[i] + (arr[Math.min(i + 1, arr.length - 1)] - arr[i]) * f;
  };
  return Array.from({ length: STEPS }, (_, s) => {
    const min = startMin + s * STEP_MIN;
    return {
      min,
      pm: at(hourly.pm25, min),
      temp: at(hourly.temp, min),
      wind: at(hourly.wind, min),
      rain: hourly.rain[Math.floor(min / 60)],
    };
  });
}

/** Exact solution over one step of dC/dt = source - loss * C. */
const relax = (c, source, loss, h) => {
  const eq = source / loss;
  return eq + (c - eq) * Math.exp(-loss * h);
};

/**
 * Simulate the room. airings: [{start, len}] in steps.
 * cost = PM2.5 exposure (x WHO 24h guideline) + CO2 above 1000 ppm + cold air let in.
 */
export function simulate(room, outdoor, airings = [], trace = false) {
  const volume = room.area * CEILING;
  const h = STEP_MIN / 60;
  const open = new Uint8Array(outdoor.length);
  for (const a of airings) open.fill(1, a.start, a.start + a.len);

  const closedLoss = LEAKAGE_ACH + DEPOSITION + room.purifier / volume;
  let pm = (LEAKAGE_ACH * outdoor[0].pm) / closedLoss;
  let co2 = 1000;
  let pmSum = 0, co2Sum = 0, stuffy = 0, cold = 0, peak = co2;
  const series = trace ? [] : null;

  outdoor.forEach((o, i) => {
    const ach = LEAKAGE_ACH + (open[i] ? openAch(room, o.temp, o.wind) : 0);
    pm = relax(pm, ach * o.pm, ach + DEPOSITION + room.purifier / volume, h);
    co2 = relax(co2, ach * OUTDOOR_CO2 + (room.people * CO2_PER_PERSON * 1e6) / volume, ach, h);
    pmSum += pm;
    co2Sum += co2;
    if (co2 > peak) peak = co2;
    stuffy += Math.max(0, co2 - 1000) / 1000;
    if (open[i]) cold += Math.max(0, INDOOR_TEMP - o.temp) * h;
    if (trace) series.push({ pm, co2, open: open[i] });
  });

  const n = outdoor.length;
  return {
    cost: (pmSum / n / 15) * (room.sensitive ? 3 : 2) + (stuffy / n) * 3 + cold * 0.05,
    pmMean: pmSum / n,
    co2Mean: co2Sum / n,
    co2Peak: peak,
    series,
  };
}

/** Greedy search: keep adding the single best airing while it is worth getting up for. */
export function plan(room, outdoor) {
  const gap = MIN_GAP_MIN / STEP_MIN;
  const usable = outdoor.map((o) => {
    const hour = Math.floor(o.min / 60) % 24;
    return hour >= 7 && hour < 22 && o.rain < 0.5;
  });
  const airings = [];
  let best = simulate(room, outdoor).cost;

  while (airings.length < MAX_AIRINGS) {
    let pick = null;
    for (let start = 0; start < outdoor.length; start++) {
      if (outdoor[start].min % 15 !== 0 && start !== 0) continue;
      for (const d of DURATIONS) {
        const len = d / STEP_MIN;
        const end = start + len;
        if (end > outdoor.length || !usable[start] || !usable[end - 1]) continue;
        if (airings.some((a) => start < a.start + a.len + gap && a.start < end + gap)) continue;
        const cost = simulate(room, outdoor, [...airings, { start, len }]).cost;
        if (cost < (pick?.cost ?? best - MIN_GAIN)) pick = { start, len, cost };
      }
    }
    if (!pick) break;
    airings.push({ start: pick.start, len: pick.len });
    best = pick.cost;
  }
  return airings.sort((a, b) => a.start - b.start);
}

/** The common habit we compare against: windows open 7-8 am. */
export function morningHabit(outdoor) {
  const start = outdoor.findIndex((o) => o.min % 1440 === 7 * 60);
  if (start < 0) return [];
  return [{ start, len: Math.min(60 / STEP_MIN, outdoor.length - start) }];
}
