// Talks to the Google Apps Script behind the bookings sheet. Used by the diagnosis and the admin.
// The idea bank needs version 2 of the script. An older one would file these requests as
// bookings, so nothing is sent until the script says it is ready.
let ready = false;
export function forgetVersion() { ready = false; }
async function checkVersion(env, fetchImpl, ms) {
  if (ready) return;
  const res = await fetchImpl(env.BOOKING_WEBHOOK_URL.trim(), { redirect: 'follow', signal: AbortSignal.timeout(ms) });
  const info = await res.json().catch(() => null);
  if (!info || !(info.version >= 2)) throw new Error('old_script');
  ready = true;
}

export async function callSheet(env, payload, fetchImpl = fetch, ms = 15000) {
  if (!env.BOOKING_WEBHOOK_URL || !env.BOOKING_SECRET) throw new Error('sheet not configured');
  if (payload.type) await checkVersion(env, fetchImpl, ms);
  const res = await fetchImpl(env.BOOKING_WEBHOOK_URL.trim(), {
    method: 'POST', redirect: 'follow', signal: AbortSignal.timeout(ms),
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ ...payload, secret: env.BOOKING_SECRET.trim() }),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data || !data.ok) throw new Error((data && data.error) || `HTTP ${res.status}`);
  return data;
}
