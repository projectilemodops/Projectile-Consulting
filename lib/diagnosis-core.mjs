// /api/diagnose: runs the Free Business Diagnosis.
//   next    the consultant's note on the last answer and the next question
//   report  the preliminary report: free, no registration (3 a day per connection)
//   book    books the Process Review and hands the preliminary report to the team,
//           who use it to prepare the full report
// Contact details are never sent to an AI provider.
import crypto from 'node:crypto';
import { generate } from './ai.mjs';
import { json, clean, rateLimited, readJson } from './http.mjs';
import { validateBooking, readableSlot, reference } from './booking.mjs';
import { STAGES, cleanAnswers, nextPrompt, normaliseNext, plainNext, reportPrompt, normaliseReport, userMessage } from './diagnosis.mjs';

const PRIVATE = { private: true };

// The report is signed, so a booking can only carry a report this server wrote.
function sign(env, answers, report) {
  if (!env.BOOKING_SECRET) return '';
  const key = crypto.createHash('sha256').update(`${env.BOOKING_SECRET.trim()}|diagnosis`).digest();
  return crypto.createHmac('sha256', key).update(`${JSON.stringify(answers)}|${JSON.stringify(report)}`).digest('base64url');
}
function signed(env, answers, report, sig) {
  const good = sign(env, answers, report);
  if (!good || typeof sig !== 'string') return false;
  const a = Buffer.from(sig); const b = Buffer.from(good);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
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

  if (input.action === 'report') {
    if (rateLimited(request, 'diag-report', 3, 86400000)) return json({ ok: false, error: 'free_used' }, 403);
    try {
      const out = await generate(reportPrompt(answers, await ideaBank(env, fetchImpl)), userMessage(answers), env, (raw) => normaliseReport(raw, answers), fetchImpl, PRIVATE);
      return json({ ok: true, report: out.result, sig: sign(env, answers, out.result) });
    } catch (err) {
      console.error('diagnose report', err.message, err.details || '');
      return json({ ok: false, error: 'busy' }, 503);
    }
  }

  if (input.action === 'book') {
    if (rateLimited(request, 'book', 5, 3600000)) return json({ ok: false, error: 'not_saved' }, 429);
    const report = input.report;
    if (!report || !signed(env, answers, report, input.sig)) return json({ ok: false, error: 'expired' }, 400);
    const check = validateBooking({ ...input.contact, need: `${report.headline} ${report.wrong.map((w) => w.point).join(' ')}`, suggested_modules: report.modules });
    if (!check.ok) return json({ ok: false, error: 'invalid', fields: check.errors }, 400);
    const v = check.value;
    const slot = readableSlot(v.preferred_date, v.preferred_time);
    const ref = reference();
    try {
      await callSheet(env, { ...v, source: 'Business diagnosis', suggested_system: 'Projectile Mod Ops', reference: ref, slot_label: slot, diagnosis: { answers: answers.map((a, i) => ({ label: STAGES[i].label, answer: a })), report } }, fetchImpl, 25000);
      return json({ ok: true, reference: ref, slot_label: slot, email: v.email });
    } catch (err) {
      console.error('diagnose book', err.message);
      return json({ ok: false, error: 'not_saved' }, 503);
    }
  }
  return json({ ok: false, error: 'Unknown action' }, 400);
}
