// Builds the folder that Cloudflare Pages publishes (dist): the public pages and files only.
// Server code stays out of it; Cloudflare runs that from functions/.
import fs from 'node:fs';

const out = 'dist';
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out);
const pages = fs.readdirSync('.').filter((f) => f.endsWith('.html'));
for (const item of [...pages, 'robots.txt', 'assets', 'admin', 'blog']) {
  fs.cpSync(item, `${out}/${item}`, { recursive: true, filter: (src) => !/\.md$/.test(src) && !/blog\/posts$/.test(src) });
}
// Keep the spare *.pages.dev address out of search engines, so only the main domain is listed.
fs.writeFileSync(`${out}/_headers`, 'https://:project.pages.dev/*\n  X-Robots-Tag: noindex\n\nhttps://:version.:project.pages.dev/*\n  X-Robots-Tag: noindex\n');
console.log(`Built ${out} with ${pages.length} pages.`);
