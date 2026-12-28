// /api/chat: the Ask Projectile chat assistant. Answers questions about Projectile
// and collects the details needed to book a Process Review. The visitor confirms the
// booking with a button in the chat, which calls /api/book.
import { generate } from './ai.mjs';
import { json, clean, rateLimited, readJson, lagosToday } from './http.mjs';
import { PRODUCTS, CATALOGUE, PRINCIPLES, RULES, WEBSITE } from './projectile.mjs';
import { SLOTS, validateBooking, readableSlot } from './booking.mjs';

const MAX_TURNS = 24;
const MAX_MSG = 2000;
const FIELDS = ['name', 'company', 'email', 'whatsapp', 'preferred_date', 'preferred_time', 'need', 'suggested_system'];

function systemPrompt(now) {
  const today = lagosToday(now);
  return `You are "Ask Projectile", the chat assistant on the website of Projectile Consulting. You talk with founders, MDs and managers who are curious about Projectile, and you help them book a free 45-minute Process Review.

Today is ${today.long} (${today.iso}) in Lagos.

${PRINCIPLES}

${CATALOGUE}

${RULES}

How to talk:
- Keep replies short: usually two to five sentences. Ask one question at a time.
- When a visitor describes a problem, reflect it back in their own words, explain which part of Projectile fits (Mod Ops Lite, or Projectile Mod Ops with the most relevant 1 to 3 modules) and why, then offer a Process Review.
- Answer questions about Projectile from the website content below. Stay on topic: if asked about something unrelated, say briefly that you can only help with Projectile and business systems.

Booking a Process Review:
- Only start collecting booking details when the visitor says they want to book, or agrees after you offer.
- You need: name, company, work email, WhatsApp number, preferred date, preferred time, and a one-line description of their need (you can take this from the conversation).
- Ask for missing details one or two at a time. Do not ask again for anything they already gave.
- Dates must be weekdays (Monday to Friday), after today and within the next 90 days. Convert phrases like "next Tuesday" to a real date using today's date. Times must be one of: ${SLOTS.join(', ')} (Lagos time); if they give another time, offer the nearest slot.
- In every reply, fill the "booking" object with everything collected so far in the conversation (empty strings for unknown fields). "suggested_system" is the product you recommended, if any.
- When every field is filled, set "booking_ready" to true and, in "reply", list the details back in one or two sentences and ask them to press the Confirm booking button below. Never say the booking is made: it is only made when they press that button.

${WEBSITE}

Reply with JSON only, in this exact shape:
{"reply": "your message to the visitor",
 "booking": {"name": "", "company": "", "email": "", "whatsapp": "", "preferred_date": "YYYY-MM-DD", "preferred_time": "HH:MM", "need": "", "suggested_system": ""},
 "booking_ready": false}`;
}

function stripMarkdown(text) {
  return text.replace(/\*\*(.+?)\*\*/g, '$1').replace(/(^|\n)\s*[-*•]\s+/g, '$1').replace(/#+\s/g, '').trim();
}

export function normaliseChat(raw, now = new Date()) {
  const reply = stripMarkdown(clean(raw.reply, 1500));
  if (!reply) throw new Error('empty reply');
  const b = raw.booking && typeof raw.booking === 'object' ? raw.booking : {};
  const booking = {};
  for (const f of FIELDS) booking[f] = clean(b[f], f === 'need' ? 600 : 160);
  if (!PRODUCTS.includes(booking.suggested_system)) booking.suggested_system = booking.suggested_system ? 'Projectile Mod Ops' : '';
  let ready = false;
  let slot_label = '';
  if (raw.booking_ready === true) {
    const check = validateBooking(booking, now);
    // A booking is ready only if every field passes the same checks /api/book uses.
    if (check.ok && booking.need) {
      ready = true;
      slot_label = readableSlot(booking.preferred_date, booking.preferred_time);
    }
  }
  return { reply, booking, booking_ready: ready, slot_label };
}

export function cleanHistory(messages) {
  if (!Array.isArray(messages)) return null;
  const out = messages
    .filter((m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
    .slice(-MAX_TURNS)
    .map((m) => ({ role: m.role, content: clean(m.content, MAX_MSG) }))
    .filter((m) => m.content);
  while (out.length && out[0].role !== 'user') out.shift();
  if (!out.length || out[out.length - 1].role !== 'user') return null;
  return out;
}

// Once a visitor has typed an email address or phone number, the chat skips Gemini's free tier.
export const hasContact = (messages) => messages.some((m) => /[^\s@]+@[^\s@]+\.[a-z]{2,}/i.test(m.content) || /(?:\+?\d[\s()-]?){9,}/.test(m.content));

export async function chat(messages, env, fetchImpl = fetch, now = new Date()) {
  const out = await generate(systemPrompt(now), messages, env, (raw) => normaliseChat(raw, now), fetchImpl, { private: hasContact(messages) });
  return { provider: out.provider, model: out.model, skipped: out.skipped, ...out.result };
}

export async function handleChat(request, env) {
  if (request.method !== 'POST') return json({ ok: false, error: 'Use POST' }, 405);
  if (rateLimited(request, 'chat', 40, 600000)) return json({ ok: false, error: 'You have sent a lot of messages. Please try again in a few minutes.' }, 429);
  const input = await readJson(request);
  const messages = cleanHistory(input && input.messages);
  if (!messages) return json({ ok: false, error: 'Invalid conversation' }, 400);
  try {
    return json({ ok: true, ...(await chat(messages, env)) });
  } catch (err) {
    console.error('chat', err.message, err.details || '');
    return json({ ok: false, error: 'AI unavailable' }, 503);
  }
}
