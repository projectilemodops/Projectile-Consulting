// Reading and writing blog post files (Markdown with a short --- header).
// Shared by scripts/build-blog.mjs and the admin API.

export function slugify(s) {
  return String(s || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);
}

export function parsePost(raw, file = 'post') {
  const m = String(raw).match(/^---\s*\r?\n([\s\S]*?)\r?\n---\s*\r?\n?([\s\S]*)$/);
  if (!m) throw new Error(`${file}: missing the --- block at the top (title, date, summary)`);
  const data = {};
  for (const line of m[1].split(/\r?\n/)) {
    const kv = line.match(/^([A-Za-z_]+)\s*:\s*(.*)$/);
    if (!kv) continue;
    let v = kv[2].trim();
    if (v.length >= 2 && ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'")))) {
      v = v.slice(1, -1).replace(/\\"/g, '"');
    }
    data[kv[1].toLowerCase()] = v;
  }
  return { data, body: m[2] };
}

const oneLine = (v) => String(v ?? '').replace(/[\r\n]+/g, ' ').trim();
const quoted = (v) => `"${oneLine(v).replace(/"/g, '\\"')}"`;

export function serialisePost(p) {
  const tags = Array.isArray(p.tags) ? p.tags.map(oneLine).filter(Boolean).join(', ') : oneLine(p.tags);
  return [
    '---',
    `title: ${quoted(p.title)}`,
    `date: ${oneLine(p.date)}`,
    `summary: ${quoted(p.summary)}`,
    `author: ${quoted(p.author || 'Projectile Consulting')}`,
    `tags: ${tags}`,
    `cover: ${oneLine(p.cover)}`,
    `cover_alt: ${quoted(p.cover_alt)}`,
    `draft: ${p.draft ? 'true' : 'false'}`,
    '---',
    '',
    String(p.body || '').replace(/\r\n/g, '\n').trim(),
    '',
  ].join('\n');
}
