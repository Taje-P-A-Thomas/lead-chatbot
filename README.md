# Website Lead-Capture Chatbot

![CI](https://github.com/Taje-P-A-Thomas/lead-chatbot/actions/workflows/ci.yml/badge.svg)

A chat bubble any business can drop onto its website with one script tag. The demo is Blue Mahoe Solar (fictional, Jamaica): the bot answers questions, works out an estimated solar system size, cost and payback from the visitor's light bill, and saves the visitor as a scored lead (hot, warm or cold) only after they agree to be contacted. A lead board shows every lead with a CSV export.

Part of Tajé Thomas's AI portfolio. Designed and Developed by Tajé Pierre André Thomas. Powered by Claude.

**Live demo:** https://taje-lead-chatbot.vercel.app  
**Portfolio pillar:** AI & Software Systems  
**More of my work:** [all projects](https://github.com/Taje-P-A-Thomas?tab=repositories)

## Screenshots

![The sample solar website with the lead chatbot open](docs/screenshots/home.jpg)
_The sample solar website with the lead chatbot open._

![A savings estimate worked out in the chat](docs/screenshots/estimate.jpg)
_A savings estimate worked out in the chat._

![The sales team's lead board, scored hot, warm or cold (demo account)](docs/screenshots/lead-board.jpg)
_The sales team's lead board, scored hot, warm or cold (demo account)._

## How it works

- `public/widget.js` is a self-contained embeddable widget. Settings go on the script tag: `data-title`, `data-subtitle`, `data-color`, `data-greeting`, `data-open`.
- Claude has two tools: `estimate_savings` (the maths is done in code from `business.json`, not guessed) and `save_lead`, which refuses to save without consent and a phone or valid email.
- Leads are scored in code (bill size, timeline, home ownership, parish in the service area) and saved in Postgres (Neon).
- `leads.html` is the lead board: change status (new, contacted, quoted, won, lost) and export CSV.

To put the widget on another site, add:

```html
<script src="https://YOUR-APP.vercel.app/widget.js" data-title="Your Business" data-color="#1d4ed8" defer></script>
```

Then set `ALLOWED_ORIGINS` to that site's address.
- Bot answers show bullet lists and bold properly, built safely (escaped first, fixed tags only).
- The lead board always shows three sample leads; leads from visitors clear at midnight (Jamaica time).

## Demo mode and shared interface

- **Works without a key.** `GET /api/ai-status` tells the page whether `ANTHROPIC_API_KEY` is set. Without it, the header shows "Demo mode", a short note explains that the AI steps are paused, and any AI button opens a friendly explanation instead of a bare error.
- **All 11 apps menu** in the header links every live demo in the portfolio.
- **Look and feel:** a slow-moving light in the hero, cards that fade in and light up under the pointer, phone-safe layouts, and a footer linking the other apps. The shared files are `public/ui.js` and the stylesheets `public/base.css`, `controls.css`, `visuals.css`, `status.css` and `footer-and-access.css`, loaded in that order.

## Quality pass (December 22, 2026)

Every page scores 99 to 100 in Google Lighthouse for performance, accessibility, best practices and SEO on phone and desktop. The font is self-hosted, each page has a description, share preview and its own icon, the app menu works by keyboard with a "Skip to the app" link, unknown addresses get a friendly 404 page, and `vercel.json` adds security headers.

## Accounts

The **Sign in** button in the header opens a small dialog: sign in, create an account with an email and password, or **Try the demo account** in one tap.

- **Signed out** works as before: the shared demo data, cleared at midnight Jamaica time.
- **With your own account** the app saves the leads from their own chats with the widget, on their own lead board to your account, with no daily reset. Only you can see or change it. You can delete the account and everything in it from the account panel.
- **The demo account** is shared by every visitor who taps it and uses the live demo data. It can look at owner views but not change them.
- AI limits don't change when you sign in: the same per-visitor rate limits and sample mode apply to everyone.

The lead board (`/api/leads`, `/api/leads.csv`) needs a sign-in: a member sees and updates their own leads, the demo account can look at (and export) the live demo's leads but not change a status, and the owner (`OWNER_EMAILS`, or the older `ADMIN_KEY`) manages the live demo's leads.

Passwords are hashed with scrypt and a salt per user; a session is a random token sent as `Authorization: Bearer …`, of which only a SHA-256 hash is stored (30 days, 1 day for the demo). Sign-in attempts are limited per visitor and per email (10 per 10 minutes) in Postgres. Accounts live in tables `aip_users` and `aip_auth_sessions`; a member's saved work is filed under their own workspace key, so no account can read another's.

| Route | What it does |
|-------|--------------|
| `POST /api/account/signup` | `{ email, password, name? }` → `{ token, account }` |
| `POST /api/account/signin` | `{ email, password }` → `{ token, account }` |
| `POST /api/account/demo` | signs in to the shared demo account |
| `POST /api/account/signout`, `GET /api/account/me` | sign out; who is signed in |
| `DELETE /api/account` | `{ password }` → deletes the account and its saved work |
| `GET /api/account/members` | owner only: how many accounts, and the newest |

Settings: `OWNER_EMAILS` (comma-separated, also read as `ADMIN_EMAILS`) names the owner's sign-in emails; `SIGN_IN_LIMIT_MAX` changes the sign-in limit. Without a database the account routes answer 503 and the app carries on signed out.

## Run it locally

```bash
npm install
cp .env.example .env   # then add your ANTHROPIC_API_KEY
export $(grep -v '^#' .env | xargs)   # or set the variables another way
npm start
```

Open http://localhost:3004

## Settings

See `.env.example`. `ANTHROPIC_API_KEY` and `DATABASE_URL` are required.

## API

- `POST /api/chat` {sessionId, message} (CORS enabled for the widget)
- `GET /api/leads`
- `PATCH /api/leads/:id` {status}
- `GET /api/leads.csv`
- `GET /widget.js`
- `GET /health`

## Deploy

Import this repository into Vercel as a new project and leave **Root Directory** empty. Add `ANTHROPIC_API_KEY` (your Claude key) and `DATABASE_URL` (a Neon pooled connection string), then deploy. The app creates its own tables on the first visit. Optional: `CLAUDE_MODEL`, `RATE_LIMIT_MAX` and `RATE_LIMIT_WINDOW_MIN`.

## Rebuild or extend it with Claude Code

`CLAUDE_CODE_PROMPT.md` has the prompt that describes this app, ready to paste into Claude Code.

## Built with

| | |
|---|---|
| **Languages** | JavaScript, HTML, CSS, SQL |
| **Tools** | Node.js 24, Express 5, Anthropic SDK (Claude API), Neon Postgres (pg), Vercel Functions, Claude tool use, embeddable widget script, CSV export |
| **Architecture** | One-line script embed on any website → chat widget (JavaScript) → Express 5 API on Vercel Functions → Claude with estimate and save-lead tools → scored leads in Neon Postgres → lead board with CSV export |

## Checks

- `npm run lint`, `npm run typecheck` and `npm run format:check`: ESLint, the JSDoc type check (TypeScript) and Prettier
- `npm test`: unit tests, plus the end-to-end smoke test when `TEST_DATABASE_URL` points at an empty Postgres database (CI runs it on Postgres 16)

## Licence

All rights reserved. Copyright (c) 2026 Tajé Pierre André Thomas. The code is published so people can read it; copying, modifying, distributing or using it needs his written permission. See [LICENSE](LICENSE).
