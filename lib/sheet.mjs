// Talks to the Google Apps Script behind the bookings sheet. Used by the diagnosis and the admin.
export async function callSheet(env, payload, fetchImpl = fetch, ms = 15000) {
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
