// Amazon Bedrock puts the computed plan into plain words. It never chooses the times.
import { createHash } from 'node:crypto';
import { cached } from './store.js';

let client;

const clock = (min) => {
  const h = Math.floor(min / 60) % 24;
  return `${h % 12 || 12}:${String(min % 60).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`;
};

export function facts(plan) {
  const worst = plan.outdoor.reduce((a, b) => (b.pm > a.pm ? b : a));
  return {
    airings: plan.airings.map((a) => ({
      at: `${a.start >= 1440 ? 'tomorrow' : 'today'} ${clock(a.start)}`,
      minutes: a.minutes, outdoorPm25: a.pm, outdoorTempC: a.temp,
    })),
    smokiestTime: { at: `${worst.min >= 1440 ? 'tomorrow' : 'today'} ${clock(worst.min)}`, outdoorPm25: worst.pm },
    averageIndoorCo2: { withPlan: plan.stats.plan.co2, windowsShut: plan.stats.shut.co2 },
    sensitivePersonAtHome: plan.room.sensitive,
    airPurifier: plan.room.purifier > 0,
  };
}

/** Every number in the reply must come from the plan (or be a fixed one such as PM2.5 or 24 hours). */
export function onlyKnownNumbers(text, input, airings) {
  const numbers = (s) => s.replace(/[०-९]/g, (d) => d.charCodeAt(0) - 0x966).replace(/(\d),(?=\d{3})/g, '$1').match(/\d+(\.\d+)?/g) ?? [];
  const known = new Set([...numbers(input), '2.5', '24', '2', String(airings)].map(Number));
  return numbers(text).every((n) => known.has(Number(n)));
}

async function ask(lang, input) {
  const { BedrockRuntimeClient, ConverseCommand } = await import('@aws-sdk/client-bedrock-runtime');
  client ??= new BedrockRuntimeClient({});
  const res = await client.send(new ConverseCommand({
    modelId: process.env.MODEL_ID,
    system: [{
      text: `You explain a window-opening plan to an Indian family in winter. Write 3 short sentences in ${
        lang === 'hi' ? 'simple everyday Hindi, in Devanagari script' : 'plain English'
      }. Say why these times were picked, when to keep windows shut, and one practical habit that helps. Copy times and numbers exactly as they appear in the JSON and never calculate new ones. Do not give medical advice. No lists, headings, markdown or emoji. If there are no airings, explain that outdoor air is too smoky or wet to be worth letting in.`,
    }],
    messages: [{ role: 'user', content: [{ text: input }] }],
    inferenceConfig: { maxTokens: 350, temperature: 0.3 },
  }));
  return res.output?.message?.content?.map((c) => c.text ?? '').join('').trim() ?? '';
}

export async function explain(plan, lang) {
  const input = JSON.stringify(facts(plan));
  const key = createHash('sha256').update(`v2|${process.env.MODEL_ID}|${lang}|${input}`).digest('hex');
  return cached(`ex:${key}`, 21600, async () => {
    for (let attempt = 0; attempt < 3; attempt++) {
      const text = await ask(lang, input);
      if (text && onlyKnownNumbers(text, input, plan.airings.length)) return text;
      console.warn('explanation rejected, attempt', attempt + 1);
    }
    throw new Error('no usable explanation');
  });
}
