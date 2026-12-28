// Small helpers shared by the API handlers.

export function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}

export function clean(text, max) {
  return String(text ?? '').replace(/[\u0000-\u0008\u000b-\u001f]+/g, ' ').trim().slice(0, max);
}

// Best-effort limit per warm server instance.
const buckets = new Map();
export function rateLimited(request, key, limit, windowMs) {
  const ip = (request.headers.get('x-forwarded-for') || 'unknown').split(',')[0].trim();
  const id = `${key}:${ip}`;
  const now = Date.now();
  const list = (buckets.get(id) || []).filter((t) => now - t < windowMs);
  list.push(now);
  buckets.set(id, list);
  return list.length > limit;
}

// The same limit, but counted only when something succeeds: a failed try costs the visitor nothing.
export function usedUp(request, key, limit, windowMs) {
  const id = `${key}:${(request.headers.get('x-forwarded-for') || 'unknown').split(',')[0].trim()}`;
  const list = (buckets.get(id) || []).filter((t) => Date.now() - t < windowMs);
  buckets.set(id, list);
  return { full: list.length >= limit, count: () => list.push(Date.now()) };
}

export async function readJson(request) {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

// Today's date in Lagos as YYYY-MM-DD plus a readable form.
export function lagosToday(now = new Date()) {
  const iso = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Lagos', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
  const long = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Lagos', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(now);
  return { iso, long };
}
