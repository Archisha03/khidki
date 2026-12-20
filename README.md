# Khidki (खिड़की)

**Khidki tells you when to open your window in winter.** Enter your city and room. It gives you the times in the next 24 hours when opening the window lets in the least smoke and cold, and how long to keep it open.

![Khidki recommending a time to open the window in Delhi](docs/screenshot.png)

**Live site: https://u4k0l04bqe.execute-api.ap-south-1.amazonaws.com/**

**Demo video (2:29): https://youtu.be/QJt-bNV_Vwg**

Built for Winter Hacks (Bharat Builds Tour), December 2026.

## Who it is for

A parent in Delhi, on a December morning. The room has been shut all night and smells stale, so they open the window at 7 am as usual. Khidki tells them whether to wait, until when, and for how long.

## Try it

Press **Play the day** to watch the next 24 hours: the sky, the smoke and the window opening on plan. Drag the slider or click a chart to jump to a time, and tap the window to see what opening it then would let in.

## The problem

In a north Indian winter, a shut room gets stuffy and an open window lets in smoke. Many homes air out early in the morning, when pollution is often high. In the Delhi forecast for 20 December 2026, outdoor PM2.5 was about 108 µg/m³ from 7 to 8 am and about 60 around 2 pm. An AQI app shows the number. Khidki turns it into a time and a duration for your room.

## How it works

1. Fetch hourly PM2.5, temperature, wind and rain from Open-Meteo.
2. Simulate CO₂ and PM2.5 in your room every 5 minutes for 24 hours. Airflow through the window uses the de Gids and Phaff single-sided ventilation formula, so wind, cold and window size all matter.
3. Search start times (every 15 minutes, 7 am to 10 pm, no rain) and durations (5 to 30 minutes). Keep adding the best opening while it clearly improves the balance of smoke, stuffiness and cold.
4. Work out how much earlier or later you can start with nearly the same result.
5. Compare the plan with opening from 7 to 8 am and with staying shut.
6. On request, Amazon Bedrock explains the plan in English or Hindi. It only sees the computed numbers and never picks the times. It only rewords facts Khidki has already worked out. A reply with a number that is not in those facts, or without the recommended time, is rejected. If no reply passes, Khidki shows its own wording.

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

## Stress test

We have not checked Khidki against real measurements, so we do not claim an accuracy figure. Instead, `node scripts/stress.js` tests how much the advice depends on our assumptions. It uses saved forecasts for 20 December 2026 in eight cities, makes the assumptions wrong at random, and runs 300 trials per city for each row.

| What we got wrong | Best time moves 1 h or less | 2 h or less | Plan still scores better than opening 7 to 8 am | Better than staying shut |
|---|---|---|---|---|
| Room (leakage, airflow, deposition, breathing) | 79% | 95% | 100% | 99% |
| Weights for smoke, stuffiness and cold | 90% | 98% | 100% | 95% |
| Forecast | 54% | 76% | 100% | 99% |
| All three | 48% | 70% | 98% | 90% |

- "Scores better" uses our own score for smoke, stuffiness and cold. The plan is built to do well on that score, and it usually opens the window for longer than an hour.
- With all three wrong, the plan let in cleaner air than opening from 7 to 8 am in 78% of trials. That ranged from 100% in Jaipur to 51% in Chandigarh and 30% in Mumbai.
- The error sizes are our choice: up to 2x either way for most assumptions, and about 30% daily bias plus 30% hourly drift for PM2.5. Real forecast errors may be larger.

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
- The video intro was animated with Claude Code, following the [explainer-engaging](https://github.com/Barty-Bart/motion-graphics) skill by Barty-Bart (MIT).
