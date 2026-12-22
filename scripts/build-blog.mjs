// Builds the blog from Markdown files in blog/posts/.
//   node scripts/build-blog.mjs
// Writes blog/index.html (the list of posts) and blog/<slug>.html (one page per post),
// using the header and footer from index.html so the blog matches the rest of the site.
// Runs automatically on GitHub (.github/workflows/blog.yml) whenever a post changes.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { marked } from 'marked';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const POSTS_DIR = path.join(ROOT, 'blog', 'posts');
const OUT_DIR = path.join(ROOT, 'blog');

// ---------- helpers ----------
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function frontMatter(raw, file) {
  const m = raw.match(/^---\s*\r?\n([\s\S]*?)\r?\n---\s*\r?\n?([\s\S]*)$/);
  if (!m) throw new Error(`${file}: missing the --- block at the top (title, date, summary)`);
  const data = {};
  for (const line of m[1].split(/\r?\n/)) {
    const kv = line.match(/^([A-Za-z_]+)\s*:\s*(.*)$/);
    if (!kv) continue;
    let v = kv[2].trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    data[kv[1].toLowerCase()] = v;
  }
  return { data, body: m[2] };
}

function slugify(s) {
  return s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);
}

function longDate(iso) {
  const d = new Date(iso + 'T12:00:00Z');
  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(d);
}

function loadPosts() {
  if (!fs.existsSync(POSTS_DIR)) return [];
  const posts = [];
  const today = new Date().toISOString().slice(0, 10);
  for (const file of fs.readdirSync(POSTS_DIR)) {
    if (!file.endsWith('.md') || file.startsWith('_')) continue;
    const raw = fs.readFileSync(path.join(POSTS_DIR, file), 'utf8');
    const { data, body } = frontMatter(raw, file);
    if (!data.title) throw new Error(`${file}: add a title`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(data.date || '')) throw new Error(`${file}: date must look like 2026-12-22`);
    if (/^(true|yes)$/i.test(data.draft || '') && process.env.BLOG_DRAFTS !== '1') continue;
    if (data.date > today) continue; // future-dated posts appear on their date (next rebuild)
    const slug = data.slug ? slugify(data.slug) : slugify(file.replace(/\.md$/, '').replace(/^\d{4}-\d{2}-\d{2}-/, ''));
    const words = body.split(/\s+/).filter(Boolean).length;
    posts.push({
      file, slug,
      title: data.title,
      date: data.date,
      summary: data.summary || '',
      author: data.author || 'Projectile Consulting',
      cover: data.cover || '',
      coverAlt: data.cover_alt || '',
      tags: (data.tags || '').split(',').map((t) => t.trim()).filter(Boolean),
      minutes: Math.max(1, Math.round(words / 200)),
      html: marked.parse(body),
    });
  }
  const seen = new Set();
  for (const p of posts) {
    if (seen.has(p.slug)) throw new Error(`Two posts share the address "${p.slug}". Rename one file.`);
    seen.add(p.slug);
  }
  return posts.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.title.localeCompare(b.title)));
}

// ---------- page shell from index.html ----------
function shell() {
  const src = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const start = src.indexOf('<main');
  const end = src.indexOf('</main>') + '</main>'.length;
  let head = src.slice(0, start);
  let foot = src.slice(end);
  // Pages live one folder down, so point relative links up a level.
  const fix = (s) => s.replace(/(href|src)="(?!https?:|mailto:|tel:|#|\/|\.\.\/|data:)([^"]+)"/g, '$1="../$2"');
  head = fix(head);
  foot = fix(foot);
  // Mark Blog as the current page in both menus.
  head = head.replace(
    /<a href="\.\.\/blog\/index\.html" data-design-text-token="label-lg" class="[^"]*">Blog<\/a>/,
    '<a href="../blog/index.html" aria-current="page" data-design-text-token="label-lg" class="font-label text-label-lg text-light-primary border-b-2 border-projectile-coral py-1">Blog</a>'
  );
  head = head.replace(
    /<a href="\.\.\/blog\/index\.html" data-design-text-token="body-md" class="[^"]*">Blog<\/a>/,
    '<a href="../blog/index.html" aria-current="page" data-design-text-token="body-md" class="font-body text-body-md text-light-primary font-semibold">Blog</a>'
  );
  // The floating Ask Projectile button opens the chat; its fallback link should still work from /blog/.
  return {
    page(title, description, extraHead = '') {
      let h = head.replace(/<title>[\s\S]*?<\/title>/, `<title>${esc(title)}</title>`);
      h = h.replace(/<meta name="description" content="[^"]*">/, `<meta name="description" content="${esc(description)}">`);
      h = h.replace('</head>', `${extraHead}\n</head>`);
      return (main) => `${h}${main}${foot}`;
    },
  };
}

// ---------- templates (Tailwind classes here are picked up by the CSS build) ----------
function coverBlock(p, cls) {
  if (p.cover) {
    const src = /^https?:/.test(p.cover) ? p.cover : p.cover.replace(/^\.?\/?(blog\/)?/, '');
    return `<img src="${esc(src)}" alt="${esc(p.coverAlt || p.title)}" class="${cls} object-cover" loading="lazy">`;
  }
  return `<div class="${cls} bg-projectile-teal flex items-center justify-center" aria-hidden="true">
              <img src="../assets/img/emblem.svg" alt="" class="h-14 w-auto opacity-90 bg-white rounded-full p-2.5">
            </div>`;
}

function tagChips(p) {
  return p.tags.map((t) => `<span class="inline-flex px-2.5 py-0.5 rounded-full bg-projectile-teal/10 text-projectile-teal font-label text-label-md">${esc(t)}</span>`).join('');
}

function card(p) {
  return `
          <article class="group rounded-xl overflow-hidden bg-light-surface border border-light-outline-variant flex flex-col transition-shadow hover:shadow-lg">
            <a href="${p.slug}.html" class="flex flex-col h-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-projectile-coral rounded-xl">
              ${coverBlock(p, 'w-full aspect-[16/9]')}
              <div class="p-gutter-lg flex flex-col gap-gutter-sm flex-1">
                <div class="flex flex-wrap items-center gap-2 font-label text-label-md text-light-on-surface-variant">
                  <time datetime="${p.date}">${longDate(p.date)}</time><span aria-hidden="true">·</span><span>${p.minutes} min read</span>
                </div>
                <h2 class="font-headline text-headline-sm text-light-on-surface group-hover:text-projectile-teal">${esc(p.title)}</h2>
                <p class="font-body text-body-sm text-light-on-surface-variant flex-1">${esc(p.summary)}</p>
                <span class="font-label text-label-lg text-coral-text">Read the article →</span>
              </div>
            </a>
          </article>`;
}

function indexPage(posts, page) {
  const list = posts.length
    ? `<div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-gutter-lg">${posts.map(card).join('')}
        </div>`
    : `<p class="font-body text-body-md text-light-on-surface-variant">Our first articles are on the way.</p>`;
  return page(`
  <main id="top">
    <section class="bg-light-primary-container border-b border-light-outline-variant">
      <div class="max-w-7xl mx-auto px-page-margin py-section">
        <span class="font-label text-label-md text-light-primary uppercase tracking-wider">The Projectile blog</span>
        <h1 class="font-headline text-headline-lg-mobile md:text-headline-lg text-light-on-primary-container mt-gutter-xs mb-gutter-sm max-w-3xl text-balance">Notes on building systems around the way businesses really work.</h1>
        <p class="font-body text-body-md text-light-on-surface-variant max-w-2xl">Stories, lessons and ideas from the work of turning everyday business processes into software that Nigerian and African businesses own.</p>
      </div>
    </section>
    <section class="max-w-7xl mx-auto px-page-margin py-section">
      ${list}
    </section>
  </main>`);
}

function postPage(p, others, page) {
  const more = others.slice(0, 3);
  return page(`
  <main id="top">
    <article>
      <header class="bg-light-primary-container border-b border-light-outline-variant">
        <div class="max-w-3xl mx-auto px-page-margin pt-gutter-xl pb-section">
          <a href="index.html" class="inline-flex items-center gap-1 font-label text-label-lg text-light-primary hover:underline">← All articles</a>
          <div class="flex flex-wrap gap-2 mt-gutter-md">${tagChips(p)}</div>
          <h1 class="font-headline text-headline-lg-mobile md:text-headline-lg text-light-on-primary-container mt-gutter-sm text-balance">${esc(p.title)}</h1>
          ${p.summary ? `<p class="font-body text-body-lg text-light-on-surface-variant mt-gutter-sm">${esc(p.summary)}</p>` : ''}
          <div class="flex flex-wrap items-center gap-2 mt-gutter-md font-label text-label-md text-light-on-surface-variant">
            <span>${esc(p.author)}</span><span aria-hidden="true">·</span><time datetime="${p.date}">${longDate(p.date)}</time><span aria-hidden="true">·</span><span>${p.minutes} min read</span>
          </div>
        </div>
      </header>
      ${p.cover ? `<div class="max-w-4xl mx-auto px-page-margin -mt-gutter-lg">${coverBlock(p, 'w-full rounded-xl aspect-[16/9] border border-light-outline-variant')}</div>` : ''}
      <div class="max-w-3xl mx-auto px-page-margin py-section">
        <div class="blog-prose">
${p.html}
        </div>
        <aside class="mt-section rounded-xl bg-projectile-teal text-on-projectile-teal p-gutter-xl flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-lg">
          <div>
            <h2 class="font-headline text-headline-sm">Want a system built around how your business works?</h2>
            <p class="font-body text-body-sm opacity-90 mt-gutter-xs">Book a free 45-minute Process Review, or tell Ask Projectile how the work gets done today.</p>
          </div>
          <a href="../book-a-review.html" class="inline-flex shrink-0 items-center justify-center px-gutter-lg py-3 rounded bg-projectile-coral text-on-projectile-coral font-label text-label-lg hover:bg-light-secondary-container">Book a Process Review</a>
        </aside>
      </div>
    </article>
    ${more.length ? `<section class="border-t border-light-outline-variant bg-light-surface-container">
      <div class="max-w-7xl mx-auto px-page-margin py-section">
        <h2 class="font-headline text-headline-sm text-light-on-surface mb-gutter-lg">More from the blog</h2>
        <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-gutter-lg">${more.map(card).join('')}
        </div>
      </div>
    </section>` : ''}
  </main>`);
}

// ---------- build ----------
const posts = loadPosts();
const { page } = shell();
fs.mkdirSync(OUT_DIR, { recursive: true });

// Remove pages for posts that were deleted or renamed.
for (const f of fs.readdirSync(OUT_DIR)) {
  if (f.endsWith('.html') && f !== 'index.html' && !posts.some((p) => `${p.slug}.html` === f)) fs.unlinkSync(path.join(OUT_DIR, f));
}

const og = (title, desc, type) => `  <meta property="og:title" content="${esc(title)}">\n  <meta property="og:description" content="${esc(desc)}">\n  <meta property="og:type" content="${type}">`;

fs.writeFileSync(
  path.join(OUT_DIR, 'index.html'),
  indexPage(posts, page('Blog | Projectile Consulting', 'Stories and lessons on building business systems around how Nigerian and African businesses already work.', og('The Projectile blog', 'Stories and lessons on building business systems around how businesses already work.', 'website')))
);
for (const p of posts) {
  const others = posts.filter((o) => o !== p);
  fs.writeFileSync(path.join(OUT_DIR, `${p.slug}.html`), postPage(p, others, page(`${p.title} | Projectile Consulting`, p.summary || p.title, og(p.title, p.summary || p.title, 'article'))));
}
console.log(`Blog built: ${posts.length} post(s).`);
