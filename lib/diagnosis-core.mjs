// /api/diagnose: runs the Free Business Diagnosis.
//   next    the consultant's note on the last answer and the next question
//   report  the preliminary report: free, for anyone who says where to send it (3 a day per connection)
//   lead    puts them in the Google Sheet and emails the report, whether or not they book
//   book    books the Process Review and hands the preliminary report to the team,
//           who use it to prepare the full report
// Contact details are never sent to an AI provider.
import crypto from 'node:crypto';
import { generate } from './ai.mjs';
import { json, clean, rateLimited, usedUp, readJson } from './http.mjs';
import { callSheet } from './sheet.mjs';
import { validateBooking, readableSlot, reference, EMAIL_RE } from './booking.mjs';
import { STAGES, cleanAnswers, nextPrompt, normaliseNext, plainNext, reportPrompt, normaliseReport, normaliseLesson, plainEnough, userMessage } from './diagnosis.mjs';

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

// Name and email are needed. WhatsApp is optional here, but must be a real number if given.
export function cleanContact(raw) {
  const c = raw || {};
  const v = { name: clean(c.name, 100), company: clean(c.company, 120), email: clean(c.email, 160).toLowerCase(), whatsapp: clean(c.whatsapp, 30) };
  const errors = [];
  if (v.name.length < 2) errors.push('name');
  if (!EMAIL_RE.test(v.email)) errors.push('email');
  const digits = v.whatsapp.replace(/\D/g, '');
  if (v.whatsapp && (digits.length < 7 || digits.length > 15)) errors.push('whatsapp');
  return { value: v, errors };
}
const forSheet = (answers, report) => ({ answers: answers.map((a, i) => ({ label: STAGES[i].label, answer: a })), report });

// ---------- the idea bank ----------
let bankCache = { at: 0, ideas: [] };
export function clearBank() { bankCache = { at: 0, ideas: [] }; }
async function ideaBank(env, fetchImpl) {
  if (Date.now() - bankCache.at < 120000) return bankCache.ideas;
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
      const out = await generate(nextPrompt(answers), userMessage(answers), env, (raw) => normaliseNext(raw, answers), fetchImpl, { ...PRIVATE, tokens: 900 });
      return json({ ok: true, ...out.result });
    } catch (err) {
      console.error('diagnose next', err.message, err.details || '');
      return json({ ok: true, ...plainNext(answers) });
    }
  }

  if (!complete) return json({ ok: false, error: 'Please answer all the questions first.' }, 400);

  if (input.action === 'report') {
    const who = cleanContact(input.contact);
    if (who.errors.length) return json({ ok: false, error: 'invalid', fields: who.errors }, 400);
    const free = usedUp(request, 'diag-report', 3, 86400000);
    if (free.full) return json({ ok: false, error: 'free_used' }, 403);
    if (rateLimited(request, 'diag-tries', 20, 86400000)) return json({ ok: false, error: 'busy' }, 429);
    try {
      const out = await generate(reportPrompt(answers, await ideaBank(env, fetchImpl)), userMessage(answers), env, (raw) => ({ report: normaliseReport(raw, answers), lesson: normaliseLesson(raw) }), fetchImpl, { ...PRIVATE, tokens: 2600, patient: true, good: (x) => plainEnough(x.report, answers) });
      free.count();
      const { report, lesson } = out.result;
      // The lesson holds no name, contact detail or figure, and is not used until it is approved in the admin.
      if (lesson) await callSheet(env, { type: 'learn', idea: lesson }, fetchImpl, 4000).catch((err) => console.error('lesson', err.message));
      return json({ ok: true, report, sig: sign(env, answers, report) });
    } catch (err) {
      console.error('diagnose report', err.message, err.details || '');
      return json({ ok: false, error: 'busy', why: err.why || [] }, 503);
    }
  }

  if (input.action === 'lead') {
    if (rateLimited(request, 'diag-lead', 6, 86400000)) return json({ ok: false, error: 'not_saved' }, 429);
    if (!input.report || !signed(env, answers, input.report, input.sig)) return json({ ok: false, error: 'expired' }, 400);
    const { value, errors } = cleanContact(input.contact);
    if (errors.length) return json({ ok: false, error: 'invalid', fields: errors }, 400);
    // The same person and answers always give the same reference, so a repeat is filed once.
    const ref = `BD-${crypto.createHash('sha256').update(`${value.email}|${JSON.stringify(answers)}`).digest('hex').slice(0, 8).toUpperCase()}`;
    try {
      await callSheet(env, { type: 'lead', reference: ref, ...value, diagnosis: forSheet(answers, input.report) }, fetchImpl, 25000);
      return json({ ok: true, reference: ref, email: value.email });
    } catch (err) {
      console.error('diagnose lead', err.message);
      return json({ ok: false, error: 'not_saved' }, 503);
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
      await callSheet(env, { ...v, source: 'Business diagnosis', suggestion_summary: report.headline, suggested_system: 'Projectile Mod Ops', reference: ref, slot_label: slot, lead_reference: /^BD-[A-F0-9]{8}$/.test(input.lead || '') ? input.lead : '', diagnosis: forSheet(answers, report) }, fetchImpl, 25000);
      return json({ ok: true, reference: ref, slot_label: slot, email: v.email });
    } catch (err) {
      console.error('diagnose book', err.message);
      return json({ ok: false, error: 'not_saved' }, 503);
    }
  }
  return json({ ok: false, error: 'Unknown action' }, 400);
}
