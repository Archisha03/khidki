# Khidki (खिड़की)

**Khidki tells you when to open your window in winter.** Enter your city and room. It gives you the times in the next 24 hours when opening the window lets in the least smoke and cold, and how long to keep it open.

Built for Winter Hacks (Bharat Builds Tour), December 2026.

## The problem

In a north Indian winter, a shut room gets stuffy and an open window lets in smoke. Many homes air out early in the morning, when pollution is often high. In the Delhi forecast for 20 December 2026, outdoor PM2.5 was about 108 µg/m³ from 7 to 8 am and about 60 around 2 pm. An AQI app shows the number. Khidki turns it into a time and a duration for your room.

## How it works

1. Fetch hourly PM2.5, temperature, wind and rain from Open-Meteo.
2. Simulate CO₂ and PM2.5 in your room every 5 minutes for 24 hours. Airflow through the window uses the de Gids and Phaff single-sided ventilation formula, so wind, cold and window size all matter.
3. Search start times (every 15 minutes, 7 am to 10 pm, no rain) and durations (5 to 30 minutes). Keep adding the best opening while it clearly improves the balance of smoke, stuffiness and cold.
4. Compare the plan with opening from 7 to 8 am and with staying shut.
5. On request, Amazon Bedrock explains the plan in English or Hindi. It only sees the computed numbers and never picks the times.

## AWS

| Service | Job |
|---|---|
| Lambda (Node.js 22, arm64) | Serves the site, runs the room model and planner |
| API Gateway HTTP API | Public HTTPS endpoint, throttled to 10 requests/s |
| DynamoDB | Caches forecasts (30 min), city searches and explanations, with TTL |
| Bedrock (Amazon Nova Lite) | Explains the plan in English or Hindi |
| SAM | The whole stack in `template.yaml` |

## Run locally

Needs Node 22 or later. There is nothing to install and no AWS account needed; the Bedrock button stays hidden.

```sh
npm start    # http://localhost:3000
npm test
```

## Deploy

Open AWS CloudShell in Mumbai (`ap-south-1`), which already has the SAM CLI:

```sh
git clone https://github.com/Archisha03/khidki.git && cd khidki
sam deploy --stack-name khidki --region ap-south-1 --resolve-s3 --capabilities CAPABILITY_IAM
```

The `Url` output is the site. Remove everything with `sam delete --stack-name khidki --region ap-south-1`.

## Limits

- Results are model estimates, not measurements. The model assumes one well-mixed room with one window, occupied all day, and typical leakage.
- Opening a window always lets some smoke in, so average indoor PM2.5 is usually a little higher than in a shut room. The comparison table shows this.
- The weights for smoke, stuffiness and cold are our own judgement, set in `src/model.js`.
- The forecast covers a wide area and misses local sources such as a fire on your street.
- It does not apply to rooms with burning coal, wood or gas, which need constant ventilation.

## Credits

- Forecasts: [Open-Meteo](https://open-meteo.com/) (CC BY 4.0), with air quality from CAMS. City search: GeoNames through Open-Meteo.
- Window airflow: de Gids and Phaff, 1982. PM2.5 deposition rate: Özkaynak et al., 1996. PM2.5 bands: CPCB.
- Font: Mukta by Ek Type (OFL).
- AI coding tool used: Claude Code.
