/**
 * What /api/leads sends (server.js).
 * @typedef {Omit<Lead, 'estimate'> & { estimate?: Partial<SavingsEstimate> & { error?: string } }} BoardLead
 * @typedef {{ leads: BoardLead[], totals: { all: number, hot: number, warm: number, cold: number },
 *   error?: string }} Board
 */

/** An element of the board page (every id used here is in leads.html). @param {string} id */
const $ = (id) => /** @type {HTMLElement} */ (document.getElementById(id));

// If the owner set ADMIN_KEY, the board asks for the key once and sends it in a header
// (public/owner-key.js keeps it for this tab only).
$('csv').addEventListener('click', async (e) => {
  if (!ownerKey.get()) return; // no key needed: the plain link downloads the file
  e.preventDefault();
  const res = await fetch('/api/leads.csv', { headers: ownerKey.headers() });
  if (!res.ok) return load();
  const url = URL.createObjectURL(await res.blob());
  const a = Object.assign(document.createElement('a'), { href: url, download: 'leads.csv' });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});

/** @param {unknown} s */
const esc = (s) =>
  String(s ?? '').replace(
    /[&<>"']/g,
    (c) =>
      /** @type {Record<string, string>} */ ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[
        c
      ],
  );
/** @param {unknown} n */
const jmd = (n) => (n ? `JMD ${Number(n).toLocaleString()}` : '');
const STATUSES = ['new', 'contacted', 'quoted', 'won', 'lost'];

async function load() {
  const res = await fetch('/api/leads', { headers: ownerKey.headers() });
  /** @type {Board} */
  const data = await res.json();
  const rows = $('rows');
  if (res.status === 401) {
    if (rows.querySelector('.owner-key-form')) return; // the owner may be typing the key
    rows.innerHTML = '<tr><td colspan="6"><div id="ownerKeyCell"></div></td></tr>';
    ownerKey.showForm($('ownerKeyCell'), Boolean(ownerKey.get()), load);
    return;
  }
  if (!res.ok) {
    rows.innerHTML = `<tr><td colspan="6" class="error-banner">${esc(data.error)}</td></tr>`;
    return;
  }
  $('kAll').textContent = String(data.totals.all);
  $('kHot').textContent = String(data.totals.hot);
  $('kWarm').textContent = String(data.totals.warm);
  $('kCold').textContent = String(data.totals.cold);
  if (!data.leads.length) {
    rows.innerHTML =
      '<tr><td colspan="6" class="muted">No leads yet. Chat with the bot on the website and agree to be contacted.</td></tr>';
    return;
  }
  rows.innerHTML = data.leads
    .map(
      (l) => `
    <tr>
      <td><strong>${esc(l.name)}</strong><div class="muted small">${esc(l.id)} · ${new Date(l.createdAt).toLocaleString()}</div></td>
      <td><span class="pill ${esc(l.temperature)}">${esc(l.temperature)} ${l.score}</span><div class="muted small">${(l.reasons || []).map(esc).join(', ')}</div></td>
      <td>${esc(l.phone)}<div>${esc(l.email)}</div><div class="muted small">${esc(l.best_time_to_call)}</div></td>
      <td>${[l.property_type, l.parish, l.interest, l.timeline].filter(Boolean).map(esc).join(' · ')}<div>${jmd(l.monthly_bill_jmd)}${l.monthly_bill_jmd ? '/month' : ''}</div><div class="muted small">${esc(l.notes)}</div></td>
      <td>${l.estimate && !l.estimate.error ? `${l.estimate.estimated_system_kw} kW<div class="muted small">${jmd(l.estimate.estimated_cost_jmd)}</div>` : ''}</td>
      <td><select data-id="${esc(l.id)}">${STATUSES.map((s) => `<option ${s === l.status ? 'selected' : ''}>${s}</option>`).join('')}</select></td>
    </tr>`,
    )
    .join('');
}

$('rows').addEventListener('change', async (e) => {
  const target = /** @type {HTMLSelectElement} */ (e.target);
  const id = target.dataset?.id;
  if (!id) return;
  await fetch(`/api/leads/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: ownerKey.headers({ 'content-type': 'application/json' }),
    body: JSON.stringify({ status: target.value }),
  });
});

load();
setInterval(load, 15000);
