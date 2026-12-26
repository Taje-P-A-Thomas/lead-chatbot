const key = new URLSearchParams(location.search).get('key') || '';
const q = key ? `?key=${encodeURIComponent(key)}` : '';
document.getElementById('csv').href = `/api/leads.csv${q}`;

const esc = (s) =>
  String(s ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
const jmd = (n) => (n ? `JMD ${Number(n).toLocaleString()}` : '');
const STATUSES = ['new', 'contacted', 'quoted', 'won', 'lost'];

async function load() {
  const res = await fetch(`/api/leads${q}`);
  const data = await res.json();
  const rows = document.getElementById('rows');
  if (!res.ok) {
    rows.innerHTML = `<tr><td colspan="6" class="error-banner">${esc(data.error)} Add ?key=YOUR_ADMIN_KEY to the address.</td></tr>`;
    return;
  }
  document.getElementById('kAll').textContent = data.totals.all;
  document.getElementById('kHot').textContent = data.totals.hot;
  document.getElementById('kWarm').textContent = data.totals.warm;
  document.getElementById('kCold').textContent = data.totals.cold;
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

document.getElementById('rows').addEventListener('change', async (e) => {
  const id = e.target.dataset?.id;
  if (!id) return;
  await fetch(`/api/leads/${encodeURIComponent(id)}${q}`, {
    method: 'PATCH',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ status: e.target.value }),
  });
});

load();
setInterval(load, 15000);
