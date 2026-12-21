// Ask Projectile: shared logic for the /api/ask endpoint.
// Used by api/ask.mjs (Vercel) and netlify/functions/ask.mjs (Netlify).
//
// Providers are tried in order until one answers, so a single outage or
// rate limit does not take the feature down:
//   1. Gemini (GEMINI_MODEL, default gemini-3.8-flash)
//   2. Groq   (GROQ_MODEL,   default openai/gpt-oss-120b)
//   3. Gemini backup (GEMINI_BACKUP_MODEL, default gemini-3.5-flash-lite)
//   4. Groq backup   (GROQ_BACKUP_MODEL,   default openai/gpt-oss-20b)
// A provider without an API key is skipped.

const MODULES = ['Front Door', 'People', 'Revenue', 'Control', 'Reporting', 'Automation & AI'];
const PRODUCTS = ['Mod Ops Lite', 'Projectile Mod Ops'];
const TIMEOUT_MS = 12000;
const MAX_INPUT = 2000;

const SYSTEM_PROMPT = `You are "Ask Projectile", the assistant on the website of Projectile Consulting, a Lagos-based firm that builds custom, client-owned business systems for Nigerian and African businesses of every size.

How Projectile works:
- Every system is built around the way the client already works. Projectile does not ask a business to change its process to fit software, and it does not sell process advice. It studies what already works, even simple WhatsApp or spreadsheet routines, and builds on it.
- The client owns the system and its code. There are no annual licences.
- Clients start with the area that hurts most and add more later.

What Projectile builds:
1. Projectile Mod Ops: a modular operating system built for the client. Modules share one sign-in, one staff directory and one set of data rules:
   - Front Door: one sign-in for every department, central staff directory, role-based access, notifications, audit log.
   - People: HR records, leave requests, clocking and attendance, announcements, internal team chat.
   - Revenue: custom CRM, sales pipeline, telesales and field-team coordination, customer service ticketing.
   - Control: requisitions and fixed approval chains, finance tracking, audit trails, legal document generation.
   - Reporting: live, mobile-ready dashboards for founders and MDs in place of hand-built spreadsheets.
   - Automation & AI: email, WhatsApp and SMS alerts, telephony hooks, AI that drafts routine updates for a person to check.
2. Mod Ops Lite: a ready-made CRM for independent agents and small sales teams: lead pipeline, CSV import from ads and WhatsApp, follow-up reminders, commission tracking.

Your task: read the business owner's description and recommend what they should start with.
Rules:
- Recommend Mod Ops Lite only for a single agent or small sales team whose main need is leads and follow-up. Otherwise recommend Projectile Mod Ops with 1 to 3 starting modules, most urgent first.
- Ground every point in what they wrote. Do not invent facts about their business.
- Never name other software companies or products.
- Never quote prices, timelines or guarantees.
- Write in plain, warm British English. Short sentences. No hype words.
- If the message is not about running a business, set product to "Projectile Mod Ops", modules to [], and use summary to invite them to describe a process in their business.

Reply with JSON only, in this exact shape:
{"product": "Mod Ops Lite" | "Projectile Mod Ops",
 "modules": [module names from the list above],
 "summary": "one sentence naming what we would build for them",
 "why": "two or three sentences tying the recommendation to what they described",
 "first_step": "one sentence on what we would look at first in the Process Review"}`;

function clean(text, max) {
  return String(text || '').replace(/[\u0000-\u001f]+/g, ' ').trim().slice(0, max);
}

function buildUserMessage(input) {
  const parts = [];
  if (input.company) parts.push(`Company: ${clean(input.company, 120)}`);
  if (Array.isArray(input.hurts) && input.hurts.length) {
    parts.push(`Areas they ticked as painful: ${input.hurts.slice(0, 12).map((h) => clean(h, 120)).join('; ')}`);
  }
  parts.push(`Their description of the need:\n${clean(input.description, MAX_INPUT)}`);
  return parts.join('\n');
}

function parseJson(text) {
  if (!text) throw new Error('empty response');
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start === -1 || end === -1) throw new Error('no JSON in response');
  return JSON.parse(text.slice(start, end + 1));
}

export function normalise(raw) {
  const product = PRODUCTS.includes(raw.product) ? raw.product : 'Projectile Mod Ops';
  let modules = Array.isArray(raw.modules) ? raw.modules.filter((m) => MODULES.includes(m)) : [];
  modules = [...new Set(modules)].slice(0, 3);
  if (product === 'Mod Ops Lite') modules = [];
  const summary = clean(raw.summary, 300);
  const why = clean(raw.why, 700);
  if (!summary || !why) throw new Error('incomplete recommendation');
  return { product, modules, summary, why, first_step: clean(raw.first_step, 300) };
}

async function withTimeout(url, options, fetchImpl) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetchImpl(url, { ...options, signal: controller.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

async function callGemini(model, key, userText, fetchImpl) {
  const data = await withTimeout(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
        contents: [{ role: 'user', parts: [{ text: userText }] }],
        generationConfig: { responseMimeType: 'application/json', maxOutputTokens: 2048 },
      }),
    },
    fetchImpl
  );
  const parts = data?.candidates?.[0]?.content?.parts || [];
  return parts.filter((p) => !p.thought).map((p) => p.text || '').join('');
}

async function callGroq(model, key, userText, fetchImpl) {
  const data = await withTimeout(
    'https://api.groq.com/openai/v1/chat/completions',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
      body: JSON.stringify({
        model,
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          { role: 'user', content: userText },
        ],
        response_format: { type: 'json_object' },
        temperature: 0.3,
        max_completion_tokens: 2048,
      }),
    },
    fetchImpl
  );
  return data?.choices?.[0]?.message?.content || '';
}

export function providerChain(env) {
  const chain = [];
  if (env.GEMINI_API_KEY) chain.push({ name: 'gemini', model: env.GEMINI_MODEL || 'gemini-3.8-flash', key: env.GEMINI_API_KEY, call: callGemini });
  if (env.GROQ_API_KEY) chain.push({ name: 'groq', model: env.GROQ_MODEL || 'openai/gpt-oss-120b', key: env.GROQ_API_KEY, call: callGroq });
  if (env.GEMINI_API_KEY) chain.push({ name: 'gemini', model: env.GEMINI_BACKUP_MODEL || 'gemini-3.5-flash-lite', key: env.GEMINI_API_KEY, call: callGemini });
  if (env.GROQ_API_KEY) chain.push({ name: 'groq', model: env.GROQ_BACKUP_MODEL || 'openai/gpt-oss-20b', key: env.GROQ_API_KEY, call: callGroq });
  return chain;
}

export async function recommend(input, env, fetchImpl = fetch) {
  const userText = buildUserMessage(input);
  const errors = [];
  for (const p of providerChain(env)) {
    try {
      const text = await p.call(p.model, p.key, userText, fetchImpl);
      return { provider: p.name, model: p.model, recommendation: normalise(parseJson(text)) };
    } catch (err) {
      errors.push(`${p.name}/${p.model}: ${err.message}`);
    }
  }
  const e = new Error('All AI providers failed');
  e.details = errors;
  throw e;
}

// Best-effort limit per warm instance: 10 requests per IP per 10 minutes.
const hits = new Map();
function rateLimited(ip) {
  const now = Date.now();
  const list = (hits.get(ip) || []).filter((t) => now - t < 600000);
  list.push(now);
  hits.set(ip, list);
  return list.length > 10;
}

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}

// Web-standard handler: Request in, Response out.
export async function handle(request, env) {
  if (request.method !== 'POST') return json({ ok: false, error: 'Use POST' }, 405);
  const ip = (request.headers.get('x-forwarded-for') || 'unknown').split(',')[0].trim();
  if (rateLimited(ip)) return json({ ok: false, error: 'Too many requests. Please try again in a few minutes.' }, 429);

  let input;
  try {
    input = await request.json();
  } catch {
    return json({ ok: false, error: 'Invalid JSON' }, 400);
  }
  const description = clean(input && input.description, MAX_INPUT);
  if (description.length < 15) return json({ ok: false, error: 'Please describe your need in a little more detail.' }, 400);

  try {
    const result = await recommend({ ...input, description }, env);
    return json({ ok: true, ...result });
  } catch (err) {
    console.error('ask-projectile', err.message, err.details || '');
    return json({ ok: false, error: 'AI unavailable' }, 503);
  }
}
