// Shared AI provider chain for Ask Projectile.
// Providers are tried in order until one answers, so one outage or rate limit
// does not take the assistant down. A provider without a key is skipped.
//
//   Chat and booking form             Business diagnosis (private)
//   1. Groq                           1. Claude
//   2. Claude                         2. Groq
//   3. Gemini                         3. Groq backup
//   4. Groq backup                    4. Gemini and Gemini backup, only if GEMINI_PAID=yes
//   5. Gemini backup
//   6. Extra provider
//
// Free limits belong to the account (Groq) or project (Gemini), not to the key, so
// extra keys on one account add nothing. A different provider does.
// Google may use and review what is sent on Gemini's free tier, so the diagnosis
// skips Gemini unless billing is on for that project and GEMINI_PAID is "yes".
//
// Keys:   GROQ_API_KEY, ANTHROPIC_API_KEY, GEMINI_API_KEY
// Models: GROQ_MODEL, GROQ_BACKUP_MODEL, CLAUDE_MODEL, GEMINI_MODEL, GEMINI_BACKUP_MODEL
// Extra:  EXTRA_AI_URL (an OpenAI-style .../chat/completions address), EXTRA_AI_KEY, EXTRA_AI_MODEL

const TIMEOUT_MS = 15000;

async function postJson(url, headers, body, fetchImpl) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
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
      throw new Error(`HTTP ${res.status}${detail ? ' ' + String(detail).slice(0, 160) : ''}`);
    }
    return await res.json();
  } catch (err) {
    if (err.name === 'AbortError') throw new Error('timed out after 15s');
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

// messages: [{ role: 'user' | 'assistant', content: string }], last one from the user
async function callGemini(model, key, system, messages, fetchImpl) {
  const data = await postJson(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
    { 'x-goog-api-key': key },
    {
      systemInstruction: { parts: [{ text: system }] },
      contents: messages.map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] })),
      generationConfig: { responseMimeType: 'application/json', maxOutputTokens: 4096, ...(model.startsWith('gemini-3.8') ? { thinkingConfig: { thinkingLevel: 'low' } } : {}) },
    },
    fetchImpl
  );
  const parts = data?.candidates?.[0]?.content?.parts || [];
  return parts.filter((p) => !p.thought).map((p) => p.text || '').join('');
}

async function callClaude(model, key, system, messages, fetchImpl) {
  const data = await postJson(
    'https://api.anthropic.com/v1/messages',
    { 'x-api-key': key, 'anthropic-version': '2023-06-01' },
    { model, max_tokens: 4096, system, messages },
    fetchImpl
  );
  return (data?.content || []).filter((c) => c.type === 'text').map((c) => c.text).join('');
}

const callGroq = (...args) => callOpenAiStyle('https://api.groq.com/openai/v1/chat/completions', ...args);

async function callOpenAiStyle(url, model, key, system, messages, fetchImpl) {
  const data = await postJson(
    url,
    { Authorization: `Bearer ${key}` },
    {
      model,
      messages: [{ role: 'system', content: system }, ...messages],
      response_format: { type: 'json_object' },
      temperature: 0.4,
      max_completion_tokens: 4096,
    },
    fetchImpl
  );
  return data?.choices?.[0]?.message?.content || '';
}

export function providerChain(env, opts = {}) {
  const has = {
    groq: env.GROQ_API_KEY && { name: 'groq', model: env.GROQ_MODEL || 'openai/gpt-oss-120b', key: env.GROQ_API_KEY, call: callGroq },
    groq2: env.GROQ_API_KEY && { name: 'groq', model: env.GROQ_BACKUP_MODEL || 'openai/gpt-oss-20b', key: env.GROQ_API_KEY, call: callGroq },
    claude: env.ANTHROPIC_API_KEY && { name: 'claude', model: env.CLAUDE_MODEL || 'claude-haiku-5-5', key: env.ANTHROPIC_API_KEY, call: callClaude },
    gemini: env.GEMINI_API_KEY && { name: 'gemini', model: env.GEMINI_MODEL || 'gemini-3.5-flash-lite', key: env.GEMINI_API_KEY, call: callGemini },
    gemini2: env.GEMINI_API_KEY && { name: 'gemini', model: env.GEMINI_BACKUP_MODEL || 'gemini-3.8-flash', key: env.GEMINI_API_KEY, call: callGemini },
    extra: env.EXTRA_AI_URL && env.EXTRA_AI_KEY && env.EXTRA_AI_MODEL && { name: 'extra', model: env.EXTRA_AI_MODEL, key: env.EXTRA_AI_KEY, call: (...args) => callOpenAiStyle(env.EXTRA_AI_URL, ...args) },
  };
  const geminiPaid = /^yes$/i.test((env.GEMINI_PAID || '').trim());
  const order = opts.private
    ? ['claude', 'groq', 'groq2', ...(geminiPaid ? ['gemini', 'gemini2'] : [])]
    : ['groq', 'claude', 'gemini', 'groq2', 'gemini2', 'extra'];
  return order.map((n) => has[n]).filter(Boolean);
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
export async function generate(system, messages, env, check, fetchImpl = fetch, opts = {}) {
  const errors = [];
  for (const p of providerChain(env, opts)) {
    try {
      const text = await p.call(p.model, p.key, system, messages, fetchImpl);
      return { provider: p.name, model: p.model, result: check(parseJson(text)), skipped: errors };
    } catch (err) {
      errors.push(`${p.name}/${p.model}: ${err.message}`);
    }
  }
  const e = new Error('All AI providers failed');
  e.details = errors;
  throw e;
}
