// /api/ask: suggests where a business should start, from the booking form.
import { generate } from './ai.mjs';
import { json, clean, rateLimited, readJson } from './http.mjs';
import { MODULES, PRODUCTS, CATALOGUE, PRINCIPLES, RULES } from './projectile.mjs';

const MAX_INPUT = 2000;

const SYSTEM_PROMPT = `You are "Ask Projectile", the assistant on the website of Projectile Consulting, a Lagos-based firm that builds custom, client-owned business systems for Nigerian and African businesses of every size.

${PRINCIPLES}

${CATALOGUE}

${RULES}

Your task: read the business owner's description and the areas they ticked, and recommend what they should start with.
- Recommend Mod Ops Lite (the ready-made sales system) only for a solo seller or small sales team whose main need is leads and follow-up. Otherwise recommend Projectile Mod Ops with 1 to 3 starting modules, most urgent first.
- Ground every point in what they wrote.
- If the message is not about running a business, set product to "Projectile Mod Ops", modules to [], and use summary to invite them to describe a process in their business.

Reply with JSON only, in this exact shape:
{"product": "Mod Ops Lite" | "Projectile Mod Ops",
 "modules": [module names from the list above],
 "summary": "one sentence naming what we would build for them",
 "why": "two or three sentences tying the recommendation to what they described",
 "first_step": "one sentence on what we would look at first in the Process Review"}`;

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

function userMessage(input) {
  const parts = [];
  if (input.company) parts.push(`Company: ${clean(input.company, 120)}`);
  if (Array.isArray(input.hurts) && input.hurts.length) {
    parts.push(`Areas they ticked as painful: ${input.hurts.slice(0, 12).map((h) => clean(h, 120)).join('; ')}`);
  }
  parts.push(`Their description of the need:\n${clean(input.description, MAX_INPUT)}`);
  return parts.join('\n');
}

export async function recommend(input, env, fetchImpl = fetch) {
  const out = await generate(SYSTEM_PROMPT, [{ role: 'user', content: userMessage(input) }], env, normalise, fetchImpl);
  return { provider: out.provider, model: out.model, skipped: out.skipped, recommendation: out.result };
}

export async function handle(request, env) {
  if (request.method !== 'POST') return json({ ok: false, error: 'Use POST' }, 405);
  if (rateLimited(request, 'ask', 10, 600000)) return json({ ok: false, error: 'Too many requests. Please try again in a few minutes.' }, 429);
  const input = await readJson(request);
  if (!input) return json({ ok: false, error: 'Invalid JSON' }, 400);
  const description = clean(input.description, MAX_INPUT);
  if (description.length < 15) return json({ ok: false, error: 'Please describe your need in a little more detail.' }, 400);
  try {
    return json({ ok: true, ...(await recommend({ ...input, description }, env)) });
  } catch (err) {
    console.error('ask', err.message, err.details || '');
    return json({ ok: false, error: 'AI unavailable' }, 503);
  }
}
