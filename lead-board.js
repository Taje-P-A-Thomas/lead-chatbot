// The sales team's lead board: the leads with their scores, status changes and a CSV export.
// Owner-only (lib/owner-access.js): a member sees their own workspace's leads, the demo account looks
// at the live demo without changing anything, and the owner manages the live demo.
const express = require('express');
const { requireOwner, requireOwnerChange } = require('./lib/owner-access');
const { report } = require('./lib/dashboard');
const { APP_ID, db } = require('./state');
const { scoreLead, estimate } = require('./lead-scoring');

const router = express.Router();

// The lead board always holds three realistic sample leads (sample: true), so the board, scores and
// Export CSV show something on a first visit. Fixed ids keep it idempotent. SAMPLE_DATA=0 turns it off.
function ensureSampleLeads() {
  if (process.env.SAMPLE_DATA === '0') return;
  /** @param {number} h  hours */
  const ago = (h) => new Date(Date.now() - h * 3600e3).toISOString();
  const samples = [
    {
      id: 'L-5EED03',
      createdAt: ago(74),
      status: 'new',
      name: 'Simone Allen',
      email: 'simone.allen@example.com',
      parish: 'Manchester',
      property_type: 'home',
      owns_property: false,
      monthly_bill_jmd: 14000,
      interest: 'solar water heater',
      timeline: 'just researching',
      best_time_to_call: 'email first',
      notes:
        'Renting in Mandeville. Interested in a solar water heater; will check with the landlord before a site visit.',
    },
    {
      id: 'L-5EED02',
      createdAt: ago(27),
      status: 'contacted',
      name: 'Devon Reid',
      phone: '+1 876 555 9083',
      email: 'devon@reidseafood.example',
      parish: 'St James',
      property_type: 'business',
      owns_property: true,
      monthly_bill_jmd: 145000,
      interest: 'grid-tied solar',
      timeline: '1-3 months',
      best_time_to_call: 'mornings before 11',
      notes:
        'Owns a 40-seat seafood restaurant in Montego Bay. Air conditioning and a walk-in freezer drive the bill. Asked about financing.',
    },
    {
      id: 'L-5EED01',
      createdAt: ago(2),
      status: 'new',
      name: 'Marsha Campbell',
      phone: '+1 876 555 2741',
      email: 'marsha.campbell@example.com',
      parish: 'St Andrew',
      property_type: 'home',
      owns_property: true,
      monthly_bill_jmd: 38000,
      interest: 'solar + battery backup',
      timeline: 'asap',
      best_time_to_call: 'weekday evenings after 5',
      notes:
        'Mentions frequent outages. Works from home, needs wifi, fridge and fans running when JPS goes off. Concrete roof.',
    },
  ];
  for (const s of samples) {
    if (db.data.leads.some((l) => l.id === s.id)) continue;
    // Every sample has its own email; the phone stays empty where a sample has none.
    /** @type {Lead} */
    const lead = { phone: '', source: 'website (sample lead)', sample: true, ...s, updatedAt: s.createdAt };
    lead.estimate = estimate(lead.monthly_bill_jmd);
    Object.assign(lead, scoreLead(lead));
    db.push('leads', lead, 500);
  }
}

router.get('/api/leads', requireOwner, (req, res) => {
  ensureSampleLeads();
  const leads = [...db.data.leads].sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
  /** @param {string} t */
  const count = (t) => leads.filter((l) => l.temperature === t).length;
  res.json({
    access: req.ownerAccess,
    leads: leads.slice(0, 200),
    totals: { all: leads.length, hot: count('hot'), warm: count('warm'), cold: count('cold') },
  });
});

router.patch('/api/leads/:id', requireOwnerChange, express.json(), (req, res) => {
  const lead = db.data.leads.find((l) => l.id === req.params.id);
  if (!lead) return res.status(404).json({ error: 'Lead not found.' });
  const status = req.body?.status;
  if (!['new', 'contacted', 'quoted', 'won', 'lost'].includes(status))
    return res.status(400).json({ error: 'Invalid status.' });
  lead.status = status;
  db.save();
  if (status === 'won') report(APP_ID, 'lead_won', {});
  res.json({ lead });
});

router.get('/api/leads.csv', requireOwner, (req, res) => {
  ensureSampleLeads();
  /** @type {(keyof Lead)[]} */
  const cols = [
    'id',
    'createdAt',
    'status',
    'temperature',
    'score',
    'name',
    'phone',
    'email',
    'parish',
    'property_type',
    'owns_property',
    'monthly_bill_jmd',
    'interest',
    'timeline',
    'best_time_to_call',
    'notes',
  ];
  /** @param {unknown} v */
  const cell = (v) => {
    let s = v === undefined || v === null ? '' : String(v);
    if (/^[=+\-@]/.test(s)) s = `'${s}`; // stop spreadsheet formula injection
    return `"${s.replace(/"/g, '""')}"`;
  };
  const csv = [cols.join(','), ...db.data.leads.map((l) => cols.map((c) => cell(l[c])).join(','))].join('\n');
  res.setHeader('content-type', 'text/csv');
  res.setHeader('content-disposition', 'attachment; filename="leads.csv"');
  res.send(csv);
});

module.exports = router;
