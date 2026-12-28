// /api/diagnose: runs the Free Business Diagnosis.
//   next    the consultant's note on the last answer and the next question
//   brief   the first diagnosis: free, no registration (3 a day per connection)
//   report  the full diagnosis, for someone who registers or holds a pass
//   save    writes the finished diagnosis to the Google Sheet and sends the emails
// Contact details are never sent to an AI provider.
import crypto from 'node:crypto';
import { generate } from './ai.mjs';
import { json, clean, rateLimited, readJson } from './http.mjs';
import { STAGES, cleanAnswers, nextPrompt, normaliseNext, plainNext, briefPrompt, normaliseBrief, reportPrompt, normaliseReport, userMessage } from './diagnosis.mjs';

export const EXTRA_SESSIONS = 2;
const PASS_DAYS = 60;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PRIVATE = { private: true };

// ---------- signing ----------
const key = (env) => (env.BOOKING_SECRET ? crypto.createHash('sha256').update(`${env.BOOKING_SECRET.trim()}|diagnosis`).digest() : null);
function sign(env, text) {
  const k = key(env);
  return k ? crypto.createHmac('sha256', k).update(text).digest('base64url') : '';
}
function signed(env, text, sig) {
  const good = sign(env, text);
  if (!good || typeof sig !== 'string') return false;
  const a = Buffer.from(sig); const b = Buffer.from(good);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
export function makePass(env, contact, left, now = Date.now()) {
  const body = Buffer.from(JSON.stringify({ c: contact, left, exp: now + PASS_DAYS * 864e5 })).toString('base64url');
  const sig = sign(env, `pass|${body}`);
  return sig ? `${body}.${sig}` : '';
}
export function readPass(env, pass, now = Date.now()) {
  if (typeof pass !== 'string' || pass.length > 2000) return null;
  const [body, sig] = pass.split('.');
  if (!body || !signed(env, `pass|${body}`, sig)) return null;
  try {
    const p = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    return p.exp > now ? p : null;
  } catch { return null; }
}

export function cleanContact(raw) {
  const c = raw || {};
  const v = { name: clean(c.name, 100), company: clean(c.company, 120), email: clean(c.email, 160).toLowerCase(), whatsapp: clean(c.whatsapp, 30) };
  const errors = [];
  if (v.name.length < 2) errors.push('name');
  if (!v.company) errors.push('company');
  if (!EMAIL_RE.test(v.email)) errors.push('email');
  const digits = v.whatsapp.replace(/\D/g, '');
  if (digits.length < 7 || digits.length > 15) errors.push('whatsapp');
  return { value: v, errors };
}

// ---------- the Google Sheet ----------
async function callSheet(env, payload, fetchImpl, ms) {
  if (!env.BOOKING_WEBHOOK_URL || !env.BOOKING_SECRET) throw new Error('sheet not configured');
  const res = await fetchImpl(env.BOOKING_WEBHOOK_URL.trim(), {
    method: 'POST', redirect: 'follow', signal: AbortSignal.timeout(ms),
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ ...payload, secret: env.BOOKING_SECRET.trim() }),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data || !data.ok) throw new Error((data && data.error) || `HTTP ${res.status}`);
  return data;
}

let bankCache = { at: 0, ideas: [] };
export function clearBank() { bankCache = { at: 0, ideas: [] }; }
async function ideaBank(env, fetchImpl) {
  if (Date.now() - bankCache.at < 600000) return bankCache.ideas;
  let ideas = bankCache.ideas;
  try {
    const data = await callSheet(env, { type: 'ideas' }, fetchImpl, 5000);
    ideas = (Array.isArray(data.ideas) ? data.ideas : []).slice(0, 300)
      .map((i) => ({ title: clean(i.title, 80), idea: clean(i.idea, 600), use_when: clean(i.use_when, 300) }))
      .filter((i) => i.title && i.idea);
  } catch (err) {
    console.error('idea bank', err.message); // the starter ideas still apply
  }
  bankCache = { at: Date.now(), ideas };
  return ideas;
}

// ---------- the endpoint ----------
export async function handleDiagnose(request, env, fetchImpl = fetch) {
  if (request.method !== 'POST') return json({ ok: false, error: 'Use POST' }, 405);
  const input = await readJson(request);
  const answers = cleanAnswers(input && input.answers);
  if (!answers) return json({ ok: false, error: 'Please give a little more detail.' }, 400);
  const complete = answers.length === STAGES.length;

  if (input.action === 'next') {
    if (rateLimited(request, 'diag-next', 40, 3600000)) return json({ ok: true, ...plainNext(answers) });
    try {
      const out = await generate(nextPrompt(answers), userMessage(answers), env, (raw) => normaliseNext(raw, answers), fetchImpl, PRIVATE);
      return json({ ok: true, ...out.result });
    } catch (err) {
      console.error('diagnose next', err.message, err.details || '');
      return json({ ok: true, ...plainNext(answers) });
    }
  }

  if (!complete) return json({ ok: false, error: 'Please answer all the questions first.' }, 400);
  const answersText = JSON.stringify(answers);

  if (input.action === 'brief') {
    const pass = readPass(env, input.pass);
    if (pass && pass.left < 1) return json({ ok: false, error: 'used_up' }, 403);
    if (!pass && rateLimited(request, 'diag-free', 3, 86400000)) return json({ ok: false, error: 'free_used' }, 403);
    try {
      const out = await generate(briefPrompt(answers, await ideaBank(env, fetchImpl)), userMessage(answers), env, (raw) => normaliseBrief(raw, answers), fetchImpl, PRIVATE);
      return json({ ok: true, brief: out.result, sig: sign(env, `brief|${answersText}|${JSON.stringify(out.result)}`), ...(pass ? { pass: makePass(env, pass.c, pass.left - 1), left: pass.left - 1 } : {}) });
    } catch (err) {
      console.error('diagnose brief', err.message, err.details || '');
      return json({ ok: false, error: 'busy' }, 503);
    }
  }

  const brief = input.brief;
  if (!brief || !signed(env, `brief|${answersText}|${JSON.stringify(brief)}`, input.sig)) return json({ ok: false, error: 'expired' }, 400);

  if (input.action === 'report') {
    if (rateLimited(request, 'diag-report', 8, 3600000)) return json({ ok: false, error: 'busy' }, 429);
    const held = readPass(env, input.pass);
    let contact = held && held.c;
    if (!held) {
      const check = cleanContact(input.contact);
      if (check.errors.length) return json({ ok: false, error: 'invalid', fields: check.errors }, 400);
      contact = check.value;
    }
    const pass = held ? input.pass : makePass(env, contact, EXTRA_SESSIONS);
    let report = null;
    try {
      const out = await generate(reportPrompt(answers, brief, await ideaBank(env, fetchImpl)), userMessage(answers), env, (raw) => normaliseReport(raw, answers, brief), fetchImpl, PRIVATE);
      report = out.result;
    } catch (err) {
      console.error('diagnose report', err.message, err.details || '');
    }
    return json({ ok: true, report, pass, left: held ? held.left : EXTRA_SESSIONS, save_sig: sign(env, `save|${answersText}|${JSON.stringify(brief)}|${JSON.stringify(report)}`) });
  }

  if (input.action === 'save') {
    if (rateLimited(request, 'diag-save', 8, 3600000)) return json({ ok: false, error: 'busy' }, 429);
    const pass = readPass(env, input.pass);
    if (!pass || !signed(env, `save|${answersText}|${JSON.stringify(brief)}|${JSON.stringify(input.report ?? null)}`, input.save_sig)) return json({ ok: false, error: 'expired' }, 400);
    try {
      const ref = `BD-${crypto.createHash('sha256').update(`${pass.c.email}|${answersText}`).digest('hex').slice(0, 8).toUpperCase()}`;
      await callSheet(env, { type: 'diagnosis', reference: ref, contact: pass.c, answers: answers.map((a, i) => ({ label: STAGES[i].label, answer: a })), brief, report: input.report ?? null }, fetchImpl, 25000);
      return json({ ok: true, reference: ref, email: pass.c.email });
    } catch (err) {
      console.error('diagnose save', err.message);
      return json({ ok: false, error: 'not_saved' }, 503);
    }
  }
  return json({ ok: false, error: 'Unknown action' }, 400);
}
