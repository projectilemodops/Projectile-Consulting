// Shared AI provider chain for Ask Projectile.
// Providers are tried in order until one answers, so one outage or rate limit
// does not take the assistant down:
//   1. Gemini (GEMINI_MODEL, default gemini-3.8-flash)
//   2. Groq   (GROQ_MODEL,   default openai/gpt-oss-120b)
//   3. Gemini backup (GEMINI_BACKUP_MODEL, default gemini-3.5-flash-lite)
//   4. Groq backup   (GROQ_BACKUP_MODEL,   default openai/gpt-oss-20b)
// A provider without an API key is skipped.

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

async function callGroq(model, key, system, messages, fetchImpl) {
  const data = await postJson(
    'https://api.groq.com/openai/v1/chat/completions',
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

export function providerChain(env) {
  const chain = [];
  if (env.GEMINI_API_KEY) chain.push({ name: 'gemini', model: env.GEMINI_MODEL || 'gemini-3.8-flash', key: env.GEMINI_API_KEY, call: callGemini });
  if (env.GROQ_API_KEY) chain.push({ name: 'groq', model: env.GROQ_MODEL || 'openai/gpt-oss-120b', key: env.GROQ_API_KEY, call: callGroq });
  if (env.GEMINI_API_KEY) chain.push({ name: 'gemini', model: env.GEMINI_BACKUP_MODEL || 'gemini-3.5-flash-lite', key: env.GEMINI_API_KEY, call: callGemini });
  if (env.GROQ_API_KEY) chain.push({ name: 'groq', model: env.GROQ_BACKUP_MODEL || 'openai/gpt-oss-20b', key: env.GROQ_API_KEY, call: callGroq });
  return chain;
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
export async function generate(system, messages, env, check, fetchImpl = fetch) {
  const errors = [];
  for (const p of providerChain(env)) {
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
