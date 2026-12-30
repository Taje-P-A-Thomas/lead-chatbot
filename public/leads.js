/**
 * What /api/leads sends (server.js).
 * @typedef {Omit<Lead, 'estimate'> & { estimate?: Partial<SavingsEstimate> & { error?: string } }} BoardLead
 * @typedef {{ leads: BoardLead[], totals: { all: number, hot: number, warm: number, cold: number },
 *   access?: string, error?: string }} Board
 */

/** An element of the board page (every id used here is in leads.html). @param {string} id */
const $ = (id) => /** @type {HTMLElement} */ (document.getElementById(id));

// The board needs a sign-in (public/account.js adds it to every call) or, if the owner set ADMIN_KEY,
// the owner key in a header (public/owner-key.js keeps it for this tab only). So the CSV is fetched
// here with those headers rather than by following the plain link.
$('csv').addEventListener('click', async (e) => {
  e.preventDefault();
  const res = await fetch('/api/leads.csv', { headers: ownerKey.headers() });
  if (!res.ok) {
    window.uiToast(res.status === 401 ? 'Sign in to export the leads.' : 'Could not export the leads.', 'bad');
    return load();
  }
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
/** True for the demo account, which may look at the board but not change it. */
let readOnly = false;

async function load() {
  const res = await fetch('/api/leads', { headers: ownerKey.headers() });
  /** @type {Board} */
  const data = await res.json();
  const rows = $('rows');
  if (res.status === 401) {
    if (rows.querySelector('.owner-gate')) return; // the owner may be typing the key
    rows.innerHTML = '<tr><td colspan="6"><div id="ownerKeyCell"></div></td></tr>';
    ownerKey.showForm($('ownerKeyCell'), Boolean(ownerKey.get()), load);
    return;
  }
  readOnly = data.access === 'demo';
  ownerKey.note(/** @type {HTMLElement} */ (document.querySelector('.board')), data.access);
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
      <td><select data-id="${esc(l.id)}" aria-label="Status of ${esc(l.name)}"${readOnly ? ' disabled title="The demo account can look but not change"' : ''}>${STATUSES.map((s) => `<option ${s === l.status ? 'selected' : ''}>${s}</option>`).join('')}</select></td>
    </tr>`,
    )
    .join('');
}

$('rows').addEventListener('change', async (e) => {
  const target = /** @type {HTMLSelectElement} */ (e.target);
  const id = target.dataset?.id;
  if (!id) return;
  target.disabled = true;
  try {
    const res = await fetch(`/api/leads/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: ownerKey.headers({ 'content-type': 'application/json' }),
      body: JSON.stringify({ status: target.value }),
    });
    const out = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(out.error || 'Could not save the status.');
    window.uiToast(`Marked ${target.value}.`, 'ok');
  } catch (err) {
    window.uiToast(/** @type {Error} */ (err).message, 'bad');
    await load(); // show the saved status again
  } finally {
    target.disabled = readOnly;
  }
});

load();
setInterval(load, 15000);
