# Projectile Consulting website

Static multi-page website for Projectile Consulting. No build step: open `index.html` in a browser, or serve the folder with any static host.

## Pages

| File | Page |
| --- | --- |
| `index.html` | Home: hero, the problem we solve, links to the rest of the site |
| `what-we-build.html` | Projectile Mod Ops modules and Mod Ops Lite |
| `who-we-serve.html` | Startups, SMEs, established and legacy firms |
| `how-we-work.html` | Engagement phases and build standards |
| `case-studies.html` | Case studies (switchable tabs) |
| `our-story.html` | The story behind the vision |
| `book-a-review.html` | Process Review request form |
| `free-diagnosis.html` | Free Business Diagnosis: five questions, a preliminary report, then a booking |

## Shared files

- `assets/css/styles.css`: the compiled site stylesheet (brand colours, fonts, spacing, layout)
- `tailwind.config.js` and `src/input.css`: the source for `styles.css`
- `assets/js/main.js`: mobile menu, booking form, case-study tabs. The email address and WhatsApp number that receive Process Review requests are at the top of this file.
- `assets/css/site.css`: icon styles
- `assets/img/emblem.svg`: brand emblem
- `assets/img/systems-illustration.svg`: hero and case-study illustration

The header and footer are repeated in each page. If you change a menu link, change it in every page.

## Publishing

The site works on GitHub Pages: Settings → Pages → Deploy from branch → `main`, folder `/ (root)`.

## Changing the styling

The pages use a compiled stylesheet, so the site does not depend on any styling service at load time. If you add or change Tailwind classes in a page, rebuild it:

```
npm install -D tailwindcss@3 @tailwindcss/forms @tailwindcss/container-queries
npx tailwindcss -c tailwind.config.js -i src/input.css -o assets/css/styles.css --minify
```

Then commit the updated `assets/css/styles.css`.

## Ask Projectile and bookings

Three server functions (Vercel: `api/`, Netlify: `netlify/functions/`, shared code in `lib/`):

- `/api/ask`: the "Ask Projectile" button on the booking form. Suggests a starting system from the visitor's description. Booking is locked until this has run.
- `/api/chat`: the floating Ask Projectile chat on every other page. Answers questions about Projectile from the site's own text (`lib/knowledge.mjs`) and collects booking details. The visitor presses "Confirm booking" to book.
- `/api/book`: saves a booking from the form or the chat. Sends it to a Google Apps Script web app, which writes it to the Google Sheet, emails the client a confirmation and notifies projectilemodops@gmail.com.

AI providers are tried in order until one answers: Groq, Gemini, then a backup model of each. If none can be reached, the form falls back to a keyword suggestion, the chat offers the booking page and WhatsApp, and a booking that cannot be saved keeps the form filled in and offers WhatsApp.

After editing page text, run `python3 scripts/build_knowledge.py` so the chat knows about the change.

### Cloudflare Pages

The site also runs on Cloudflare Pages (project `projectileconsulting`), connected to this repository. Every push to `main` publishes it.

- Build command: `node scripts/build-cloudflare.mjs`. Output folder: `dist`. It holds the public pages only.
- Server functions: `functions/api/`, sharing the code in `lib/`.
- Environment variables live in the Cloudflare dashboard (Workers & Pages > projectileconsulting > Settings > Variables and Secrets). Add each one as a Secret, under Production. Changes take effect on the next deployment.
- Do not add a `wrangler.toml` or `wrangler.jsonc` file: it would take over the project's settings from the dashboard.

### Environment variables (Cloudflare, Vercel and Netlify)

| Variable | Required | Default |
|---|---|---|
| `GEMINI_API_KEY` | yes (or Groq) | |
| `GROQ_API_KEY` | yes (or Gemini) | |
| `BOOKING_WEBHOOK_URL` | for bookings | Apps Script web app URL |
| `BOOKING_SECRET` | for bookings | printed by `setup()` in the Apps Script |
| `GEMINI_MODEL` | no | `gemini-3.5-flash-lite` |
| `GEMINI_BACKUP_MODEL` | no | `gemini-3.8-flash` |
| `GROQ_MODEL` | no | `openai/gpt-oss-120b` |
| `GROQ_BACKUP_MODEL` | no | `openai/gpt-oss-20b` |

### Google Sheet setup

1. Signed in as projectilemodops@gmail.com, create a Google Sheet called "Projectile bookings".
2. Extensions > Apps Script. Replace the code with `google-apps-script/Code.gs` and save.
3. Choose `setup` in the function menu and press Run. Approve the permissions. Copy the `BOOKING_SECRET` from the execution log.
4. Deploy > New deployment > Web app. Execute as: Me. Who has access: Anyone. Copy the web app URL.
5. Add `BOOKING_WEBHOOK_URL` and `BOOKING_SECRET` on Vercel and Netlify, then redeploy both.

To check the setup, open `/api/book` on the live site (for example https://projectile-consulting.vercel.app/api/book). It should say `"ready": true`.

If you change Code.gs later, use Deploy > Manage deployments > Edit > New version, so the URL stays the same.

## Blog

Posts are Markdown files in `blog/posts/`. See `blog/README.md` for how to write one on GitHub.

- `scripts/build-blog.mjs` turns them into `blog/index.html` and one page per post, using the header and footer from `index.html`.
- `.github/workflows/blog.yml` runs that script on GitHub whenever a post changes (and once a day for future-dated posts), then commits the pages so Vercel and Netlify publish them.
- Posts with `draft: true` are skipped. To preview drafts locally: `BLOG_DRAFTS=1 node scripts/build-blog.mjs`.
- After changing the header or footer in `index.html`, the blog rebuilds automatically.

### Blog admin (/admin)

A private page for writing posts without touching GitHub. Log in with the admin password, write, add pictures, and press Publish. The admin saves the post and pictures to this repository through the GitHub API; the blog workflow then builds the pages and Vercel and Netlify publish them.

Environment variables (Cloudflare, Vercel and Netlify, Production):

| Variable | What it is |
|---|---|
| `ADMIN_PASSWORD` | The password for /admin. Use a long one. |
| `BLOG_GITHUB_TOKEN` | A fine-grained GitHub token for this repository only, with Repository permissions → Contents: Read and write. |

Server code: `lib/admin-core.mjs` (Vercel: `api/admin.mjs`, Netlify: `netlify/functions/admin.mjs`). Page: `admin/index.html` and `assets/js/admin.js`. Sessions last 12 hours. Changing the password logs everyone out.

### Fewer deploys

`scripts/ignore-build.sh` (used by `netlify.toml` and `vercel.json`) skips deploys for commits that only touch `blog/posts/` or `blog/images/`. A blog post therefore deploys once, when the GitHub Action commits the finished pages, instead of once per picture and once for the post file. Saving a draft costs no deploy. Each Netlify production deploy uses 15 credits, so group other changes into one push where possible.
