// The lead chatbot's saved data: the leads and each chat between messages (Postgres via lib/store.js).
const { createStore, createSessions } = require('./lib/store');

const APP_ID = 'lead-chatbot';
// Leads visitors create clear at midnight (Jamaica time); the three sample leads stay.
const db = createStore('leads', /** @type {LeadsData} */ ({ leads: [] }), {
  daily: ['leads'],
  perAccount: true, // leads from a signed-in member's chats go to their own lead board
});
/** @type {Sessions<LeadChatSession>} */
const sessions = createSessions(APP_ID); // sessionId -> { messages, page, leadId, lastSeen }, saved in Postgres

module.exports = { APP_ID, db, sessions };
