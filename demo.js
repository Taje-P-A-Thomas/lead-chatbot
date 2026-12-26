// Sample mode for the lead chatbot: answers in place of the Claude API when no API key is set.
// respond(body) gets the exact request runAgent() sends and scripts what Claude would do:
// answer the visitor's question, qualify them one question at a time (bill, property, parish,
// ownership, timeline), call estimate_savings when they share a JPS bill, and call save_lead once
// they give a name, a phone or email and agree to be contacted (again later to add details).
// The app runs the real tools, so the estimate card and the lead board fill in exactly as live.
const business = require('./business.json');

const jmd = (n) => `JMD ${Math.round(Number(n)).toLocaleString('en-US')}`;
const cap = (s) => String(s).replace(/\b[a-z]/g, (c) => c.toUpperCase());
const safeJson = (s) => {
  try {
    return (typeof s === 'string' ? JSON.parse(s) : s) || {};
  } catch {
    return {};
  }
};
const hash = (s) => {
  let h = 0;
  for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) | 0;
  return h;
};
const pick = (arr, seed) => arr[Math.abs(seed) % arr.length];

function textOfContent(c) {
  if (typeof c === 'string') return c;
  if (Array.isArray(c))
    return c
      .filter((b) => b.type === 'text')
      .map((b) => b.text)
      .join('\n');
  return '';
}

// ---------- reading the visitor ----------
const PHONE_RX = /(\+?1[\s.-]?)?\(?876\)?[\s.-]?\d{3}[\s.-]?\d{4}|\b\d{3}[\s.-]\d{4}\b|\+\d[\d\s().-]{8,}\d/;
const EMAIL_RX = /[^\s@<>(),;:]+@[^\s@<>(),;:]+\.[a-z]{2,}/i;

function parsePhone(t) {
  const m = PHONE_RX.exec(t);
  return m ? m[0].trim() : '';
}
function parseEmail(t) {
  const m = EMAIL_RX.exec(t);
  return m ? m[0].replace(/[.,]$/, '') : '';
}

function parseBill(text, askedForBill) {
  const t = String(text).toLowerCase().replace(PHONE_RX, ' ').replace(EMAIL_RX, ' ');
  const billish =
    askedForBill ||
    /\d\s*(k|thousand|grand)\b|bill|jps|light bill|electric|pay|paying|spend|month|\bjmd\b|j\$|\$/.test(t);
  let m = /(\d+(?:\.\d+)?)\s*(k|thousand|grand)\b/.exec(t);
  let n = null;
  if (m) n = Number(m[1]) * 1000;
  if (n === null) {
    m = /(?:jmd|j\$|jm\$|\$)\s*(\d[\d,]*(?:\.\d+)?)/.exec(t);
    if (m) n = Number(m[1].replace(/,/g, ''));
  }
  if (n === null) {
    m = /\b(\d{1,3}(?:,\d{3})+|\d{4,7})(?:\.\d+)?\b/.exec(t);
    if (m) n = Number(m[1].replace(/,/g, ''));
  }
  if (n === null && askedForBill) {
    m = /\b(\d{1,3})\b/.exec(t);
    if (m && Number(m[1]) >= 2 && Number(m[1]) <= 500 && !/month|year|kw|panel/.test(t)) n = Number(m[1]) * 1000;
  }
  if (n === null || !billish) return null;
  return n >= 2000 && n <= 5_000_000 ? n : null;
}

function parseProperty(t) {
  t = t.toLowerCase();
  if (/\bfarm|greenhouse|poultry|chicken|pig|livestock|irrigation|crops?\b/.test(t)) return 'farm';
  if (
    /business|office|shop|store|restaurant|hotel|guest ?house|company|plaza|warehouse|factory|school|church|commercial|bar\b|salon|supermarket|pharmacy|clinic/.test(
      t,
    )
  )
    return 'business';
  if (/\bhome\b|house|apartment|townhouse|my place|residential|family|villa|condo|\bflat\b/.test(t)) return 'home';
  return '';
}

const PLACES = [
  [/\bkingston\b|half ?way ?tree|new kingston/, 'Kingston'],
  [
    /st\.? ?andrew|saint andrew|stony hill|constant spring|barbican|liguanea|mona|jacks hill|red hills|meadowbrook|papine|cherry gardens/,
    'St Andrew',
  ],
  [/st\.? ?catherine|saint catherine|spanish town|portmore|old harbour|linstead|bog walk/, 'St Catherine'],
  [/clarendon|may pen|chapelton/, 'Clarendon'],
  [/manchester|mandeville|christiana/, 'Manchester'],
  [/st\.? ?ann|saint ann|ocho rios|ochi|runaway bay|browns town/, 'St Ann'],
  [/st\.? ?james|saint james|montego bay|mobay|mo bay/, 'St James'],
  [/westmoreland|negril|savanna-?la-?mar|sav\b/, 'Westmoreland'],
  [/trelawny|falmouth/, 'Trelawny'],
  [/st\.? ?elizabeth|saint elizabeth|black river|santa cruz|treasure beach/, 'St Elizabeth'],
  [/hanover|lucea/, 'Hanover'],
  [/st\.? ?mary|saint mary|port maria|oracabessa|annotto bay/, 'St Mary'],
  [/portland|port antonio/, 'Portland'],
  [/st\.? ?thomas|saint thomas|morant bay|yallahs/, 'St Thomas'],
];
function parseParish(t) {
  t = t.toLowerCase();
  for (const [rx, name] of PLACES) if (rx.test(t)) return name;
  const abroad =
    /\b(florida|miami|new york|toronto|canada|usa|united states|england|london|uk|trinidad|barbados|cayman|bahamas)\b/.exec(
      t,
    );
  return abroad ? cap(abroad[1]) : '';
}

function parseOwns(t, askedOwns) {
  t = t.toLowerCase();
  if (/\b(rent|renting|tenant|lease|leasing|landlord)\b|don'?t own|do not own/.test(t)) return false;
  if (/\b(i|we) own\b|my own|our own|owner|own (it|the|my|our)|bought|paid off|mortgage/.test(t)) return true;
  if (askedOwns && /^(yes|yeah|yep|yup|ya|sure|i do|we do|correct|of course)\b/.test(t.trim())) return true;
  if (askedOwns && /^(no|nope|nah)\b/.test(t.trim())) return false;
  return null;
}

function parseInterest(t) {
  t = t.toLowerCase();
  if (/water heater|hot water|heater/.test(t)) return 'solar water heater';
  if (
    /batter|backup|back-up|outage|blackout|light (go|gone|cut)|power cut|lights? out|keep the lights|off[- ]grid|storm|hurricane/.test(
      t,
    )
  )
    return 'solar + battery backup';
  if (/grid[- ]tied|just (to )?(cut|lower|reduce) (the|my) bill|bill savings|net meter/.test(t))
    return 'grid-tied solar';
  return '';
}

function parseTimeline(t, askedTimeline) {
  t = t.toLowerCase();
  if (
    /just (researching|looking|browsing|curious|checking)|not sure (yet|when)|next year|no rush|someday|eventually|gathering info/.test(
      t,
    )
  )
    return 'just researching';
  if (/3\s*(-|to)\s*6|three to six|six months|6 months|later this year|end of the year|summer/.test(t))
    return '3-6 months';
  if (
    /1\s*(-|to)\s*3|one to three|next month|couple (of )?months|few weeks|2 months|two months|3 months|three months|soonish|in a month/.test(
      t,
    )
  )
    return '1-3 months';
  if (/\basap\b|as soon as|right away|immediately|urgent|this month|this week|soon|now\b|yesterday/.test(t))
    return 'asap';
  if (askedTimeline && /research|look/.test(t)) return 'just researching';
  return '';
}

const NOT_NAMES = new Set(
  'looking wondering interested trying going not sure good fine ok okay ready here calling yes yeah yep no nope please thanks thank just still also so very really in on at it that this one a an the my me him her them us all sorry happy glad done cool great perfect paying spending from based located living renting thinking hoping planning considering curious new back out home house business farm owner tenant the best free available call text email contact sure would like can could will i you we and or but to of for with be is was solar battery batteries bill jps about around kingston st saint morning mornings afternoon afternoons evening evenings weekday weekdays weekend weekends'.split(
    ' ',
  ),
);
function cleanName(raw) {
  const out = [];
  for (const w of String(raw)
    .replace(/[^A-Za-z' -]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)) {
    if (NOT_NAMES.has(w.toLowerCase())) break;
    out.push(w);
    if (out.length === 2) break;
  }
  return out.length ? cap(out.join(' ').toLowerCase()) : '';
}
function parseName(text, askedForName) {
  let m = /\b(?:my name is|my name's|name is|name's|the name is|call me)\s+([A-Za-z][A-Za-z' -]{1,40})/i.exec(text);
  if (m) {
    const n = cleanName(m[1]);
    if (n) return n;
  }
  m = /\b(?:i am|i'm|im|this is|it's|its)\s+([A-Za-z][A-Za-z' -]{1,40})/i.exec(text);
  if (m && (askedForName || /^[A-Z]/.test(m[1]))) {
    const n = cleanName(m[1]);
    if (n) return n;
  }
  if (askedForName) {
    const first = String(text)
      .replace(PHONE_RX, ' ')
      .replace(EMAIL_RX, ' ')
      .split(/[,.;\n]| and /)[0];
    const words = first
      .replace(/[^A-Za-z' ]/g, ' ')
      .split(/\s+/)
      .filter((w) => w && !NOT_NAMES.has(w.toLowerCase()));
    if (words.length >= 1 && words.length <= 3) return cap(words.slice(0, 2).join(' ').toLowerCase());
  }
  return '';
}

function parseBestTime(t) {
  t = t.toLowerCase();
  const m =
    /(?:after|before|around)\s+\d{1,2}(?::\d{2})?\s*(?:am|pm)?|weekday (mornings?|afternoons?|evenings?)|(?:in the )?(mornings?|afternoons?|evenings?|lunch ?time|weekends?|saturdays?)/.exec(
      t,
    );
  return m ? m[0].replace(/^in the /, '') : '';
}

// ---------- conversation ----------
function analyse(messages) {
  let lastUser = -1;
  for (let i = messages.length - 1; i >= 0; i -= 1)
    if (messages[i].role === 'user' && typeof messages[i].content === 'string') {
      lastUser = i;
      break;
    }
  const results = new Map();
  const all = [];
  messages.forEach((m, i) => {
    if (!Array.isArray(m.content)) return;
    for (const b of m.content) {
      if (b.type === 'tool_use') all.push({ id: b.id, name: b.name, input: b.input || {}, index: i });
      if (b.type === 'tool_result')
        results.set(b.tool_use_id, safeJson(typeof b.content === 'string' ? b.content : textOfContent(b.content)));
    }
  });
  all.forEach((c) => {
    c.result = results.get(c.id) || {};
  });
  // Pair each visitor message with the assistant text that came right before it, so short answers
  // ("yes", "St Ann") can be read against the question they answer.
  const turns = [];
  // The widget's greeting (shown in the browser, not sent) asks for the monthly JPS bill.
  let lastAssistant = "What's your average monthly JPS bill?";
  messages.forEach((m, i) => {
    if (m.role === 'assistant') {
      const t = textOfContent(m.content);
      if (t) lastAssistant = t;
    }
    if (m.role === 'user' && typeof m.content === 'string')
      turns.push({ text: m.content, asked: lastAssistant, index: i });
  });
  return {
    userText: lastUser >= 0 ? messages[lastUser].content : '',
    turns,
    turnCalls: all.filter((c) => c.index > lastUser),
    prevCalls: all.filter((c) => c.index < lastUser),
  };
}

const ASK = {
  bill: /monthly jps bill|average (monthly )?(jps )?bill|how much is your (jps|light) bill/i,
  property: /home, a business or a farm/i,
  parish: /which parish/i,
  owns: /own the property|do you own/i,
  timeline: /when are you hoping/i,
  contact: /free consultation\?|best phone number or email|name and (the best )?(phone|number)/i,
  consent: /okay for (our|the) team to contact|ok to contact|permission to contact|may we contact|can we contact/i,
  name: /what name should|and your name/i,
};

function gather(a) {
  const f = {
    bill: null,
    property_type: '',
    parish: '',
    owns_property: null,
    interest: '',
    timeline: '',
    name: '',
    phone: '',
    email: '',
    best_time_to_call: '',
    consent: null,
    notes: [],
  };
  for (const { text, asked } of a.turns) {
    const lower = text.toLowerCase();
    const bill = parseBill(text, ASK.bill.test(asked));
    if (bill) f.bill = bill;
    const p = parseProperty(text);
    if (p) f.property_type = p;
    const parish = parseParish(text);
    if (parish) f.parish = parish;
    const owns = parseOwns(text, ASK.owns.test(asked));
    if (owns !== null) f.owns_property = owns;
    const interest = parseInterest(text);
    if (interest) f.interest = interest;
    const tl = parseTimeline(text, ASK.timeline.test(asked));
    if (tl) f.timeline = tl;
    const name = parseName(text, ASK.name.test(asked) || ASK.contact.test(asked));
    if (name) f.name = name;
    const phone = parsePhone(text);
    if (phone) f.phone = phone;
    const email = parseEmail(text);
    if (email) f.email = email;
    const bt = parseBestTime(text);
    if (bt && (phone || email || ASK.contact.test(asked) || /call|reach|contact/.test(lower))) f.best_time_to_call = bt;
    if (/no consent|don'?t (call|contact|text|email)|do not (call|contact)|not interested|no thanks|stop/.test(lower))
      f.consent = false;
    else if (
      /call me|contact me|reach (out|me)|text me|email me|whatsapp me|get in touch|book (the|a|my) (free )?consult|set (it|that) up|sign me up|yes,? (please|you can|go ahead|sure)|you (can|may) (call|contact|text|email|reach)|that'?s fine|go ahead/.test(
        lower,
      )
    )
      f.consent = true;
    else if (
      ASK.consent.test(asked) &&
      /^(yes|yeah|yep|yup|ya|sure|ok|okay|of course|definitely|absolutely|please do|fine)\b/.test(lower.trim())
    )
      f.consent = true;
    else if ((phone || email) && ASK.contact.test(asked) && f.consent !== false) f.consent = true;
    if (/outage|blackout|light (go|gone|cut)|power cut/.test(lower)) f.notes.push('Mentions frequent outages');
    if (/zinc|concrete|flat roof|shingle|metal roof|roof/.test(lower)) f.notes.push(`Roof: "${text.slice(0, 80)}"`);
    if (/financ|loan|payment plan|credit union/.test(lower)) f.notes.push('Asked about financing');
    if (/water heater|hot water/.test(lower)) f.notes.push('Interested in a solar water heater');
    if (/ac\b|a\/c|air condition/.test(lower)) f.notes.push('Runs air conditioning');
  }
  f.notes = [...new Set(f.notes)];
  return f;
}

function leadInput(f) {
  const input = { name: f.name, consent_to_contact: true };
  if (f.phone) input.phone = f.phone;
  if (f.email) input.email = f.email;
  if (f.parish) input.parish = f.parish;
  if (f.property_type) input.property_type = f.property_type;
  if (f.owns_property !== null) input.owns_property = f.owns_property;
  if (f.bill) input.monthly_bill_jmd = f.bill;
  if (f.interest) input.interest = f.interest;
  if (f.timeline) input.timeline = f.timeline;
  if (f.best_time_to_call) input.best_time_to_call = f.best_time_to_call;
  if (f.notes.length) input.notes = f.notes.join('. ');
  return input;
}
// Saved sessions come back from Postgres (JSONB) with keys reordered, so compare sorted entries.
const canon = (o) =>
  JSON.stringify(
    Object.keys(o || {})
      .sort()
      .map((k) => [k, o[k]]),
  );
const sameLead = (a, b) => canon(a) === canon(b);

// ---------- what to say ----------
function answerQuestion(t, f) {
  const q = t.toLowerCase();
  const out = [];
  if (/water heater|hot water/.test(q))
    out.push(
      'A **solar water heater** gives you hot water without the electric heater. They start from **JMD 180,000 installed** (demo price).',
    );
  else if (/batter|backup|back-up|outage|blackout|light (go|gone)|power cut|off[- ]grid|hurricane/.test(q))
    out.push(
      "For outages you'd want **solar + battery backup**: it keeps your lights, fridge, wifi and fans running when JPS goes off. It's our most popular option for homes. (Grid-tied solar on its own cuts your bill but doesn't keep power on during outages.)",
    );
  if (/financ|loan|payment plan|monthly payment|credit union|afford/.test(q))
    out.push(
      'Yes, financing is available through partner banks and credit unions, subject to approval. A specialist walks you through the options on the call.',
    );
  if (/warrant|guarantee|how long (do|does|will) (they|it|the panels) last|lifespan/.test(q))
    out.push(
      'You get a **25-year panel performance warranty**, a **10-year inverter warranty** and a **2-year workmanship warranty** (demo terms).',
    );
  if (
    /process|how (does|do) (it|this|you) work|what happens|next step|site visit|quote|how long (does|will) (it|install)|install(ation)? take/.test(
      q,
    )
  )
    out.push(
      "It's simple: a free 15-minute phone consultation, a free site visit and roof check, a written quote within 3 business days, then installation in 1-3 days after the deposit.",
    );
  if (/where|which parish|service area|do you (cover|come|serve|install in)|area/.test(q) && !out.length)
    out.push('We install right across Jamaica, all 14 parishes, from Kingston to Westmoreland.');
  if (/how much|cost|price|expensive|cheap/.test(q) && !/water heater|hot water/.test(q))
    out.push(
      f.bill
        ? 'The estimate above is a good starting point; your written quote after the site visit gives the exact price.'
        : "It depends on how much power you use, so the best guide is your JPS bill. Share your average monthly bill and I'll run a quick estimate.",
    );
  if (
    /net meter|sell (back|power)|export|inverter brand|panel brand|which panels|kw(h)? (rate|tariff)|specs?|tesla|powerwall|brand/.test(
      q,
    )
  )
    out.push(
      'Good question. Exact equipment and technical details are confirmed by a specialist on the call, based on your roof and usage.',
    );
  if (/who are you|what is blue mahoe|about (you|the company)/.test(q))
    out.push(
      'Blue Mahoe Solar designs and installs grid-tied solar, battery backup and solar water heaters for homes, businesses and farms across Jamaica.',
    );
  return out.join(' ');
}

function nextQuestion(f, saved) {
  if (!f.bill) return "What's your average monthly JPS bill? I can give you a quick savings estimate.";
  if (!f.property_type) return 'Is this for your home, a business or a farm?';
  if (!f.parish) return 'Which parish is the property in?';
  if (f.owns_property === null) return 'Do you own the property?';
  if (!f.timeline)
    return 'When are you hoping to go solar: ASAP, in 1-3 months, 3-6 months, or just researching for now?';
  if (saved) return '';
  if ((f.phone || f.email) && !f.name) return 'Great, and your name so our specialist knows who to ask for?';
  if ((f.phone || f.email) && f.consent !== true)
    return 'Is it okay for our team to contact you there about a free consultation?';
  if (f.name && !f.phone && !f.email)
    return `Thanks, ${f.name.split(' ')[0]}! What's the best phone number or email to reach you?`;
  if (f.consent === false) return '';
  if (f.timeline === 'just researching')
    return "No pressure at all. If you'd like, I can book a free consultation so you have real numbers to compare: just share your name and the best phone number or email.";
  return 'Would you like a free consultation? Just share your name and the best phone number or email, and our team will reach out.';
}

function estimateText(e, bill) {
  return `For a **${jmd(bill)}** monthly bill, you'd need roughly a **${e.estimated_system_kw} kW** system (about ${e.estimated_panels} panels). That's around **${jmd(e.estimated_cost_jmd)}** installed, saving about **${jmd(e.estimated_monthly_savings_jmd)} a month**, so it pays for itself in roughly **${e.estimated_payback_years} years**. This is a rough grid-tied estimate before a site visit; batteries add cost.`;
}

function respond(body) {
  const messages = Array.isArray(body && body.messages) ? body.messages : [];
  const a = analyse(messages);
  const text = String(a.userText || '').trim();
  const t = text.toLowerCase();
  const f = gather(a);
  const last = a.turns[a.turns.length - 1] || { asked: '' };
  const billNow = parseBill(text, ASK.bill.test(last.asked));

  // 1) A new bill amount: run the estimate first.
  const estNow = a.turnCalls.find((c) => c.name === 'estimate_savings');
  if (billNow && !estNow) return { tool: { name: 'estimate_savings', input: { monthly_bill_jmd: billNow } } };

  // 2) Ready to save (or there's something new to add): save the lead.
  const saveNow = a.turnCalls.find((c) => c.name === 'save_lead');
  const prevSave = [...a.prevCalls].reverse().find((c) => c.name === 'save_lead' && c.result && c.result.ok);
  const ready = f.name && (f.phone || f.email) && f.consent === true;
  const input = ready ? leadInput(f) : null;
  if (ready && !saveNow && (!prevSave || !sameLead(prevSave.input, input)))
    return { tool: { name: 'save_lead', input } };

  // 3) Say something useful.
  const parts = [];
  const seed = hash(text);
  if (estNow && !estNow.result.error) parts.push(estimateText(estNow.result, estNow.input.monthly_bill_jmd));
  else if (estNow)
    parts.push(
      'Hmm, that bill amount looks a bit off. Could you share your average monthly JPS bill in Jamaican dollars (for example "18,000")?',
    );

  const saved = Boolean((saveNow && saveNow.result.ok) || prevSave);
  const answer = estNow ? '' : answerQuestion(text, f);
  if (saveNow && saveNow.result.ok) {
    const first = f.name.split(' ')[0];
    if (saveNow.result.updated)
      parts.push(
        answer
          ? `${answer} I've also added that to your notes for the team, ${first}.`
          : `Got it, ${first}, I've added that to your details for the team.`,
      );
    else {
      if (answer) parts.push(answer);
      const bt = f.best_time_to_call;
      const when = !bt
        ? ' within one business day'
        : /^(mornings?|afternoons?|evenings?)$/.test(bt)
          ? ` in the ${bt.replace(/s$/, '')}`
          : ` ${bt}`;
      const contact = f.phone ? `on **${f.phone}**` : `at **${f.email}**`;
      parts.push(
        `Thanks, ${first}! A Blue Mahoe Solar specialist will reach you ${contact}${when} for your **free 15-minute consultation**. After that comes a free site visit and roof check, then a written quote within 3 business days.`,
      );
    }
  } else if (saveNow) {
    parts.push(
      /consent|contact them/i.test(saveNow.result.error || '')
        ? 'Before I pass this on: is it okay for our team to contact you about a free consultation?'
        : "I just need a phone number or a valid email so our team can reach you. What's best?",
    );
  }

  if (!estNow && !saveNow) {
    const owns = parseOwns(text, ASK.owns.test(last.asked));
    const parish = parseParish(text);
    if (answer) parts.push(answer);
    else if (/^(hi|hello|hey|good (morning|afternoon|evening)|wah gwaan|yo)\b/.test(t))
      parts.push(
        pick(
          ['Hi there! 👋 Happy to help you look at solar.', 'Hey! 👋 Thanks for stopping by Blue Mahoe Solar.'],
          seed,
        ),
      );
    else if (/thank|thanks|appreciate|bless/.test(t))
      parts.push(saved ? "You're welcome! Our team will be in touch soon. ☀️" : "You're welcome! ☀️");
    else if (f.consent === false && /no consent|don'?t (call|contact)|not interested|no thanks/.test(t))
      parts.push("No problem at all, I won't pass your details on. Feel free to keep asking questions here.");
    else if (owns === false)
      parts.push(
        "Thanks for letting me know. Solar usually needs the owner's go-ahead, so it helps to loop in your landlord; we're happy to talk to them too.",
      );
    else if (parseInterest(text) === 'solar + battery backup')
      parts.push(
        'Battery backup is a great fit if outages are a problem: it keeps the essentials running when the grid goes down.',
      );
    else if (parish && !business.serviceArea.includes(parish))
      parts.push(
        `Thanks! We only install in Jamaica, so ${parish} is outside our service area, but I'm happy to answer questions.`,
      );
    else if (parish)
      parts.push(
        pick([`${parish}, perfect, we install there regularly.`, `Great, ${parish} is in our service area.`], seed),
      );
    else if (parseTimeline(text, ASK.timeline.test(last.asked)))
      parts.push(pick(['Good to know, thanks.', 'Perfect, thanks for sharing.'], seed));
    else if (parseProperty(text))
      parts.push(
        parseProperty(text) === 'home'
          ? 'Lovely, homes are most of what we do.'
          : `Great, we do plenty of ${parseProperty(text)} installs.`,
      );
    else if (owns === true) parts.push('Great, that makes things simple.');
    else if (parseName(text, true) || parsePhone(text) || parseEmail(text)) {
      /* the next question picks it up */
    } else if (/^(yes|yeah|yep|yup|sure|ok|okay|great|perfect|cool|alright)\b/.test(t))
      parts.push(saved ? "Perfect, you're all set." : 'Great!');
    else if (text)
      parts.push(
        'Thanks! I can answer questions about solar, battery backup and solar water heaters, and give you a quick savings estimate.',
      );
  }

  const next = nextQuestion(f, saved);
  if (next) parts.push(next);
  else if (saved && !saveNow) parts.push('Anything else I can help with in the meantime?');
  return { text: parts.join(' ') };
}

module.exports = { respond };
