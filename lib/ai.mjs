// Shared AI provider chain for Ask Projectile.
// Providers are tried in order until one answers, so one outage or rate limit
// does not take the assistant down. A provider without a key is skipped.
//
//   Chat and booking form             Reports                      Diagnosis questions, and chats
//   1. Claude                         1. Claude                    holding contact details
//   2. Groq, then the second Groq     2. Groq, then the second     As for reports, then the
//   3. Gemini, then the second        3. Grok                      smaller Groq model
//   4. Smaller and backup models      4. Gemini, only where
//   5. Grok                              billing is on
//
// Reports never use the smaller model. A report in stiff or jargon-filled English is held back
// while the next provider tries, and is used only if nobody does better (see opts.good).
//
// Google may use and review what is sent on Gemini's free tier, so private work skips a
// Gemini key unless billing is on for its project (GEMINI_PAID or GEMINI_PAID_2 = yes).
//
// Keys:   GROQ_API_KEY, GROQ_API_KEY_2, GEMINI_API_KEY, GEMINI_API_KEY_2, ANTHROPIC_API_KEY, XAI_API_KEY
// Models: GROQ_MODEL, GROQ_BACKUP_MODEL, GEMINI_MODEL, GEMINI_BACKUP_MODEL, CLAUDE_MODEL, XAI_MODEL

const TIMEOUT_MS = 15000;

// Free plans count the length a request asks for, not only what it uses, so each task asks for
// what it needs. Otherwise a few quick questions use up the minute and the report is refused.
const DEFAULT_TOKENS = 4096;

async function postJson(url, headers, body, fetchImpl, ms = TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    const res = await fetchImpl(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    if (!res.ok) {
      let detail = '';
      try { const b = await res.json(); detail = (b && b.error && (b.error.message || b.error.status)) || ''; } catch { /* no body */ }
      const e = new Error(`HTTP ${res.status}${detail ? ' ' + String(detail).slice(0, 160) : ''}`);
      e.status = res.status;
      e.retryAfter = Number(res.headers.get('retry-after')) || 0;
      throw e;
    }
    return await res.json();
  } catch (err) {
    if (err.name === 'AbortError') throw new Error(`timed out after ${ms / 1000}s`);
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

// messages: [{ role: 'user' | 'assistant', content: string }], last one from the user
async function callGemini(model, key, system, messages, fetchImpl, tokens = DEFAULT_TOKENS) {
  const data = await postJson(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
    { 'x-goog-api-key': key },
    {
      systemInstruction: { parts: [{ text: system }] },
      contents: messages.map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] })),
      generationConfig: { responseMimeType: 'application/json', maxOutputTokens: tokens, ...(model.startsWith('gemini-3.8') ? { thinkingConfig: { thinkingLevel: 'low' } } : {}) },
    },
    fetchImpl
  );
  const parts = data?.candidates?.[0]?.content?.parts || [];
  return parts.filter((p) => !p.thought).map((p) => p.text || '').join('');
}

async function callClaude(model, key, system, messages, fetchImpl, tokens = DEFAULT_TOKENS) {
  const data = await postJson(
    'https://api.anthropic.com/v1/messages',
    { 'x-api-key': key, 'anthropic-version': '2023-06-01' },
    // Haiku 5.5 thinks before it answers unless told not to, which made reports time out.
    { model, max_tokens: tokens, system, messages, ...(/^claude-haiku-5-5/.test(model) ? { thinking: { type: 'disabled' }, output_config: { effort: 'low' } } : {}) },
    fetchImpl,
    tokens < 1000 ? 8000 : 22000 // a quick question should not hold the visitor up
  );
  return (data?.content || []).filter((c) => c.type === 'text').map((c) => c.text).join('');
}

const callGroq = (...args) => callOpenAiStyle('https://api.groq.com/openai/v1/chat/completions', {}, ...args);
const callGrok = (...args) => callOpenAiStyle('https://api.x.ai/v1/chat/completions', { reasoning_effort: 'low' }, ...args);

async function callOpenAiStyle(url, extra, model, key, system, messages, fetchImpl, tokens = DEFAULT_TOKENS) {
  const data = await postJson(
    url,
    { Authorization: `Bearer ${key}` },
    {
      model,
      messages: [{ role: 'system', content: system }, ...messages],
      response_format: { type: 'json_object' },
      temperature: 0.4,
      max_completion_tokens: tokens,
      ...extra,
      ...(model.includes('gpt-oss') ? { reasoning_effort: 'low' } : {}),
    },
    fetchImpl
  );
  return data?.choices?.[0]?.message?.content || '';
}

export function providerChain(env, opts = {}) {
  const make = (label, name, model, key, call) => (key ? { label, name, model, key: key.trim(), call } : null);
  const groq = env.GROQ_MODEL || 'openai/gpt-oss-120b';
  const groqSmall = env.GROQ_BACKUP_MODEL || 'openai/gpt-oss-20b';
  const gemini = env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
  const geminiBackup = env.GEMINI_BACKUP_MODEL || 'gemini-3.8-flash';
  const has = {
    claude: make('Claude', 'claude', env.CLAUDE_MODEL || 'claude-haiku-5-5', env.ANTHROPIC_API_KEY, callClaude),
    groqA: make('Groq', 'groq', groq, env.GROQ_API_KEY, callGroq),
    groqB: make('Groq, second key', 'groq', groq, env.GROQ_API_KEY_2, callGroq),
    smallA: make('Groq', 'groq', groqSmall, env.GROQ_API_KEY, callGroq),
    smallB: make('Groq, second key', 'groq', groqSmall, env.GROQ_API_KEY_2, callGroq),
    gemA: make('Gemini', 'gemini', gemini, env.GEMINI_API_KEY, callGemini),
    gemB: make('Gemini, second key', 'gemini', gemini, env.GEMINI_API_KEY_2, callGemini),
    gemA2: make('Gemini', 'gemini', geminiBackup, env.GEMINI_API_KEY, callGemini),
    gemB2: make('Gemini, second key', 'gemini', geminiBackup, env.GEMINI_API_KEY_2, callGemini),
    grok: make('Grok (xAI)', 'grok', env.XAI_MODEL || 'grok-4.7', env.XAI_API_KEY, callGrok),
  };
  const yes = (v) => /^yes$/i.test((v || '').trim());
  let order = ['claude', 'groqA', 'groqB', 'gemA', 'gemB', 'smallA', 'smallB', 'gemA2', 'gemB2', 'grok'];
  if (opts.all) order = ['claude', 'groqA', 'groqB', 'gemA', 'gemB', 'grok'];
  if (opts.private) order = ['claude', 'groqA', 'groqB', ...(opts.good ? [] : ['smallA', 'smallB']), 'grok', ...(yes(env.GEMINI_PAID) ? ['gemA', 'gemA2'] : []), ...(yes(env.GEMINI_PAID_2) ? ['gemB', 'gemB2'] : [])];
  return order.map((n) => has[n]).filter(Boolean);
}

// Sends one short question, so the admin can see whether a key really works. Never returns the key.
export async function checkProvider(p, fetchImpl = fetch) {
  const started = Date.now();
  try {
    parseJson(await p.call(p.model, p.key, 'Reply with JSON only.', [{ role: 'user', content: 'Reply with {"ok": true}' }], fetchImpl));
    return { label: p.label, model: p.model, working: true, seconds: Math.round((Date.now() - started) / 100) / 10 };
  } catch (err) {
    return { label: p.label, model: p.model, working: false, problem: String(err.message).slice(0, 160) };
  }
}

export function parseJson(text) {
  if (!text) throw new Error('empty response');
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start === -1 || end === -1) throw new Error('no JSON in response');
  return JSON.parse(text.slice(start, end + 1));
}

// Runs the chain. `check` turns the parsed JSON into the final result or throws,
// so a malformed answer from one provider also moves on to the next.
// opts.tokens: the longest answer to allow. opts.patient: if every provider is only busy, wait
// for the shortest time one of them asks for (up to 12 seconds) and try once more.
export async function generate(system, messages, env, check, fetchImpl = fetch, opts = {}) {
  const errors = [];
  const why = [];
  let held = null;
  const started = Date.now();
  const chain = providerChain(env, opts);
  for (let round = 0; round < (opts.patient ? 2 : 1); round++) {
    let wait = Infinity;
    for (const p of chain) {
      try {
        const text = await p.call(p.model, p.key, system, messages, fetchImpl, opts.tokens);
        const answer = { provider: p.name, model: p.model, result: check(parseJson(text)), skipped: errors };
        if (!opts.good || opts.good(answer.result)) return answer;
        held = held || answer;
        errors.push(`${p.name}/${p.model}: held back, not plain enough`);
      } catch (err) {
        errors.push(`${p.name}/${p.model}: ${err.message}`);
        why.push(`${p.name}:${err.status === 429 ? 'busy' : err.status === 401 || err.status === 403 ? 'key refused' : err.status === 413 ? 'too long' : err.status ? `http ${err.status}` : /timed out/.test(err.message) ? 'slow' : 'unusable answer'}`);
        if (err.status === 429) wait = Math.min(wait, err.retryAfter || 5);
      }
    }
    if (held) return held;
    if (round || !opts.patient || wait > 12 || Date.now() - started > 25000) break;
    await new Promise((r) => setTimeout(r, (wait + 0.5) * 1000));
  }
  const e = new Error('All AI providers failed');
  e.details = errors;
  e.why = [...new Set(why)]; // safe to show: no keys, no account details
  throw e;
}
