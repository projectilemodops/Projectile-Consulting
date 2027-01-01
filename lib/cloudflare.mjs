// Cloudflare Pages: hands each request to the shared API code.
// Cloudflare gives the visitor's address in its own header, so it is copied to the one our daily limits read.
export const onCloudflare = (handle) => ({ request, env }) => {
  const headers = new Headers(request.headers);
  headers.set('x-forwarded-for', request.headers.get('cf-connecting-ip') || 'unknown');
  return handle(new Request(request, { headers }), env);
};
