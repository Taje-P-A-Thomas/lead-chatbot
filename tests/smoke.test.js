// End-to-end smoke test for this app against a fake Claude API and a Postgres test database.
// Run: TEST_DATABASE_URL=postgres://user:pass@localhost:5432/aip_test npm test
// (skipped when TEST_DATABASE_URL is not set; CI provides a Postgres service).
const { describe, test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { SKIP, req, url, exportsVercelApp, setup } = require('./helpers');
const { asOwner } = require('./account-helpers');

test('exports its Express app and does not listen when VERCEL is set', () => {
  assert.equal(exportsVercelApp(), 'app');
});

describe('Lead chatbot', { skip: SKIP }, () => {
  /** @type {Awaited<ReturnType<typeof setup>>} */
  let h;
  /** @type {number} */
  let P;
  before(async () => {
    h = await setup({ dashboard: true });
    ({ port: P } = await h.startApp());
  });
  after(() => h && h.stop());

  test('serves its page, base.css and /health (no app.js on this one)', async () => {
    const page = await req(P, '/');
    assert.equal(page.status, 200);
    assert.match(page.data, /<!DOCTYPE html>/);
    assert.match(page.data, /Designed and Developed by <strong>Tajé Pierre André Thomas<\/strong>/);
    assert.equal((await req(P, '/base.css')).status, 200);
    assert.equal((await req(P, '/app.js')).status, 404);
  });

  test('widget.js and lead board are served', async () => {
    const w = await req(P, '/widget.js');
    assert.equal(w.status, 200);
    assert.match(w.data, /api\/chat/);
    assert.equal((await req(P, '/leads.html')).status, 200);
  });

  test('savings estimate', async () => {
    const r = await req(P, '/api/chat', {
      method: 'POST',
      body: { sessionId: 'l1', message: 'My bill is about 30k a month' },
    });
    const est = r.data.events.find((/** @type {{ type: string }} */ e) => e.type === 'estimate').data;
    assert.ok(est.estimated_system_kw >= 1.5);
    assert.ok(est.estimated_payback_years > 0);
  });

  test('lead is not saved without consent', async () => {
    await req(P, '/api/chat', { method: 'POST', body: { sessionId: 'l2', message: 'no consent' } });
    assert.equal((await req(P, '/api/leads', await asOwner(P))).data.totals.all, 0);
  });

  test('lead saved, scored hot, and updated in place on a second save', async () => {
    await req(P, '/api/chat', { method: 'POST', body: { sessionId: 'l1', message: 'My name is Test, call me' } });
    await req(P, '/api/chat', { method: 'POST', body: { sessionId: 'l1', message: 'My name is Test again' } });
    const r = await req(P, '/api/leads', await asOwner(P));
    assert.equal(r.data.totals.all, 1);
    assert.equal(r.data.leads[0].temperature, 'hot');
    assert.ok(r.data.leads[0].estimate.estimated_cost_jmd > 0);
  });

  test('status update and CSV export', async () => {
    const { leads } = (await req(P, '/api/leads', await asOwner(P))).data;
    const p = await req(
      P,
      `/api/leads/${leads[0].id}`,
      await asOwner(P, { method: 'PATCH', body: { status: 'contacted' } }),
    );
    assert.equal(p.data.lead.status, 'contacted');
    const csv = await req(P, '/api/leads.csv', await asOwner(P));
    assert.match(csv.data, /Test Lead/);
    assert.match(String(csv.headers.get('content-type')), /text\/csv/);
  });

  test('CORS preflight for the widget', async () => {
    const r = await fetch(url(P, '/api/chat'), {
      method: 'OPTIONS',
      headers: { origin: 'https://example.com', 'access-control-request-method': 'POST' },
    });
    assert.equal(r.status, 204);
    assert.equal(r.headers.get('access-control-allow-origin'), '*');
  });

  test('reports leads to the dashboard', async () => {
    const events = await h.dashboardEvents('lead-chatbot');
    assert.ok(events.some((e) => e.type === 'lead'));
  });

  test('ADMIN_KEY locks the lead board', async () => {
    const { port } = await h.startApp({ ADMIN_KEY: 'secret' });
    const owner = { headers: { 'x-owner-key': 'secret' } };
    assert.equal((await req(port, '/api/leads')).status, 401);
    assert.equal((await req(port, '/api/leads?key=secret')).status, 401, 'a key in the address is not accepted');
    assert.equal((await req(port, '/api/leads', { headers: { 'x-owner-key': 'wrong' } })).status, 401);
    assert.equal((await req(port, '/api/leads', owner)).status, 200);
    assert.equal((await req(port, '/api/leads.csv', owner)).status, 200);
    assert.equal((await req(port, '/api/leads/L-5EED03', { method: 'PATCH', body: { status: 'won' } })).status, 401);
  });

  test('every Claude request used the configured model', () => {
    assert.ok(h.mock.calls.length > 3);
    assert.ok(h.mock.calls.every((c) => c.body.model === 'claude-sonnet-5-5'));
  });
});
