# Lunga Agent landing page

A static page (index.html) with a sign-up form, hosted on Vercel.

- `api/interest.js` saves each sign-up to the Postgres database in `DATABASE_URL` (Neon).
- Download every sign-up as a spreadsheet: open `https://YOUR-SITE/api/interest`. The browser asks for a user name (type anything) and a password (the ADMIN_KEY).
- Protections: hidden bot field, one sign-up per email, flood limits per network and overall, allowed origins only, strict security headers in `vercel.json`.
- `src/main.js` is the source of the animation in `js/main.js` (Three.js and GSAP). To rebuild it:

```bash
mkdir -p /tmp/lb && (cd /tmp/lb && npm i gsap@3.15.1 three@0.187.0 esbuild)
NODE_PATH=/tmp/lb/node_modules /tmp/lb/node_modules/.bin/esbuild src/main.js --bundle --minify --format=esm --target=es2020 --legal-comments=none --outfile=js/main.js
```

## Settings in Vercel (Settings, then Environment Variables)

- `DATABASE_URL`: the Neon connection string.
- `ADMIN_KEY`: a long password you make up (16 characters or more), for downloading the list.
