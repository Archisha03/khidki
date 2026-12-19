// Amazon Bedrock rewords facts we have already computed. It never chooses times or adds advice.
// If its reply fails the checks, or Bedrock is unavailable, the reader gets our own wording instead.
import { createHash } from 'node:crypto';
import { cached } from './store.js';

let client;

const digits = (min) => {
  const h = Math.floor(min / 60) % 24;
  return { h, text: `${h % 12 || 12}:${String(min % 60).padStart(2, '0')}` };
};

function when(min, lang) {
  const { h, text } = digits(min);
  const tomorrow = min >= 1440;
  if (lang !== 'hi') return `${tomorrow ? 'tomorrow' : 'today'} at ${text} ${h < 12 ? 'am' : 'pm'}`;
  const part = h < 4 || h >= 20 ? 'रात' : h < 12 ? 'सुबह' : h < 16 ? 'दोपहर' : 'शाम';
  return `${tomorrow ? 'कल' : 'आज'} ${part} ${text} बजे`;
}

const cleanest = (plan) => plan.airings.reduce((a, b) => (a && a.pm <= b.pm ? a : b), undefined);

/** The whole explanation as plain sentences, in either language. */
export function facts(plan, lang) {
  const hi = lang === 'hi';
  const best = cleanest(plan);
  if (!best) {
    return [hi
      ? 'अगले 24 घंटे खिड़की बंद रखें, क्योंकि बाहर धुआँ या बारिश इतनी है कि खोलने का फ़ायदा नहीं।'
      : 'Keep the window shut for the next 24 hours, because the air outside is too smoky or wet for opening it to be worth it.'];
  }
  const lines = [hi
    ? `सबसे साफ़ हवा के लिए खिड़की ${when(best.start, lang)} ${best.minutes} मिनट के लिए खोलें, जब बाहर PM2.5 करीब ${best.pm} होगा।`
    : `The cleanest time to open the window is ${when(best.start, lang)}, for ${best.minutes} minutes, when outdoor PM2.5 is about ${best.pm}.`];

  const worst = plan.outdoor.reduce((a, b) => (b.pm > a.pm ? b : a));
  const planned = plan.airings.some((a) => worst.min >= a.start && worst.min < a.start + a.minutes);
  if (!planned) {
    lines.push(hi
      ? `${when(worst.min, lang)} के आसपास खिड़की बंद रखें, क्योंकि तब PM2.5 सबसे ज़्यादा, करीब ${worst.pm} होगा।`
      : `Keep it shut around the smokiest time, ${when(worst.min, lang)}, when outdoor PM2.5 reaches about ${worst.pm}.`);
  }
  const { plan: ours, shut } = plan.stats;
  lines.push(hi
    ? `पूरी योजना अपनाने से कमरे में औसत CO₂ करीब ${ours.co2} ppm रहेगा, जबकि खिड़की हमेशा बंद रखने पर यह ${shut.co2} ppm होगा।`
    : `Following the whole plan keeps average indoor CO₂ near ${ours.co2} ppm, compared with ${shut.co2} ppm if the window stays shut.`);
  return lines;
}

const plain = (s) => s
  .replace(/[०-९]/g, (d) => d.charCodeAt(0) - 0x966)
  .replace(/(\d),(?=\d{3})/g, '$1');
const numbers = (s) => (plain(s).match(/\d+(\.\d+)?/g) ?? []).map(Number);

/** A reply may only use numbers from the facts, and must keep the recommended time. */
export function isFaithful(text, lines, plan) {
  const known = new Set([...numbers(lines.join(' ')), 2.5, 2]); // 2 is for "CO2"
  if (!numbers(text).every((n) => known.has(n))) return false;
  const best = cleanest(plan);
  if (!best) return true;
  const [hour, minute] = digits(best.start).text.split(':');
  return new RegExp(`(^|\\D)${hour}${minute === '00' ? '(\\D|$)' : `:${minute}`}`).test(plain(text));
}

async function ask(lines, lang, temperature) {
  const { BedrockRuntimeClient, ConverseCommand } = await import('@aws-sdk/client-bedrock-runtime');
  client ??= new BedrockRuntimeClient({});
  const res = await client.send(new ConverseCommand({
    modelId: process.env.MODEL_ID,
    system: [{
      text: `Reword the facts you are given as a warm, natural message to a family, in ${
        lang === 'hi' ? 'simple everyday Hindi, in Devanagari script' : 'plain English'
      }. Use one short sentence per fact, in the same order. Keep every time and number exactly as written. Add nothing: no advice, tips, habits, reasons, rules or other times. No lists, headings, markdown, greeting or emoji.`,
    }],
    messages: [{ role: 'user', content: [{ text: lines.join('\n') }] }],
    inferenceConfig: { maxTokens: 350, temperature },
  }));
  return res.output?.message?.content?.map((c) => c.text ?? '').join('').trim() ?? '';
}

export async function explain(plan, lang) {
  const lines = facts(plan, lang);
  const key = createHash('sha256').update(`v3|${process.env.MODEL_ID}|${lang}|${lines.join('|')}`).digest('hex');
  try {
    const text = await cached(`ex:${key}`, 21600, async () => {
      for (const temperature of [0.2, 0.5]) {
        const reply = await ask(lines, lang, temperature);
        if (reply && isFaithful(reply, lines, plan)) return reply;
        console.warn('explanation rejected:', reply);
      }
      throw new Error('no faithful reply');
    });
    return { text, source: 'bedrock' };
  } catch (err) {
    console.error('explain fell back', err.name, err.message);
    return { text: lines.join(' '), source: 'plan' };
  }
}
