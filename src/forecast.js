import { cached } from './store.js';

async function getJson(url) {
  let last;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
      if (!res.ok) throw new Error(`upstream ${res.status}`);
      return await res.json();
    } catch (err) {
      last = err;
      await new Promise((r) => setTimeout(r, 250 * (attempt + 1)));
    }
  }
  throw last;
}

/** Hourly PM2.5 and weather for a ~10 km cell. Coordinates are rounded before they leave us. */
export function getForecast(lat, lon) {
  const [la, lo] = [lat.toFixed(1), lon.toFixed(1)];
  return cached(`fc:${la}:${lo}`, 1800, async () => {
    const where = `latitude=${la}&longitude=${lo}&timezone=auto&forecast_days=3`;
    const [air, weather] = await Promise.all([
      getJson(`https://air-quality-api.open-meteo.com/v1/air-quality?${where}&hourly=pm2_5`),
      getJson(`https://api.open-meteo.com/v1/forecast?${where}&hourly=temperature_2m,wind_speed_10m,precipitation&wind_speed_unit=ms`),
    ]);
    const hourly = {
      pm25: air.hourly.pm2_5,
      temp: weather.hourly.temperature_2m,
      wind: weather.hourly.wind_speed_10m,
      rain: weather.hourly.precipitation,
    };
    // The plan needs 48 h of complete data from local midnight.
    for (const [name, values] of Object.entries(hourly)) {
      if (values.length < 49 || values.slice(0, 49).some((v) => v == null)) throw new Error(`gap in ${name}`);
    }
    return { firstHour: weather.hourly.time[0], offset: weather.utc_offset_seconds, hourly };
  });
}

export async function searchPlaces(query) {
  const q = query.trim().toLowerCase().slice(0, 60);
  if (q.length < 2) return [];
  return cached(`geo:${q}`, 86400 * 7, async () => {
    const data = await getJson(
      `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=10&language=en`,
    );
    return (data.results ?? [])
      .sort((a, b) => (b.country_code === 'IN') - (a.country_code === 'IN'))
      .slice(0, 5)
      .map((r) => ({ name: r.name, region: [r.admin1, r.country].filter(Boolean).join(', '), lat: r.latitude, lon: r.longitude }));
  });
}
