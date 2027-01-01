# Claude Code prompt: Website Lead-Capture Chatbot

Paste everything below the line into Claude Code to rebuild this app from scratch, or open this folder in Claude Code and use it as the spec when you ask for changes.

---

Build a Node 20+ Express app: an embeddable website chatbot that captures and scores leads, demoed for a fictional Jamaican solar installer ("Blue Mahoe Solar").
- public/widget.js: a self-contained chat bubble (no frameworks) configured by data- attributes on its script tag, calling POST /api/chat on its own origin. Shows an estimate card and a "lead saved" pill when those events come back.
- Backend: Claude tool-use loop with estimate_savings (compute system kW, cost in JMD, monthly savings and payback years in code from assumptions in business.json) and save_lead (requires consent_to_contact true and a phone or valid email; update the same lead if saved twice in a session).
- Score leads in code (hot ≥ 60, warm ≥ 35, else cold). Store in Postgres (lib/store.js). Lead board page with status changes and CSV export (guard against spreadsheet formula injection). Optional ADMIN_KEY via ?key=.
- CORS on /api/chat controlled by ALLOWED_ORIGINS. Landing page that shows the widget and the copy-paste snippet.
- Use @anthropic-ai/sdk with ANTHROPIC_API_KEY and CLAUDE_MODEL. Report chat, lead (with temperature) and lead_won to the dashboard. Rate limit, GET /health.
- Footer: "Designed and Developed by Tajé Pierre André Thomas · AI automation portfolio".

Project conventions:
- No frontend framework or build step. Static files are served from /public.
- Shared helpers live in lib/ (claude.js, store.js, ratelimit.js, dashboard.js) and the shared stylesheets in public/ (base.css, controls.css, visuals.css, status.css, footer-and-access.css). In the full portfolio they are copied from _shared/ by `npm run sync`, so edit them there.
- Deploys to Vercel as one Express function: server.js does `module.exports = app` and only calls app.listen when VERCEL isn't set. Static files live in public/ (served by Vercel's CDN). Data goes to Postgres (Neon) through lib/store.js and DATABASE_URL; no files are written at runtime.
- Write a smoke test that runs the app against a mock of the Claude Messages API (set ANTHROPIC_BASE_URL to the mock) so it can be tested with no API key.
- Keep demo data fictional. Never commit API keys.
