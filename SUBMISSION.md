# Submission draft

## Writeup

**Who it is for.** A parent in Delhi, on a December morning. The room has been shut all night, so they open the window at 7 am as usual, when the street is smoky. Khidki tells them whether to wait, until when, and for how long.

**Problem.** In a north Indian winter you choose between a stuffy room and a smoky one. AQI apps give a number, not a decision. Many homes air out in the early morning, when pollution is often high.

**Build.** Khidki takes your city and room and tells you when to open the window and for how long. It simulates CO₂ and PM2.5 in the room every 5 minutes for 24 hours, then searches for the openings that best balance smoke, stuffiness and cold. For Delhi on 20 December, the air let in by its plan averaged 78 µg/m³ of PM2.5, against 108 for opening from 7 to 8 am. Estimated average CO₂ was 2,280 ppm, against 2,760. The page works in English and Hindi and can add the times to your calendar.

**Where AWS fits.** One SAM template deploys everything. API Gateway and Lambda serve the site and run the model. DynamoDB caches forecasts and explanations. Amazon Nova Lite on Bedrock explains the plan in English or Hindi from the computed numbers; it never chooses the times, and replies with numbers that are not in the plan are rejected. If no reply passes, Khidki shows its own wording.

**How far to trust it.** We have not validated it against sensors. We stress-tested it in eight cities: with the room, weights and forecast all wrong at once, the best time stayed within two hours in 70% of trials. The page shows a range of start times where there is one.

**AI tools used.** Claude Code for coding and drafting. Amazon Nova Lite inside the app.

## Video script (about 2:20)

The rules say a feature the video does not show does not count. Show the live AWS URL in the address bar, and keep every row below.

| Time | Show | Say |
|---|---|---|
| 0:00 | Your own window, shut | "It's a December morning. This room has been shut all night, so most of us open the window now. But the street is full of smoke. When should I open it?" |
| 0:15 | Khidki with your city loaded | "Khidki answers that. Tomorrow, this time, this many minutes." Read out the headline and the range below it. |
| 0:30 | Press Play the day (about 16 seconds), then drag to 8:30 pm and tap the window | "This is my next 24 hours. The window opens when Khidki says to. If I try the evening instead, it tells me how much smokier the air is." |
| 0:55 | PM2.5 and CO₂ charts | "Here is the smoke forecast, and Khidki simulates my room. Orange is the window always shut. Blue is the plan." |
| 1:10 | Change people and window size, tick the asthma box | "The plan changes with the room and who lives in it." |
| 1:20 | Comparison table | "Against opening from 7 to 8, the air I let in is cleaner and the room is fresher. These are estimates. I stress-tested them, and the README shows the results." |
| 1:35 | Press Add to calendar, switch to Hindi, press the explain button | "Amazon Nova on Bedrock explains it in Hindi. It explains the plan; it doesn't choose it." |
| 1:50 | AWS console: CloudFormation stack, Lambda, DynamoDB items | "It runs on Lambda and API Gateway, with DynamoDB caching forecasts. One SAM template deploys it all." |
| 2:10 | Open your window at the planned time | "Khidki. Open it at the right time." |
