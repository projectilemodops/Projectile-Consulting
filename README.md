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

## Ask Projectile (AI suggestions)

The booking form has an "Ask Projectile" button. It sends the visitor's description to `/api/ask`, which suggests where to start (Mod Ops Lite, or Mod Ops with 1 to 3 modules).

- Server code: `lib/ask-core.mjs`, exposed by `api/ask.mjs` (Vercel) and `netlify/functions/ask.mjs` (Netlify).
- Providers are tried in order until one answers: Gemini, Groq, Gemini backup model, Groq backup model.
- If the API cannot be reached at all, the page falls back to a simple keyword-based suggestion, so the button always responds.

Environment variables (set them in the Vercel or Netlify project settings, never in the code):

| Variable | Required | Default |
|---|---|---|
| `GEMINI_API_KEY` | yes (or Groq) | |
| `GROQ_API_KEY` | yes (or Gemini) | |
| `GEMINI_MODEL` | no | `gemini-3.8-flash` |
| `GEMINI_BACKUP_MODEL` | no | `gemini-3.5-flash-lite` |
| `GROQ_MODEL` | no | `openai/gpt-oss-120b` |
| `GROQ_BACKUP_MODEL` | no | `openai/gpt-oss-20b` |

Netlify drag-and-drop deploys do not run functions. Connect the GitHub repository to Netlify (or use Vercel) for the AI to work.
