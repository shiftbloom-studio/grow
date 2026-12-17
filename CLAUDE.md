# CLAUDE.md

## What this is

grow ("grow cloud") is a to-do list that Twitch chat can write to, shown as a transparent OBS browser-source overlay. Hosted publicly at grow.shiftbloom.studio, MIT, self-hostable on Cloudflare. Worker name in config: `grow-cloud`.

## Stack

TypeScript bundled by Wrangler. Cloudflare Workers, one Durable Object (`ChannelRoom`, SQLite + hibernating WebSockets) per channel, D1 for accounts and sessions, Workers rate limiting. Vitest. Node 26 (`engines >=26`, `.node-version`).

## Layout

- `src/index.ts` Worker: routing, REST API, cookie sessions, optional Twitch OAuth, security headers.
- `src/channel.ts` `ChannelRoom` Durable Object: tasks, settings, chat command handling, fan-out, anonymous Twitch IRC while someone is connected.
- `src/commands.ts` pure chat/IRC parsing; `src/fonts.ts` same-origin font serving; `src/legal.ts` imprint/privacy EN+DE; `src/posthog.ts`, `src/accesslog.ts` optional analytics and masked logs.
- `src/pages/` HTML/CSS/JS served as text modules (landing, app, overlay, commands, brand CSS, `bloom.js.txt`, `llms.txt`).
- `migrations/` D1 (`0001_init.sql`, `0002_assets.sql`); `scripts/` social preview image generator (see `scripts/README.md`); `test/` Vitest.

## Commands

```sh
npm install
cp .dev.vars.example .dev.vars              # optional (Twitch login)
npx wrangler d1 migrations apply grow-cloud --local
npm run dev                                 # http://localhost:8787
npm run typecheck
npm test
npm run db:migrate                          # remote D1
npm run deploy
```

CI (PRs only): `npm ci --ignore-scripts`, typecheck, test.

## Deploy

Production deploys through Workers Builds (no GitHub-held token). `wrangler.jsonc` keeps placeholders (`<your-d1-database-id>`); the deploy command substitutes `D1_DATABASE_ID` and `GROW_HOSTNAME` build variables and runs remote migrations before `wrangler deploy`. See the README section "Deploy with Workers Builds". Do not commit real IDs or hostnames beyond the public one.

## Conventions

- Conventional Commits, squash merge, English, Node 26.
- Chat parsing changes need a test in `test/commands.test.ts`.
- Schema changes go in a new numbered migration; never edit an applied one.
- Update `CHANGELOG.md` for user-visible changes.

## Gotchas

- Overlay URLs contain the overlay key: keep `invocation_logs` off and use the masked access log; never log full overlay URLs.
- Overlay links are read-only; dashboard keys and session tokens are stored only as SHA-256 hashes.
- No `workers_dev` route on purpose (it would bypass the zone WAF and rate limits). Durable Objects require Workers Paid.
- The Worker's text-module `rules` in `wrangler.jsonc` are what makes `src/pages/*.html` importable; `src/html.d.ts` types them.
- Browsers must never contact third parties: fonts and posthog-js are proxied from the same origin (CSP stays `'self'`).
