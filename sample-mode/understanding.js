// Reading what a visitor types to the lead chatbot in sample mode: phone, email, electricity bill,
// property, parish, ownership, interest, timeline, name and best time to call.
/** @param {unknown} s */
const cap = (s) => String(s).replace(/\b[a-z]/g, (c) => c.toUpperCase());

// ---------- reading the visitor ----------
const PHONE_RX = /(\+?1[\s.-]?)?\(?876\)?[\s.-]?\d{3}[\s.-]?\d{4}|\b\d{3}[\s.-]\d{4}\b|\+\d[\d\s().-]{8,}\d/;

const EMAIL_RX = /[^\s@<>(),;:]+@[^\s@<>(),;:]+\.[a-z]{2,}/i;

/** A phone number in the message, or "". @param {string} t */
function parsePhone(t) {
  const m = PHONE_RX.exec(t);
  return m ? m[0].trim() : '';
}

/** An email address in the message, or "". @param {string} t */
function parseEmail(t) {
  const m = EMAIL_RX.exec(t);
  return m ? m[0].replace(/[.,]$/, '') : '';
}

/**
 * A monthly JPS bill in JMD (2,000 to 5,000,000), or null.
 * @param {string} text
 * @param {boolean} askedForBill  true when we just asked for the bill (a bare "30" then means 30,000)
 * @returns {number | null}
 */
function parseBill(text, askedForBill) {
  const t = String(text).toLowerCase().replace(PHONE_RX, ' ').replace(EMAIL_RX, ' ');
  const billish =
    askedForBill ||
    /\d\s*(k|thousand|grand)\b|bill|jps|light bill|electric|pay|paying|spend|month|\bjmd\b|j\$|\$/.test(t);
  let m = /(\d+(?:\.\d+)?)\s*(k|thousand|grand)\b/.exec(t);
  /** @type {number | null} */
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

/** "home", "business", "farm" or "". @param {string} t */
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

/** @type {Array<[RegExp, string]>} */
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

/** The parish (or country, when abroad) named, or "". @param {string} t */
function parseParish(t) {
  t = t.toLowerCase();
  for (const [rx, name] of PLACES) if (rx.test(t)) return name;
  const abroad =
    /\b(florida|miami|new york|toronto|canada|usa|united states|england|london|uk|trinidad|barbados|cayman|bahamas)\b/.exec(
      t,
    );
  return abroad ? cap(abroad[1]) : '';
}

/**
 * Whether they own the property: true, false, or null when the message doesn't say.
 * @param {string} t
 * @param {boolean} askedOwns
 * @returns {boolean | null}
 */
function parseOwns(t, askedOwns) {
  t = t.toLowerCase();
  if (/\b(rent|renting|tenant|lease|leasing|landlord)\b|don'?t own|do not own/.test(t)) return false;
  if (/\b(i|we) own\b|my own|our own|owner|own (it|the|my|our)|bought|paid off|mortgage/.test(t)) return true;
  if (askedOwns && /^(yes|yeah|yep|yup|ya|sure|i do|we do|correct|of course)\b/.test(t.trim())) return true;
  if (askedOwns && /^(no|nope|nah)\b/.test(t.trim())) return false;
  return null;
}

/** One of the products, or "". @param {string} t */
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

/** "asap", "1-3 months", "3-6 months", "just researching" or "". @param {string} t @param {boolean} askedTimeline */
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

/** Up to two words of a name, stopping at a word that is not a name. @param {unknown} raw */
function cleanName(raw) {
  /** @type {string[]} */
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

/**
 * The visitor's name, if the message gives one.
 * @param {string} text
 * @param {boolean} askedForName
 */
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

/** When they'd like a call ("mornings", "after 5"...), or "". @param {string} t */
function parseBestTime(t) {
  t = t.toLowerCase();
  const m =
    /(?:after|before|around)\s+\d{1,2}(?::\d{2})?\s*(?:am|pm)?|weekday (mornings?|afternoons?|evenings?)|(?:in the )?(mornings?|afternoons?|evenings?|lunch ?time|weekends?|saturdays?)/.exec(
      t,
    );
  return m ? m[0].replace(/^in the /, '') : '';
}

module.exports = {
  cap,
  PHONE_RX,
  EMAIL_RX,
  parsePhone,
  parseEmail,
  parseBill,
  parseProperty,
  PLACES,
  parseParish,
  parseOwns,
  parseInterest,
  parseTimeline,
  NOT_NAMES,
  cleanName,
  parseName,
  parseBestTime,
};
