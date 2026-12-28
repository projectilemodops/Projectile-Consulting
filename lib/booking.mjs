// /api/book: validates a booking and forwards it to the Google Apps Script web app,
// which writes it to the Google Sheet and sends the emails.
// Needs BOOKING_WEBHOOK_URL (the Apps Script web app URL) and BOOKING_SECRET.
import { json, clean, rateLimited, readJson, lagosToday } from './http.mjs';

export const SLOTS = ['09:00', '10:00', '11:00', '12:00', '13:00', '14:00', '15:00', '16:00'];
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function addDays(iso, n) {
  const d = new Date(iso + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

// Returns { ok, errors, value }. `errors` names the fields that need fixing.
export function validateBooking(input, now = new Date()) {
  const b = input || {};
  const v = {
    name: clean(b.name, 100),
    company: clean(b.company, 120),
    email: clean(b.email, 160).toLowerCase(),
    whatsapp: clean(b.whatsapp, 30),
    preferred_date: clean(b.preferred_date, 10),
    preferred_time: clean(b.preferred_time, 5),
    pain_points: Array.isArray(b.pain_points) ? b.pain_points.slice(0, 12).map((p) => clean(p, 120)).filter(Boolean) : [],
    need: clean(b.need, 2000),
    suggested_system: clean(b.suggested_system, 60),
    suggested_modules: Array.isArray(b.suggested_modules) ? b.suggested_modules.slice(0, 6).map((m) => clean(m, 40)) : [],
    suggestion_summary: clean(b.suggestion_summary, 400),
    source: b.source === 'chat' ? 'Ask Projectile chat' : 'Booking form',
    transcript: clean(b.transcript, 12000),
  };
  const errors = [];
  if (v.name.length < 2) errors.push('name');
  if (!v.company) errors.push('company');
  if (!EMAIL_RE.test(v.email)) errors.push('email');
  const digits = v.whatsapp.replace(/\D/g, '');
  if (digits.length < 7 || digits.length > 15) errors.push('whatsapp');
  const today = lagosToday(now).iso;
  const d = /^\d{4}-\d{2}-\d{2}$/.test(v.preferred_date) ? new Date(v.preferred_date + 'T12:00:00Z') : null;
  if (!d || isNaN(d) || v.preferred_date <= today || v.preferred_date > addDays(today, 90) || [0, 6].includes(d.getUTCDay())) {
    errors.push('preferred_date');
  }
  if (!SLOTS.includes(v.preferred_time)) errors.push('preferred_time');
  return { ok: errors.length === 0, errors, value: v };
}

export function readableSlot(date, time) {
  const d = new Date(date + 'T12:00:00Z');
  const day = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(d);
  const [h] = time.split(':').map(Number);
  const hour = h === 12 ? '12pm' : h > 12 ? `${h - 12}pm` : `${h}am`;
  return `${day}, ${hour} (Lagos time)`;
}

export function reference(now = new Date()) {
  const ymd = lagosToday(now).iso.replace(/-/g, '').slice(2);
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `PR-${ymd}-${rand}`;
}

// GET /api/book shows whether bookings are set up, without revealing any values.
export async function bookingStatus(env, fetchImpl = fetch) {
  const status = {
    BOOKING_WEBHOOK_URL: env.BOOKING_WEBHOOK_URL ? 'set' : 'missing',
    BOOKING_SECRET: env.BOOKING_SECRET ? 'set' : 'missing',
    url_looks_right: Boolean(env.BOOKING_WEBHOOK_URL && /^https:\/\/script\.google\.com\/macros\/s\/[^/]+\/exec$/.test(env.BOOKING_WEBHOOK_URL.trim())),
    sheet_script: 'not checked',
  };
  if (env.BOOKING_WEBHOOK_URL) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
      const res = await fetchImpl(env.BOOKING_WEBHOOK_URL.trim(), { redirect: 'follow', signal: controller.signal });
      const text = await res.text();
      status.script_version = Number((text.match(/"version":\s*(\d+)/) || [])[1]) || 1;
      status.sheet_script = /Projectile bookings/.test(text) ? 'reachable' : `unexpected reply (HTTP ${res.status}) - check "Who has access" is Anyone`;
    } catch (err) {
      status.sheet_script = `unreachable: ${err.message}`;
    } finally {
      clearTimeout(timer);
    }
  }
  status.ready = status.BOOKING_WEBHOOK_URL === 'set' && status.BOOKING_SECRET === 'set' && status.sheet_script === 'reachable';
  return json(status);
}

export async function handleBook(request, env, fetchImpl = fetch) {
  if (request.method === 'GET') return bookingStatus(env, fetchImpl);
  if (request.method !== 'POST') return json({ ok: false, error: 'Use POST' }, 405);
  if (rateLimited(request, 'book', 5, 3600000)) return json({ ok: false, error: 'Too many bookings from this connection. Please message us on WhatsApp.' }, 429);
  const input = await readJson(request);
  const check = validateBooking(input);
  if (!check.ok) return json({ ok: false, error: 'invalid', fields: check.errors }, 400);
  if (!env.BOOKING_WEBHOOK_URL || !env.BOOKING_SECRET) return json({ ok: false, error: 'booking_unavailable', reason: 'not_configured' }, 503);

  const payload = { ...check.value, reference: reference(), slot_label: readableSlot(check.value.preferred_date, check.value.preferred_time), secret: env.BOOKING_SECRET.trim() };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25000);
  try {
    // Apps Script answers a POST with a redirect; fetch follows it with a GET, which returns the result.
    const res = await fetchImpl(env.BOOKING_WEBHOOK_URL.trim(), {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload),
      redirect: 'follow',
      signal: controller.signal,
    });
    const data = await res.json().catch(() => null);
    if (!res.ok || !data || !data.ok) throw new Error((data && data.error) || `HTTP ${res.status}`);
    return json({ ok: true, reference: payload.reference, slot_label: payload.slot_label, email: check.value.email });
  } catch (err) {
    console.error('book', err.message);
    const reason = err.name === 'AbortError' ? 'sheet_timeout' : err.message === 'unauthorised' ? 'secret_mismatch' : 'sheet_error: ' + String(err.message).slice(0, 80);
    return json({ ok: false, error: 'booking_unavailable', reason }, 503);
  } finally {
    clearTimeout(timer);
  }
}
