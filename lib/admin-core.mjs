// /api/admin: the blog admin. Logs in with ADMIN_PASSWORD, then reads and writes
// posts and pictures in the GitHub repository. A GitHub Action turns the posts into
// pages, and Vercel and Netlify publish them.
//
// Environment variables:
//   ADMIN_PASSWORD      the password for /admin
//   BLOG_GITHUB_TOKEN   a fine-grained GitHub token with "Contents: Read and write" on this repo
//   GITHUB_REPO         optional, default projectilemodops/projectile-consulting
//   GITHUB_BRANCH       optional, default main
import crypto from 'node:crypto';
import { json, rateLimited, readJson } from './http.mjs';
import { handleIdeas } from './idea-admin.mjs';
import { parsePost, serialisePost, slugify } from './blog-format.mjs';

const POSTS = 'blog/posts';
const IMAGES = 'blog/images';
const SESSION_HOURS = 12;
const MAX_IMAGE_BYTES = 3 * 1024 * 1024;

// ---------- sessions ----------
function signingKey(env) {
  return crypto.createHash('sha256').update(`${env.ADMIN_PASSWORD}|${env.BLOG_GITHUB_TOKEN}|projectile-admin`).digest();
}

export function makeToken(env, now = Date.now()) {
  const exp = now + SESSION_HOURS * 3600 * 1000;
  const sig = crypto.createHmac('sha256', signingKey(env)).update(String(exp)).digest('base64url');
  return `${exp}.${sig}`;
}

export function checkToken(env, token, now = Date.now()) {
  if (!token || typeof token !== 'string') return false;
  const [exp, sig] = token.split('.');
  if (!exp || !sig || Number(exp) < now) return false;
  const good = crypto.createHmac('sha256', signingKey(env)).update(exp).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(good);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function passwordMatches(env, given) {
  const a = crypto.createHash('sha256').update(String(given || '')).digest();
  const b = crypto.createHash('sha256').update(String(env.ADMIN_PASSWORD)).digest();
  return crypto.timingSafeEqual(a, b);
}

// ---------- GitHub ----------
function gh(env, fetchImpl) {
  const repo = env.GITHUB_REPO || 'projectilemodops/projectile-consulting';
  const branch = env.GITHUB_BRANCH || 'main';
  async function call(method, p, body) {
    const res = await fetchImpl(`https://api.github.com/repos/${repo}/${p}`, {
      method,
      headers: {
        Authorization: `Bearer ${env.BLOG_GITHUB_TOKEN}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': 'projectile-blog-admin',
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = res.status === 204 ? null : await res.json().catch(() => null);
    if (!res.ok) {
      const e = new Error((data && data.message) || `GitHub HTTP ${res.status}`);
      e.status = res.status;
      throw e;
    }
    return data;
  }
  const contents = (path) => `contents/${path.split('/').map(encodeURIComponent).join('/')}`;
  return {
    branch,
    list: (dir) => call('GET', `${contents(dir)}?ref=${branch}`).catch((e) => { if (e.status === 404) return []; throw e; }),
    get: (path) => call('GET', `${contents(path)}?ref=${branch}`),
    put: (path, base64, message, sha) => call('PUT', contents(path), { message, content: base64, branch, ...(sha ? { sha } : {}) }),
    del: (path, sha, message) => call('DELETE', contents(path), { message, sha, branch }),
  };
}

const b64 = (s) => Buffer.from(s, 'utf8').toString('base64');
const unb64 = (s) => Buffer.from(String(s || ''), 'base64').toString('utf8');

function safePostFile(file) {
  return typeof file === 'string' && /^[a-z0-9][a-z0-9-]*\.md$/.test(file) && !file.startsWith('_');
}

function today() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Lagos', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}

function summaryOf(file, raw, sha) {
  const { data, body } = parsePost(raw, file);
  const draft = /^(true|yes)$/i.test(data.draft || '');
  const status = draft ? 'draft' : (data.date || '') > today() ? 'scheduled' : 'live';
  const slug = data.slug ? slugify(data.slug) : slugify(file.replace(/\.md$/, '').replace(/^\d{4}-\d{2}-\d{2}-/, ''));
  return {
    file, sha, slug, status,
    title: data.title || '', date: data.date || '', summary: data.summary || '',
    author: data.author || '', tags: data.tags || '', cover: data.cover || '', cover_alt: data.cover_alt || '',
    draft, body,
  };
}

// ---------- actions ----------
async function listPosts(api) {
  const items = (await api.list(POSTS)).filter((f) => f.type === 'file' && safePostFile(f.name));
  const posts = await Promise.all(items.map(async (f) => {
    try {
      const full = await api.get(`${POSTS}/${f.name}`);
      const p = summaryOf(f.name, unb64(full.content), full.sha);
      delete p.body;
      return p;
    } catch (e) {
      return { file: f.name, sha: f.sha, title: f.name, status: 'error', error: e.message };
    }
  }));
  return posts.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}

function cleanPost(input) {
  const p = input || {};
  const errors = [];
  const title = String(p.title || '').trim().slice(0, 160);
  const date = String(p.date || '').trim();
  if (!title) errors.push('title');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || isNaN(new Date(date + 'T12:00:00Z'))) errors.push('date');
  const body = String(p.body || '');
  if (!body.trim() && !p.draft) errors.push('body');
  const cover = String(p.cover || '').trim();
  if (cover && !/^(images\/[a-z0-9][a-z0-9._-]*|https:\/\/\S+)$/i.test(cover)) errors.push('cover');
  return {
    errors,
    post: {
      title, date,
      summary: String(p.summary || '').trim().slice(0, 400),
      author: String(p.author || 'Projectile Consulting').trim().slice(0, 80),
      tags: String(p.tags || '').split(',').map((t) => t.trim()).filter(Boolean).slice(0, 8),
      cover, cover_alt: String(p.cover_alt || '').trim().slice(0, 200),
      draft: Boolean(p.draft),
      body: body.slice(0, 100000),
    },
  };
}

async function savePost(api, input) {
  const { errors, post } = cleanPost(input.post);
  if (errors.length) return json({ ok: false, error: 'invalid', fields: errors }, 400);
  let file = input.file;
  let sha = input.sha;
  if (file) {
    if (!safePostFile(file)) return json({ ok: false, error: 'Bad file name' }, 400);
  } else {
    const base = `${post.date}-${slugify(post.title) || 'post'}`;
    const existing = new Set((await api.list(POSTS)).map((f) => f.name));
    file = `${base}.md`;
    for (let i = 2; existing.has(file); i++) file = `${base}-${i}.md`;
    sha = undefined;
  }
  const verb = post.draft ? 'Save draft' : 'Publish';
  const res = await api.put(`${POSTS}/${file}`, b64(serialisePost(post)), `${verb}: ${post.title}`, sha);
  const saved = summaryOf(file, serialisePost(post), res.content.sha);
  delete saved.body;
  return json({ ok: true, post: saved });
}

async function uploadImage(api, input) {
  const m = String(input.data || '').match(/^data:image\/(jpeg|png|webp|gif);base64,([A-Za-z0-9+/=]+)$/);
  if (!m) return json({ ok: false, error: 'Please upload a JPG, PNG, WebP or GIF picture.' }, 400);
  const bytes = Math.floor(m[2].length * 0.75);
  if (bytes > MAX_IMAGE_BYTES) return json({ ok: false, error: 'That picture is too large. Please use one under 3 MB.' }, 400);
  const ext = m[1] === 'jpeg' ? 'jpg' : m[1];
  const stem = slugify(String(input.name || 'picture').replace(/\.[a-z0-9]+$/i, '')).slice(0, 40) || 'picture';
  const name = `${today()}-${stem}-${crypto.randomBytes(3).toString('hex')}.${ext}`;
  await api.put(`${IMAGES}/${name}`, m[2], `Add picture ${name}`);
  return json({ ok: true, path: `images/${name}` });
}

export async function handleAdmin(request, env, fetchImpl = fetch) {
  if (request.method !== 'POST') return json({ ok: false, error: 'Use POST' }, 405);
  if (!env.ADMIN_PASSWORD || !env.BLOG_GITHUB_TOKEN) {
    return json({ ok: false, error: 'The admin is not set up yet. Add ADMIN_PASSWORD and BLOG_GITHUB_TOKEN on the hosting settings, then redeploy.' }, 503);
  }
  const input = await readJson(request);
  if (!input || typeof input.action !== 'string') return json({ ok: false, error: 'Bad request' }, 400);

  if (input.action === 'login') {
    if (rateLimited(request, 'admin-login', 8, 900000)) return json({ ok: false, error: 'Too many attempts. Try again in 15 minutes.' }, 429);
    if (!passwordMatches(env, input.password)) return json({ ok: false, error: 'Wrong password.' }, 401);
    return json({ ok: true, token: makeToken(env) });
  }

  if (!checkToken(env, input.token)) return json({ ok: false, error: 'Your session has ended. Please log in again.', relogin: true }, 401);
  if (rateLimited(request, 'admin', 120, 600000)) return json({ ok: false, error: 'Too many requests. Wait a few minutes.' }, 429);

  if (/^(ideas|ai)-/.test(input.action)) return (await handleIdeas(input, env, fetchImpl)) || json({ ok: false, error: 'Unknown action' }, 400);

  const api = gh(env, fetchImpl);
  try {
    switch (input.action) {
      case 'list':
        return json({ ok: true, posts: await listPosts(api) });
      case 'get': {
        if (!safePostFile(input.file)) return json({ ok: false, error: 'Bad file name' }, 400);
        const full = await api.get(`${POSTS}/${input.file}`);
        return json({ ok: true, post: summaryOf(input.file, unb64(full.content), full.sha) });
      }
      case 'save':
        return await savePost(api, input);
      case 'delete': {
        if (!safePostFile(input.file) || !input.sha) return json({ ok: false, error: 'Bad request' }, 400);
        await api.del(`${POSTS}/${input.file}`, input.sha, `Delete post ${input.file}`);
        return json({ ok: true });
      }
      case 'upload':
        return await uploadImage(api, input);
      default:
        return json({ ok: false, error: 'Unknown action' }, 400);
    }
  } catch (err) {
    console.error('admin', input.action, err.status, err.message);
    if (err.status === 409 || err.status === 422) return json({ ok: false, error: 'This post changed since you opened it. Go back to the list and open it again.' }, 409);
    if (err.status === 401 || err.status === 403) return json({ ok: false, error: 'GitHub refused the request. Check that BLOG_GITHUB_TOKEN is valid and has "Contents: Read and write" on this repository.' }, 502);
    return json({ ok: false, error: 'Could not reach GitHub. Please try again.' }, 502);
  }
}
