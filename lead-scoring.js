// How a lead is scored (hot, warm or cold, with the reasons) and the rough solar savings estimate
// the chatbot gives. Pure functions, no saved data.
const business = require('./business.json');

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

module.exports = { TIMELINES, PROPERTY, INTERESTS, scoreLead, estimate };
