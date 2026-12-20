# Submission draft

## Writeup

**Who it is for.** A parent in Delhi, on a December morning. The room has been shut all night, so they open the window at 7 am as usual, when the street is smoky. Khidki tells them whether to wait, until when, and for how long.

**Problem.** In a north Indian winter you choose between a stuffy room and a smoky one. AQI apps give a number, not a decision. Many homes air out in the early morning, when pollution is often high.

**Build.** Khidki takes your city and room and tells you when to open the window and for how long. It simulates CO₂ and PM2.5 in the room every 5 minutes for 24 hours, then searches for the openings that best balance smoke, stuffiness and cold. For Delhi on 20 December, the air let in by its plan averaged 78 µg/m³ of PM2.5, against 108 for opening from 7 to 8 am. Estimated average CO₂ was 2,280 ppm, against 2,760. The page works in English and Hindi and can add the times to your calendar.

**Where AWS fits.** One SAM template deploys everything. API Gateway and Lambda serve the site and run the model. DynamoDB caches forecasts and explanations. Amazon Nova Lite on Bedrock explains the plan in English or Hindi from the computed numbers; it never chooses the times, and replies with numbers that are not in the plan are rejected. If no reply passes, Khidki shows its own wording. Nova worked on 19 December, when the video was recorded; AWS has since restricted Bedrock on this account, so the live site currently shows Khidki's own wording.

**How far to trust it.** We have not validated it against sensors. We stress-tested it in eight cities: with the room, weights and forecast all wrong at once, the best time stayed within two hours in 70% of trials. The page shows a range of start times where there is one.

**AI tools used.** Claude Code for coding, drafting, recording and editing the demo video. Amazon Nova Lite inside the app. Amazon Polly (Kajal voice) for the voiceover.

**Credits.** The video intro was animated with Claude Code, following the [explainer-engaging](https://github.com/Barty-Bart/motion-graphics) skill by Barty-Bart (MIT). Forecasts are from Open-Meteo and CAMS; the README lists every source.

## Video script (2:29)

The times match the final video. The numbers are from the clips recorded on 19 December, so read them as written.

| Time | On screen | Say |
|---|---|---|
| 0:00 | Animated intro | "Shut the window all night, and the room gets stuffy. Open it in the morning, and smoke comes in." |
| 0:07 |  | "So when should you open it? This is Khidki." |
| 0:12 | The recommendation | "I tell it my city and my room. For Delhi, it says tomorrow at 1:45 pm, for 30 minutes, when the air is cleanest." |
| 0:26 | Play the day, then test 8:30 pm | "This is the next 24 hours. The sky and smoke follow the forecast, and the window opens whenever Khidki says to." |
| 0:44 |  | "If I try 8:30 in the evening instead, it shows me PM2.5 of 185, against 61 at the best time." |
| 0:55 | The two charts | "Here is the smoke forecast, and here is my room. Orange is the window always shut." |
| 1:03 |  | "Blue is the plan, with carbon dioxide dropping at every opening." |
| 1:12 | Changing the room | "Every room is different. With four people, a smaller window, or someone with asthma at home, the plan changes." |
| 1:28 | The comparison table | "Compared with opening from 7 to 8 am, the air I let in is cleaner, and the room is fresher. These are estimates, not measurements." |
| 1:43 | Calendar, AI, Hindi | "I can add the times to my calendar." |
| 1:46 |  | "Amazon Nova, on Bedrock, explains the plan in English or Hindi." |
| 1:55 |  | "It only rewords Khidki's numbers. It never picks the times." |
| 2:05 | How it runs on AWS | "It all runs on AWS. API Gateway and Lambda serve the site and run the model." |
| 2:13 |  | "DynamoDB caches the forecasts. One SAM template deploys everything." |
| 2:25 | Ending | "Khidki. Open your window at the right time." |
