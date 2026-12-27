// The lead chatbot's leads and chats (server.js). Global names for the JSDoc comments; only used
// by the type check (npm run typecheck).

/** A rough solar estimate from a monthly bill (estimate() in server.js). */
interface SavingsEstimate {
  estimated_system_kw: number;
  estimated_panels: number;
  estimated_cost_jmd: number;
  estimated_monthly_savings_jmd: number;
  estimated_payback_years: number;
  note: string;
}

/** What estimate() answers: the estimate, or why there is none. */
type EstimateResult = SavingsEstimate | { error: string };

/** A sales lead (db.data.leads). */
interface Lead {
  id: string;
  createdAt: string;
  updatedAt?: string;
  /** The page the chat started on. */
  source: string;
  status: string;
  name?: string;
  phone?: string;
  email?: string;
  parish?: string;
  property_type?: string;
  owns_property?: boolean | null;
  monthly_bill_jmd?: number | null;
  interest?: string;
  timeline?: string;
  best_time_to_call?: string;
  notes?: string;
  estimate?: EstimateResult;
  score?: number;
  temperature?: 'hot' | 'warm' | 'cold';
  reasons?: string[];
  sample?: boolean;
}

/** Everything the lead chatbot saves. */
interface LeadsData {
  leads: Lead[];
}

/** One visitor's chat between messages. */
interface LeadChatSession {
  /** The conversation as sent to Claude. */
  messages: ClaudeMessageParam[];
  /** The page the widget is on. */
  page: string;
  /** The lead saved from this chat, once there is one. */
  leadId?: string;
  lastSeen?: number;
}

/** Something that happened in a chat turn, shown in the widget (an estimate, a saved lead). */
type LeadChatEvent = { type: 'estimate'; data: SavingsEstimate } | { type: 'lead'; text: string };
