// App 4: AI Lead Capture Chatbot
// A website chat widget that answers questions, qualifies visitors, gives a rough savings
// estimate and saves scored leads for the sales team. Embeddable on any site with one <script> tag.
const express = require('express');
const path = require('path');
const crypto = require('crypto');
const business = require('./business.json');
const { MODEL, textOf, errorHandler, useDemo, aiStatus, createTurn } = require('./lib/claude');
useDemo(require('./demo'));
const { createStore, createSessions, dataMiddleware } = require('./lib/store');
const { rateLimit } = require('./lib/ratelimit');
const { requireOwner } = require('./lib/owner-key');
const { report } = require('./lib/dashboard');

const APP_ID = 'lead-chatbot';
const PORT = process.env.PORT || 3004;
// Leads visitors create clear at midnight (Jamaica time); the three sample leads stay.
const db = createStore('leads', /** @type {LeadsData} */ ({ leads: [] }), { daily: ['leads'] });
/** @type {Sessions<LeadChatSession>} */
const sessions = createSessions(APP_ID); // sessionId -> { messages, page, leadId, lastSeen }, saved in Postgres

// ---------- Scoring & estimates ----------
const TIMELINES = ['asap', '1-3 months', '3-6 months', 'just researching'];
const PROPERTY = ['home', 'business', 'farm', 'other'];
const INTERESTS = ['grid-tied solar', 'solar + battery backup', 'solar water heater', 'not sure'];

/**
 * A 0-100 score, a temperature and the reasons for it.
 * @param {Partial<Lead>} l
 * @returns {{ score: number, temperature: 'hot' | 'warm' | 'cold', reasons: string[] }}
 */
function scoreLead(l) {
  let score = 0;
  /** @type {string[]} */
  const reasons = [];
  const bill = Number(l.monthly_bill_jmd) || 0;
  if (bill >= 40000) {
    score += 30;
    reasons.push('High JPS bill');
  } else if (bill >= 20000) {
    score += 20;
    reasons.push('Medium JPS bill');
  } else if (bill > 0) {
    score += 8;
  }
  if (l.timeline === 'asap') {
    score += 30;
    reasons.push('Wants it ASAP');
  } else if (l.timeline === '1-3 months') {
    score += 20;
    reasons.push('Buying within 3 months');
  } else if (l.timeline === '3-6 months') {
    score += 8;
  }
  if (l.property_type === 'business' || l.property_type === 'farm') {
    score += 10;
    reasons.push('Commercial property');
  }
  if (l.phone) {
    score += 15;
    reasons.push('Gave a phone number');
  } else if (l.email) {
    score += 10;
  }
  if (l.owns_property === true) {
    score += 10;
    reasons.push('Owns the property');
  }
  if (l.parish && !business.serviceArea.map((p) => p.toLowerCase()).includes(String(l.parish).toLowerCase())) {
    score -= 20;
    reasons.push('Outside service area');
  }
  score = Math.max(0, Math.min(100, score));
  return { score, temperature: score >= 60 ? 'hot' : score >= 35 ? 'warm' : 'cold', reasons };
}

/**
 * @param {unknown} monthlyBillJmd
 * @returns {EstimateResult}
 */
function estimate(monthlyBillJmd) {
  const a = business.estimateAssumptions;
  const bill = Number(monthlyBillJmd);
  if (!Number.isFinite(bill) || bill < 2000 || bill > 5_000_000)
    return { error: 'Need a monthly JPS bill between JMD 2,000 and JMD 5,000,000.' };
  const kwhPerMonth = bill / a.tariffJmdPerKwh;
  const systemKw = Math.max(1.5, (kwhPerMonth * a.offsetTarget) / (a.sunHoursPerDay * 30 * a.systemEfficiency));
  const roundedKw = Math.round(systemKw * 2) / 2;
  const cost = roundedKw * a.installedCostJmdPerKw;
  const monthlySavings = bill * a.offsetTarget;
  /** @param {number} n @param {number} to */
  const round = (n, to) => Math.round(n / to) * to;
  return {
    estimated_system_kw: roundedKw,
    estimated_panels: Math.ceil((roundedKw * 1000) / 550),
    estimated_cost_jmd: round(cost, 10000),
    estimated_monthly_savings_jmd: round(monthlySavings, 500),
    estimated_payback_years: Math.round((cost / (monthlySavings * 12)) * 10) / 10,
    note: 'Rough demo estimate for grid-tied solar only, before a site visit. Batteries add cost. Final price comes from the written quote.',
  };
}

// ---------- Tools ----------
/**
 * What Claude sends to save_lead (its input_schema below).
 * @typedef {{ name: string, consent_to_contact: boolean, phone?: string, email?: string, parish?: string,
 *   property_type?: string, owns_property?: boolean, monthly_bill_jmd?: number, interest?: string,
 *   timeline?: string, best_time_to_call?: string, notes?: string }} SaveLeadInput
 */
/** @type {ClaudeTool[]} */
const tools = [
  {
    name: 'estimate_savings',
    description:
      "Rough solar size, cost and savings from the visitor's average monthly JPS bill. Use when they share their bill or ask what they could save.",
    input_schema: {
      type: 'object',
      properties: { monthly_bill_jmd: { type: 'number', description: 'Average monthly electricity bill in JMD' } },
      required: ['monthly_bill_jmd'],
    },
  },
  {
    name: 'save_lead',
    description:
      'Save or update the visitor as a sales lead. Call once you have their name, at least one contact method and their consent to be contacted. Call again to add details later.',
    input_schema: {
      type: 'object',
      properties: {
        name: { type: 'string' },
        phone: { type: 'string' },
        email: { type: 'string' },
        parish: { type: 'string' },
        property_type: { type: 'string', enum: PROPERTY },
        owns_property: { type: 'boolean' },
        monthly_bill_jmd: { type: 'number' },
        interest: { type: 'string', enum: INTERESTS },
        timeline: { type: 'string', enum: TIMELINES },
        best_time_to_call: { type: 'string' },
        notes: {
          type: 'string',
          description: 'Anything useful for the sales call (outages, roof type, questions asked)',
        },
        consent_to_contact: { type: 'boolean', description: 'True only if the visitor clearly agreed to be contacted' },
      },
      required: ['name', 'consent_to_contact'],
    },
  },
];

/**
 * Save or update this chat's lead (only with the visitor's consent and a way to reach them).
 * @param {SaveLeadInput} input
 * @param {LeadChatSession} session
 */
function saveLead(input, session) {
  if (input.consent_to_contact !== true)
    return { error: 'Not saved: ask the visitor if Blue Mahoe Solar may contact them first.' };
  const phone = String(input.phone || '')
    .replace(/[^\d+\s()-]/g, '')
    .slice(0, 25);
  const email = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(input.email || '')) ? String(input.email).slice(0, 120) : '';
  if (!phone && !email) return { error: 'Not saved: need a phone number or a valid email.' };
  const fields = {
    name: String(input.name).slice(0, 80),
    phone,
    email,
    parish: String(input.parish || '').slice(0, 40),
    property_type: input.property_type && PROPERTY.includes(input.property_type) ? input.property_type : '',
    owns_property: typeof input.owns_property === 'boolean' ? input.owns_property : null,
    monthly_bill_jmd: Number(input.monthly_bill_jmd) || null,
    interest: input.interest && INTERESTS.includes(input.interest) ? input.interest : '',
    timeline: input.timeline && TIMELINES.includes(input.timeline) ? input.timeline : '',
    best_time_to_call: String(input.best_time_to_call || '').slice(0, 60),
    notes: String(input.notes || '').slice(0, 600),
  };
  let lead = session.leadId ? db.data.leads.find((l) => l.id === session.leadId) : undefined;
  const isNew = !lead;
  if (!lead) {
    lead = {
      id: `L-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
      createdAt: new Date().toISOString(),
      source: session.page || 'website',
      status: 'new',
    };
    db.push('leads', lead, 500);
    session.leadId = lead.id;
  }
  for (const [k, v] of Object.entries(fields)) if (v !== '' && v !== null) Object.assign(lead, { [k]: v });
  if (lead.monthly_bill_jmd) lead.estimate = estimate(lead.monthly_bill_jmd);
  Object.assign(lead, scoreLead(lead), { updatedAt: new Date().toISOString() });
  db.save();
  if (isNew) report(APP_ID, 'lead', { temperature: lead.temperature, score: lead.score });
  return { ok: true, lead_id: lead.id, updated: !isNew, temperature: lead.temperature };
}

function systemPrompt() {
  return `You are the website assistant for ${business.name}. ${business.about}

GOAL: help visitors, and turn interested visitors into qualified leads for a free consultation.

HOW TO CHAT
- Friendly, clear and short: 1-3 sentences per message. Ask one question at a time.
- Answer their question first, then guide the conversation.
- Qualify naturally, not like a form: what they want (home or business, outages or bill savings), parish, average monthly JPS bill, whether they own the property, and timeline.
- When they share a bill amount, use estimate_savings and explain the result simply. Always say it is a rough estimate before a site visit.
- When they seem interested, offer the free consultation and ask for name, phone or email, and permission to contact them. Only call save_lead with consent_to_contact=true after they agree.
- After saving, tell them a team member will reach out, and roughly what happens next (see PROCESS).
- If they are outside the service area or just researching, still be helpful; save them only if they want to be contacted.
- Use only the facts below. For anything else (exact pricing, technical specs, financing approval), say a specialist will confirm on the call.
- Plain text. **bold** is fine. No headings or tables.

BUSINESS INFO
${JSON.stringify({ ...business, estimateAssumptions: undefined }, null, 2)}`;
}

/**
 * Let Claude answer the visitor's newest message, running its tool calls (up to five steps).
 * @param {LeadChatSession} session
 * @returns {Promise<{ reply: string, events: LeadChatEvent[] }>}
 */
async function runAgent(session) {
  /** @type {LeadChatEvent[]} */
  const events = [];
  for (let step = 0; step < 5; step += 1) {
    const resp = await createTurn({
      model: MODEL,
      max_tokens: 800,
      system: systemPrompt(),
      tools,
      messages: session.messages,
    });
    session.messages.push({ role: 'assistant', content: resp.content });
    if (resp.stop_reason !== 'tool_use') return { reply: textOf(resp), events };
    /** @type {ClaudeContentBlockParam[]} */
    const results = resp.content
      .flatMap((b) => (b.type === 'tool_use' ? [b] : []))
      .map((b) => {
        let out;
        if (b.name === 'estimate_savings') {
          const est = estimate(/** @type {{ monthly_bill_jmd?: number } | undefined} */ (b.input)?.monthly_bill_jmd);
          out = est;
          if (!('error' in est)) events.push({ type: 'estimate', data: est });
        } else if (b.name === 'save_lead') {
          out = saveLead(/** @type {SaveLeadInput} */ (b.input || {}), session);
          if (out.ok)
            events.push({
              type: 'lead',
              text: out.updated ? 'Details updated' : 'Thanks! Your details were sent to our team.',
            });
        } else out = { error: `Unknown tool ${b.name}` };
        return { type: 'tool_result', tool_use_id: b.id, content: JSON.stringify(out) };
      });
    session.messages.push({ role: 'user', content: results });
  }
  return { reply: 'Thanks! A member of our team will follow up with you shortly.', events };
}

/**
 * Keep the chat to its last `max` messages, starting on a visitor message.
 * @param {ClaudeMessageParam[]} messages
 * @param {number} [max]
 */
function trimHistory(messages, max = 40) {
  if (messages.length <= max) return;
  messages.splice(0, messages.length - max);
  while (messages.length && !(messages[0].role === 'user' && typeof messages[0].content === 'string')) messages.shift();
  // Turns kept after a trim lose their thinking blocks: Claude ties each one to the
  // full history it was written with, so replaying it after the cut is rejected.
  for (const m of messages) {
    if (m.role === 'assistant' && Array.isArray(m.content)) {
      m.content = m.content.filter((b) => b.type !== 'thinking' && b.type !== 'redacted_thinking');
    }
  }
}

// ---------- HTTP ----------
const app = express();
app.set('trust proxy', 1);

// CORS for the embeddable widget. Set ALLOWED_ORIGINS="https://site1.com,https://site2.com" to restrict.
const allowed = (process.env.ALLOWED_ORIGINS || '*')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);
app.use('/api/chat', (req, res, next) => {
  const origin = req.headers.origin;
  if (origin && (allowed.includes('*') || allowed.includes(origin))) {
    res.setHeader('Access-Control-Allow-Origin', allowed.includes('*') ? '*' : origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'content-type');
  }
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});

app.use(express.json({ limit: '50kb' }));
app.use(express.static(path.join(__dirname, 'public'))); // local only: on Vercel, public/ is served by the CDN
app.get('/api/ai-status', (req, res) => res.json(aiStatus()));
app.use(dataMiddleware());

app.post('/api/chat', rateLimit(), async (req, res, next) => {
  try {
    /** @type {{ sessionId?: string, message?: string, page?: string }} the widget's request */
    const { sessionId, message, page } = req.body || {};
    const text = String(message || '').trim();
    if (!sessionId || typeof sessionId !== 'string' || sessionId.length > 64 || !text)
      return res.status(400).json({ error: 'sessionId and message are required.' });
    if (text.length > 1000) return res.status(400).json({ error: 'Message too long (max 1000 characters).' });
    let session = await sessions.get(sessionId);
    if (!session) {
      session = { messages: [], page: String(page || '').slice(0, 200) };
      sessions.set(sessionId, session);
    }
    // Count a new chat on its first answered message; a failed turn is rolled back and not reported.
    const firstTurn = !session.messages.some((m) => m.role === 'user' && typeof m.content === 'string');
    session.lastSeen = Date.now();
    session.messages.push({ role: 'user', content: text });
    trimHistory(session.messages);
    const before = session.messages.length;
    try {
      const out = await runAgent(session);
      if (firstTurn) report(APP_ID, 'chat', {});
      res.json(out);
    } catch (err) {
      session.messages.splice(before - 1);
      throw err;
    }
  } catch (e) {
    next(e);
  }
});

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

app.get('/api/leads', requireOwner, (req, res) => {
  ensureSampleLeads();
  const leads = [...db.data.leads].sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
  /** @param {string} t */
  const count = (t) => leads.filter((l) => l.temperature === t).length;
  res.json({
    leads: leads.slice(0, 200),
    totals: { all: leads.length, hot: count('hot'), warm: count('warm'), cold: count('cold') },
  });
});

app.patch('/api/leads/:id', requireOwner, express.json(), (req, res) => {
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

app.get('/api/leads.csv', requireOwner, (req, res) => {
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

app.get('/health', (req, res) => res.json({ ok: true, app: APP_ID }));
app.use(require('./lib/pages').notFound);
app.use(errorHandler);

// On Vercel the exported app is the function. Locally, `npm start` listens on PORT.
module.exports = app;
if (!process.env.VERCEL) app.listen(PORT, () => console.log(`Lead chatbot running on http://localhost:${PORT}`));
