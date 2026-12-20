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

- `assets/js/tailwind-config.js`: brand colours, fonts and spacing (Tailwind via CDN)
- `assets/js/main.js`: mobile menu, booking form, case-study tabs. The email address and WhatsApp number that receive Process Review requests are at the top of this file.
- `assets/css/site.css`: icon styles
- `assets/img/emblem.svg`: brand emblem

The header and footer are repeated in each page. If you change a menu link, change it in every page.

## Publishing

The site works on GitHub Pages: Settings → Pages → Deploy from branch → `main`, folder `/ (root)`.
