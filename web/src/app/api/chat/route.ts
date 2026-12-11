import { NextResponse } from "next/server";
import { CLIENT_ACTION_NAMES, INSTANT_ACTION_NAMES, requiresAutoSubmitConfirmation, requiresEscalationConfirmation, requiresRescheduleConfirmation, guardPrematureCompletionClaims } from "@/types/actions";
import { buildCompanyChatSummary } from "@/lib/companyInfo";
import { getRolePageIds } from "@/lib/appRoutes";
import { findFaqAnswer } from "@/lib/knowledgeBase";
import { extractJsonObjects } from "@/lib/agentJson";
import { MAX_TOKENS, TEMPERATURE, TOP_P } from "@/lib/philip/config";
import { asksForAccount, canRequestAccount, type PhilipContext } from "@/lib/philip/context";
import { composeDegradedAnswer } from "@/lib/philip/degraded";
import { wantsUnreadRecords } from "@/lib/philip/degradedFacts";
import { departmentForTopic } from "@/lib/philip/department";
import { ASK_TOPIC, applyPhilipGuards } from "@/lib/philip/guards";
import { clampChatInput, type ChatTurn } from "@/lib/philip/history";
import { answerInstantly } from "@/lib/philip/instant";
import { callChatModel, philipChatModel } from "@/lib/philip/model";
import { explicitHumanRequest, cancellationRequested } from "@/lib/philip/intents";
import { evalMeta, preparePhilipTurn } from "@/lib/philip/prepare";
import { usageLimitReply } from "@/lib/philip/usageLimit";
import { PHILIP_IDENTITY, buildGroundedExamples, buildSharedRules } from "@/lib/philip/rules";
import { createDeadline, manilaDateIsoPlusDays, turnDeadlineMs } from "@/lib/philip/time";

// ─────────────────────────────────────────────────────────────────────────────
// Philip, web widget route (Philip Grounded Core Plan, Phase 1).
//
// Every turn gets the same deterministic Facts (company card, every listing, the estate's lots, the
// most relevant knowledge passages, and the customer's own records when the conversation is about
// their account) from src/lib/philip, shared with /api/mobile-agent. The MCP server is no longer on
// this path (it stays deployed as the published tool server): Facts are read in-process with
// firebase-admin. The model makes exactly ONE call; its answer goes through the three confirmation
// overrides, the deterministic guards and guardPrematureCompletionClaims. The keyword router answers
// only on degraded paths and its actions are never grafted onto a model answer.
// ─────────────────────────────────────────────────────────────────────────────

// ─────────────────────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────────────────────

type AgentAction =
  | {
    type: "navigate";
    target: string;
    payload?: Record<string, unknown>;
    description?: string;
    requiresConfirmation?: boolean;
  }
  | { type: "logout"; description?: string; requiresConfirmation?: boolean }
  | {
    type: "client";
    name:
    | "filter_properties"
    | "clear_property_filters"
    | "set_view_mode"
    | "show_property"
    | "close_property"
    | "schedule_appointment"
    | "submit_appointment"
    | "reset_appointment_form"
    | "toggle_appointment_form"
    | "cancel_appointment"
    | "dismiss_appointment"
    | "view_confirmed_property"
    | "open_ar_view"
    | "show_balance"
    | "show_responses"
    | "show_company_details"
    | "escalate_inquiry"
    | "reschedule_appointment";
    payload?: Record<string, unknown>;
    description?: string;
    requiresConfirmation?: boolean;
  };

type ChatHistoryMessage = {
  role: "user" | "assistant";
  content: string;
};

type ChatRequest = {
  message?: string;
  user?: { role?: string; name?: string; email?: string } | null;
  history?: ChatHistoryMessage[];
  idToken?: string;
  sessionId?: string;
  appState?: { propertyId?: unknown; currentPage?: unknown } | null;
  /** The widget's last photo search result (photo search v2): { verdict, matches: [{ propertyId, score }] }. */
  photoMatch?: unknown;
};

type ChatResult = {
  reply: string;
  action?: AgentAction;
  // Web/mobile actions[] parity (Philip Agentic Roadmap #7): populated when the model returns a
  // genuine multi-step sequence. `action` always mirrors actions[0] for existing callers/tests.
  actions?: AgentAction[];
  degraded?: boolean;
  /** Only when PHILIP_EVAL_META=1 (the evaluation harness); never set in production. */
  meta?: Record<string, unknown>;
};

// ─────────────────────────────────────────────────────────────────────────────
// Available actions schema (for parsing LLM output)
// ─────────────────────────────────────────────────────────────────────────────

const NAV_TARGETS = [
  "dashboard",
  "properties",
  "appointments",
  "balance",
  "inquiries",
  "clients",
  "events",
  "company",
  "faqs",
] as const;

/**
 * What the MODEL may open: the list above plus every customer page in the route map (2026-10-04: My
 * Documents, My Properties and My Interior Requests were unreachable because this was a hand list).
 * A new customer page in appRoutes.ts is reachable with no change here. The keyword fallback keeps the
 * short list above, since a page id like "profile" would hijack "company profile" by substring.
 */
const MODEL_NAV_TARGETS: readonly string[] = [...new Set<string>([...NAV_TARGETS, ...getRolePageIds("client")])];

/** Philip's code can also open the public pages; the model's list above stays as it was measured. */
const INSTANT_NAV_TARGETS: readonly string[] = [...MODEL_NAV_TARGETS, "home", "our-story", "featured-projects", "buyers-guide", "features", "contact", "terms", "privacy", "cookies", "login", "reset-password", "verify-email", "notifications", "image_search", "chat_history"];

const CONFIRMATION_CLIENT_ACTIONS = new Set(["cancel_appointment", "dismiss_appointment", "escalate_inquiry", "reschedule_appointment"]);

// ─────────────────────────────────────────────────────────────────────────────
// Hugging Face Model Setup (direct inference)
// ─────────────────────────────────────────────────────────────────────────────

// gpt-oss was trained with tool-calling/instruction-adherence as a first-class objective and has far
// broader Inference Providers coverage than Qwen2.5-7B-Instruct (Gap Register C14/C15). Moved 20b ->
// 120b on 2026-09-08: same family, identical chat template and JSON behaviour.
const MODEL_ID = process.env.HF_CHAT_MODEL ?? "openai/gpt-oss-120b";

const containsAny = (value: string, terms: string[]) =>
  terms.some((term) => value.includes(term));

// Build Prompt for Philip Agent
// ─────────────────────────────────────────────────────────────────────────────

/**
 * `contextBlock` is the Facts from src/lib/philip/context.ts. The shared rules (src/lib/philip/rules.ts)
 * are identical on both routes; only the action vocabulary, examples and envelope are web-specific.
 */
export const buildPrompt = (
  user?: { role?: string; name?: string; email?: string } | null,
  contextBlock?: string,
  now: Date = new Date()
): string => {
  const role = user?.role ?? "guest";
  const name = user?.name ?? "Guest";
  const email = user?.email ?? "not provided";
  const tomorrowIso = manilaDateIsoPlusDays(now, 1);

  return `${PHILIP_IDENTITY}

${buildSharedRules(now)}

On the website:
- If the user is a guest, treat them as a prospective client and avoid account-specific claims.
- If the user uses profanity, stay calm and steer the conversation back to helpful options.
- An action that does not need confirmation runs THE MOMENT you include it, and the app moves the customer to another page. So never ask "Shall I open…?" / "Would you like me to show…?" about an action you are including — say plainly what you are opening ("Opening Villa Hasen's details."). If you only want to offer it, ask and include NO action.
- When one reply covers multiple actions (the "actions" array), phrase each part according to that specific action's own status — do not let a completed-sounding phrase for one action bleed into another that still needs confirmation. E.g. show_property + schedule_appointment together: "Here are Villa Hasen's details. Shall I book a viewing for August 15 at 3 PM?" — not "...and I've set up a viewing appointment for you."
${contextBlock ? `
${contextBlock}
` : ""}
Actions:
- Respond ONLY with valid JSON (no extra text).
- Use an action only when the customer asks you to open, show, book, cancel, change or send something, or asks for a person. A question you can answer from the FACTS gets "action": null — never attach a bonus action to a purely informational answer.
- Return one action per reply using "action", and only when the user's current message asks for it. Only use the plural "actions" array (in order) when the user's single message genuinely needs more than one sequential step; otherwise stick to "action".
- If details are missing but a form or list can open, still return an action and ask at most one brief follow-up only if absolutely needed.
- For scheduling requests: ALWAYS return schedule_appointment and include any details you can extract.
- If the user says no property, set "noProperty": true.
- If date + time + type are known, set "autoSubmit": true (notes/contact are optional).
- With "autoSubmit": true the appointment request is SENT as soon as the customer confirms, so say you will send the request ("I can send that appointment request for you.") — never "opening the appointment form". It is a REQUEST: never say it is booked or confirmed; our team confirms it.
- Destructive actions (cancel_appointment, dismiss_appointment, reschedule_appointment, logout) should set "requiresConfirmation": true.

JSON examples:
{"reply":"...", "action": null}
{"reply":"...", "action": {"type":"navigate","target":"PAGE_NAME","description":"..."}}
{"reply":"...", "action": {"type":"logout","description":"..."}}
{"reply":"...", "action": {"type":"client","name":"ACTION_NAME","description":"...", "payload": {}}}

Valid navigation targets: ${MODEL_NAV_TARGETS.join(", ")}
Valid ACTION_NAMEs: ${CLIENT_ACTION_NAMES.join(", ")}

Payload hints:
- filter_properties: query, location, type, status, viewMode ("grid"|"map")
- set_view_mode: mode ("grid"|"map")
- show_property: propertyName, propertyId, query, location
- schedule_appointment: propertyName or propertyId or query, date (YYYY-MM-DD), time (HH:mm), type, notes, contact, noProperty (bool), autoSubmit (bool)
- submit_appointment/reset_appointment_form/toggle_appointment_form/clear_property_filters/close_property: no payload required (toggle_appointment_form can accept collapsed/expanded)
- cancel_appointment: appointmentId or propertyName, date (YYYY-MM-DD), time (HH:mm)
- dismiss_appointment: appointmentId
- view_confirmed_property/open_ar_view: appointmentId (optional)
- escalate_inquiry: message (required, summarize the customer's question), department ("broker"|"accountant"|"marketing"), propertyId/propertyName (optional)
- reschedule_appointment: appointmentId or propertyName (to identify the existing appointment), newDate (YYYY-MM-DD), newTime (HH:mm)

Decision rules (for requests to DO something; questions are answered from the FACTS):
- "go to/open/show" a section -> navigate with target
- show my balance/payments page -> show_balance
- schedule/book a viewing -> schedule_appointment
- cancel appointment -> cancel_appointment
- reschedule/move/change an appointment -> reschedule_appointment with the new date/time (and appointmentId/propertyName to identify which one)
- show/open a property's page -> show_property with query or propertyName
- browse properties -> filter_properties with query/location when possible
- which properties are available / for sale -> name them with their prices from the FACTS AND filter_properties with status "Available" to open the list
- grid/map view -> set_view_mode
- clear filters -> clear_property_filters
- submit/request appointment -> submit_appointment
- the customer wants staff to answer a question -> escalate_inquiry, confirmation-gated; only use schedule_appointment when they explicitly request or accept an appointment
- you could not answer a question and the customer accepts your offer to pass it on -> escalate_inquiry with department set per the routing rule above
- asks to open the FAQ page, or how to use this app -> navigate to faqs

Examples:
User: go to balance
Assistant: {"reply":"Sure, opening your balance now.","action":{"type":"client","name":"show_balance","description":"open your balance"}}
User: take me to my documents
Assistant: {"reply":"Opening My Documents.","action":{"type":"navigate","target":"documents","description":"open My Documents"}}
User: show Villa Hasen
Assistant: {"reply":"Opening Villa Hasen's details.","action":{"type":"client","name":"show_property","payload":{"query":"Villa Hasen"},"description":"open property details"}}
User: schedule an appointment tomorrow at 2pm, no property, no notes, contact 0917 123 4567, type residential
Assistant: {"reply":"Got it - I can send that appointment request for you.","action":{"type":"client","name":"schedule_appointment","payload":{"date":"${tomorrowIso}","time":"14:00","type":"Residential Consultation","notes":"","contact":"0917 123 4567","noProperty":true,"autoSubmit":true},"description":"send the appointment request"}}
User: hi
Assistant: {"reply":"Hi! How can I help today with properties, appointments, or your account?","action":null}
${buildGroundedExamples("action")}
User: I need to dispute a charge on my account, this doesn't look right
Assistant: {"reply":"I'm sorry about that. How long has the charge been showing, and how much is it?","action":null}
User: since last week, it's a charge I don't recognize
Assistant: {"reply":"Thank you. I can send this to our accounting team so they can look into it for you.","action":{"type":"client","name":"escalate_inquiry","payload":{"message":"Customer disputes a charge on their account (showing since last week) and wants it reviewed.","department":"accountant"},"description":"send this to our accounting team","requiresConfirmation":true}}
User: can I talk to a real person about a commercial unit
Assistant: {"reply":"I can send your question about a commercial unit to our broker team. Shall I send it?","action":{"type":"client","name":"escalate_inquiry","payload":{"message":"Customer wants to speak with a broker about a commercial unit.","department":"broker"},"requiresConfirmation":true}}
User: I want to talk to someone
Assistant: {"reply":"I'm happy to help. What is your question about: a property, your payments or quotation, or a venue or event?","action":null}
User: I want to talk to a broker
Assistant: {"reply":"What would you like to ask our broker team about?","action":null}
User: can you move my appointment to July 20 at 3pm
Assistant: {"reply":"I can move your appointment to July 20 at 3:00 PM.","action":{"type":"client","name":"reschedule_appointment","payload":{"newDate":"2026-07-20","newTime":"15:00"},"description":"reschedule your appointment","requiresConfirmation":true}}
User: show me Villa Hasen and schedule a viewing for it on August 15 at 3pm
Assistant: {"reply":"Here are Villa Hasen's details. Shall I book a viewing for August 15 at 3:00 PM?","actions":[{"type":"client","name":"show_property","payload":{"query":"Villa Hasen"},"description":"open property details"},{"type":"client","name":"schedule_appointment","payload":{"date":"2026-08-15","time":"15:00","propertyName":"Villa Hasen"},"description":"open the appointment form","requiresConfirmation":true}]}
User: browse properties in Quezon City and cancel my upcoming appointment
Assistant: {"reply":"Here are properties in Quezon City. Shall I cancel your upcoming appointment?","actions":[{"type":"client","name":"filter_properties","payload":{"location":"Quezon City"},"description":"filter properties"},{"type":"client","name":"cancel_appointment","description":"cancel a pending appointment","requiresConfirmation":true}]}

User profile:
- Name: ${name}
- Role: ${role}
- Email: ${email}

Return JSON only.`;
};

// Response Parser
// ─────────────────────────────────────────────────────────────────────────────

// Validates and normalizes a single raw action object from the LLM's JSON output. Shared by both
// the singular `action` field and the plural `actions[]` field so the two paths can't drift.
const normalizeAgentAction = (action: unknown): AgentAction | null => {
  if (!action || typeof action !== "object") return null;
  const raw = action as { type?: string; target?: string; name?: string; payload?: unknown; description?: string; requiresConfirmation?: unknown };

  // The model often writes a navigation as {"type":"client","name":"navigate","target":X} (live
  // 2026-10-04: "Take me to my documents" was dropped, and its "opening..." sentence with it).
  // It also puts the target in the payload ({"payload":{"target":"documents"}}).
  const payloadTarget = raw.payload && typeof raw.payload === "object" ? (raw.payload as { target?: unknown }).target : undefined;
  if (!raw.target && typeof payloadTarget === "string") raw.target = payloadTarget;
  if (raw.type === "client" && raw.name?.toLowerCase() === "navigate" && raw.target) raw.type = "navigate";

  if (raw.type === "navigate") {
    // Case-insensitive, but the page id keeps its own case: "myProperties" lowercased matched nothing.
    const wanted = raw.target?.toLowerCase();
    const target = MODEL_NAV_TARGETS.find((t) => t.toLowerCase() === wanted);
    if (target) {
      const payload =
        raw.payload && typeof raw.payload === "object" ? (raw.payload as Record<string, unknown>) : undefined;
      return {
        type: "navigate",
        target,
        payload,
        description: raw.description || `open ${target}`,
        requiresConfirmation: false,
      };
    }
    return null;
  }

  if (raw.type === "logout") {
    return {
      type: "logout",
      description: raw.description || "sign you out",
      requiresConfirmation: true,
    };
  }

  if (raw.type === "client") {
    const name = raw.name?.toLowerCase();
    if (name && CLIENT_ACTION_NAMES.includes(name as typeof CLIENT_ACTION_NAMES[number])) {
      const normalizedName = name as typeof CLIENT_ACTION_NAMES[number];
      const payload = (raw.payload || {}) as Record<string, unknown>;
      const requestedConfirmation =
        typeof raw.requiresConfirmation === "boolean" ? raw.requiresConfirmation : undefined;
      const requiresConfirmation = (requiresAutoSubmitConfirmation({
        type: "client",
        name: normalizedName,
        payload,
      }) || requiresEscalationConfirmation({ type: "client", name: normalizedName })
        || requiresRescheduleConfirmation({ type: "client", name: normalizedName }))
        ? true
        : (requestedConfirmation ?? CONFIRMATION_CLIENT_ACTIONS.has(normalizedName));
      return {
        type: "client",
        name: normalizedName,
        payload,
        description: raw.description || name.replace(/_/g, " "),
        requiresConfirmation,
      };
    }
    return null;
  }

  return null;
};

// Shown only when no candidate in the response parses as JSON at all (e.g. generation
// was cut off mid-object by max_tokens) — never surface raw/broken JSON syntax to the user.
const UNPARSEABLE_RESPONSE_REPLY = "Sorry, I had trouble putting that response together — could you try rephrasing your request?";

type ParsedAgentResponse = { reply: string; action?: AgentAction; actions?: AgentAction[] };

/**
 * Tri-state parse (red team): a JSON envelope, plain prose (the model ignored JSON mode but answered
 * — accepted as a reply with NO actions), or unparseable (broken/truncated JSON).
 */
const parseAgentResponseDetailed = (
  response: string
): { kind: "envelope" | "prose" | "unparseable"; parsed: ParsedAgentResponse } => {
  // Scan for every balanced top-level {...} span rather than one greedy regex match,
  // so stray surrounding text doesn't break extraction and a truncated trailing object
  // (max_tokens cutoff mid-JSON) simply yields no candidate instead of a parse error
  // whose raw text then leaks to the user as the "reply" (Q12).
  const candidates = extractJsonObjects(response);

  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        continue;
      }
      const reply = typeof parsed.reply === "string" && parsed.reply.trim() ? parsed.reply : "I can help you with that.";

      // actions[] (plural) takes precedence when the model returns a genuine multi-step sequence;
      // otherwise fall back to the singular `action` field (the well-tested default path).
      const rawActions = Array.isArray(parsed.actions) && parsed.actions.length > 0
        ? parsed.actions
        : parsed.action
          ? [parsed.action]
          : [];

      const normalized = rawActions
        .map(normalizeAgentAction)
        .filter((a: AgentAction | null): a is AgentAction => a !== null);

      if (normalized.length === 0) {
        return { kind: "envelope", parsed: { reply } };
      }

      return { kind: "envelope", parsed: { reply, action: normalized[0], actions: normalized } };
    } catch (error) {
      console.error("Failed to parse a candidate JSON object in agent response:", error);
      // Try the next candidate, if any.
    }
  }

  const prose = response.trim();
  if (prose && !prose.includes("{") && !prose.includes('"reply"')) {
    return { kind: "prose", parsed: { reply: prose } };
  }
  console.error("No parseable JSON object found in agent response:", response.slice(0, 200));
  return { kind: "unparseable", parsed: { reply: UNPARSEABLE_RESPONSE_REPLY } };
};

export const parseAgentResponse = (
  response: string
): ParsedAgentResponse => {
  const result = parseAgentResponseDetailed(response);
  return result.kind === "prose" ? { reply: UNPARSEABLE_RESPONSE_REPLY } : result.parsed;
};

// ─────────────────────────────────────────────────────────────────────────────
// Fallback Router (for when LLM is unavailable or fails)
// ─────────────────────────────────────────────────────────────────────────────

export const fallbackRoute = (
  text: string
): { action?: AgentAction; reply?: string } => {
  const lower = text.toLowerCase();

  // Company/contact info
  if (
    lower.includes("company") ||
    lower.includes("contact") ||
    lower.includes("address") ||
    lower.includes("phone") ||
    lower.includes("email")
  ) {
    return {
      reply: buildCompanyChatSummary(),
      action: {
        type: "client",
        name: "show_company_details",
        description: "open the company details page",
        requiresConfirmation: false,
      },
    };
  }

  // Summary/overview. Grounded in companyInfo/companyProfile: the old "across Metro Manila and
  // Bulacan" line was unsourced (Philip Grounded Core Plan, Bench decision 3).
  if (lower.includes("summary") || lower.includes("overview")) {
    return {
      reply:
        "Summary: Philstar Marketing & Development Inc. (PMDI), established in 1986, develops residential, commercial, and industrial real estate. Philview is its customer platform for Malolos Heights Estate, with listings, viewing requests and account balance tracking for customers.",
    };
  }

  // FAQs / system usage help
  if (
    lower.includes("faq") ||
    lower.includes("frequently asked") ||
    lower.includes("how do i use") ||
    lower.includes("how to use this app") ||
    lower.includes("how does this app work")
  ) {
    return {
      action: {
        type: "navigate",
        target: "faqs",
        description: "open Frequently Asked Questions",
        requiresConfirmation: false,
      },
    };
  }

  // Escalation to a human (broker/accountant/marketing) — explicit request only.
  if (
    explicitHumanRequest(text) ||
    containsAny(lower, [
      "talk to a human",
      "speak to a human",
      "talk to someone",
      "speak to someone",
      "real person",
      "human agent",
      "live agent",
      "connect me with",
      "connect me to",
      "speak with a broker",
      "talk to a broker",
      "speak with an accountant",
      "talk to an accountant",
      "speak with marketing",
      "talk to marketing",
      "customer service representative",
      "speak to a representative",
    ])
  ) {
    // The same routing as the model path (department.ts); no topic yet -> ask, never a blind broker hand-off.
    const department = departmentForTopic([text]);
    if (!department) return { reply: ASK_TOPIC };
    const teamLabel = department === "accountant" ? "accounting" : department === "marketing" ? "marketing" : "broker";
    return {
      reply: `I'll connect you with our ${teamLabel} team.`,
      action: {
        type: "client",
        name: "escalate_inquiry",
        payload: { message: text, department },
        description: `send this to our ${teamLabel} team`,
        requiresConfirmation: true,
      },
    };
  }

  // Logout
  if (lower.includes("logout") || lower.includes("sign out")) {
    return {
      action: {
        type: "logout",
        description: "sign you out",
        requiresConfirmation: true,
      },
    };
  }

  // Cancel appointment
  if (cancellationRequested(text)) {
    return {
      action: {
        type: "client",
        name: "cancel_appointment",
        payload: {},
        description: "cancel a pending appointment",
        requiresConfirmation: true,
      },
    };
  }

  if ((lower.includes("remove") || lower.includes("dismiss")) && lower.includes("appointment")) {
    return {
      action: {
        type: "client",
        name: "dismiss_appointment",
        payload: {},
        description: "remove an appointment from the list",
        requiresConfirmation: true,
      },
    };
  }

  if (lower.includes("close") && lower.includes("property")) {
    return {
      action: {
        type: "client",
        name: "close_property",
        description: "close the property details",
        requiresConfirmation: false,
      },
    };
  }

  if (lower.includes("map view")) {
    return {
      action: {
        type: "client",
        name: "set_view_mode",
        payload: { mode: "map" },
        description: "switch to map view",
        requiresConfirmation: false,
      },
    };
  }

  if (lower.includes("grid view")) {
    return {
      action: {
        type: "client",
        name: "set_view_mode",
        payload: { mode: "grid" },
        description: "switch to grid view",
        requiresConfirmation: false,
      },
    };
  }

  if (lower.includes("clear filters") || lower.includes("reset filters")) {
    return {
      action: {
        type: "client",
        name: "clear_property_filters",
        description: "clear property filters",
        requiresConfirmation: false,
      },
    };
  }

  if (lower.includes("submit appointment") || lower.includes("request appointment")) {
    return {
      action: {
        type: "client",
        name: "submit_appointment",
        description: "submit the appointment request",
        requiresConfirmation: false,
      },
    };
  }

  // Reschedule (checked before the generic schedule/book/viewing catch-all below, since
  // "reschedule" contains "schedule" as a substring).
  if (
    lower.includes("reschedule") ||
    (lower.includes("move") && lower.includes("appointment")) ||
    (lower.includes("change") && lower.includes("appointment"))
  ) {
    const payload: Record<string, unknown> = {};
    const dateMatch = text.match(/\b\d{4}-\d{2}-\d{2}\b/);
    if (dateMatch) payload.newDate = dateMatch[0];
    const timeMatch = text.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/i);
    if (timeMatch) payload.newTime = timeMatch[0];
    return {
      reply: "I can move your appointment to the new date/time you'd like.",
      action: {
        type: "client",
        name: "reschedule_appointment",
        payload,
        description: "reschedule your appointment",
        requiresConfirmation: true,
      },
    };
  }

  // Schedule appointment
  if (lower.includes("appointment") || lower.includes("schedule") || /\bbook(?:ing|ings|ed)?\b/.test(lower) || lower.includes("viewing")) {
    const payload: Record<string, unknown> = {};
    if (
      lower.includes("no property") ||
      lower.includes("no specific property") ||
      lower.includes("no property in mind")
    ) {
      payload.noProperty = true;
    }
    const dateMatch = text.match(/\b\d{4}-\d{2}-\d{2}\b/);
    if (dateMatch) {
      payload.date = dateMatch[0];
    } else if (lower.includes("tomorrow")) {
      payload.date = "tomorrow";
    } else if (lower.includes("today")) {
      payload.date = "today";
    }
    const timeMatch = text.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/i);
    if (timeMatch) {
      payload.time = timeMatch[0];
    }
    if (lower.includes("residential")) payload.type = "Residential Consultation";
    if (lower.includes("commercial")) payload.type = "Commercial Consultation";
    if (lower.includes("industrial")) payload.type = "Industrial Consultation";
    if (lower.includes("payment") || lower.includes("balance")) {
      payload.type = "Payment/Balance Consultation";
    }
    if (lower.includes("venue") || lower.includes("event")) {
      payload.type = "Venues & Events Consultation";
    }
    const contactMatch = text.match(/(\+?\d[\d\s-]{6,}\d)/);
    if (contactMatch) {
      payload.contact = contactMatch[1].trim();
    }
    // The fallback router only ever acts on the first matching branch, so a compound
    // request like "show me Villa Hasen and schedule a viewing" silently drops the
    // property-viewing half with no indication anything was ignored (Gap Register Q10).
    // Flag the narrow, unambiguous "show me" case rather than the broader property/browse
    // keywords, which would false-positive on plain "schedule a viewing for a property".
    const alsoWantsPropertyView = lower.includes("show me");
    return {
      reply: alsoWantsPropertyView
        ? "Opening the appointment form. I can only act on one request at a time here — ask me to show that property separately and I'll pull it up."
        : undefined,
      action: {
        type: "client",
        name: "schedule_appointment",
        payload,
        description: "open the appointment request form",
        requiresConfirmation: false,
      },
    };
  }

  // Knowledge base (official FAQ) answers — after the action intents above so
  // forms/buttons win, before the coarse balance/property catch-alls below so
  // policy questions ("payment plans?", "documents to buy a property?") get the
  // grounded answer instead of a mismatched navigation action.
  const faqAnswer = findFaqAnswer(text);
  if (faqAnswer) {
    return { reply: faqAnswer };
  }

  // Balance
  if (lower.includes("balance") || lower.includes("payment") || lower.includes("account")) {
    return {
      action: {
        type: "client",
        name: "show_balance",
        description: "open your balance page",
        requiresConfirmation: false,
      },
    };
  }

  // Responses/updates
  if (lower.includes("response") || lower.includes("update") || lower.includes("notification")) {
    return {
      action: {
        type: "client",
        name: "show_responses",
        description: "open appointment responses and updates",
        requiresConfirmation: false,
      },
    };
  }

  // Property details
  if (
    lower.includes("detail") ||
    lower.includes("show me")
  ) {
    return {
      reply: "I can open the matching property details.",
      action: {
        type: "client",
        name: "show_property",
        payload: { query: text },
        description: "open the matching property details",
        requiresConfirmation: false,
      },
    };
  }

  // Property browsing
  if (lower.includes("property") || lower.includes("properties") || lower.includes("browse") || lower.includes("listing")) {
    return {
      reply: "I can open the properties list.",
      action: {
        type: "client",
        name: "filter_properties",
        payload: {},
        description: "open properties to browse listings",
        requiresConfirmation: false,
      },
    };
  }

  // Navigation targets
  for (const target of NAV_TARGETS) {
    if (lower.includes(target)) {
      return {
        action: {
          type: "navigate",
          target,
          description: `open your ${target}`,
          requiresConfirmation: false,
        },
      };
    }
  }

  // Greetings
  if (/\b(hello|hi|hey|good)\b/.test(lower)) {
    return {
      reply: "Hello! I'm Philip, your Philview assistant. I can help you browse properties, schedule viewings, check your balance, or navigate the app. What would you like to do?",
    };
  }

  // Help
  if (lower.includes("help") || lower.includes("what can you do")) {
    return {
      reply: "I can help you: browse properties, schedule/cancel appointments, check your balance, view company info, or navigate to any page. What would you like to do?",
    };
  }

  return {
    reply:
      "I can help with real estate topics like properties, appointments, balances, or company info. If this is outside those areas, I can connect you with a broker, accountant, or marketing coordinator.",
  };
};

// Resolve the user-facing reply text for a fallback route: prefer the fallback's own
// reply, otherwise derive a short line from its action, otherwise use the supplied default.
const resolveFallbackReply = (
  fallback: { action?: AgentAction; reply?: string },
  emptyDefault: string
): string => {
  if (fallback.reply && fallback.reply.trim().length > 0) return fallback.reply;
  const action = fallback.action;
  if (action?.type === "navigate") return `Navigating to ${action.target}.`;
  if (action?.type === "logout") return "I can sign you out.";
  if (action?.type === "client") return action.description ? `I can ${action.description}.` : "I can help with that.";
  return emptyDefault;
};

/** The degraded answer, in the order `composeDegradedAnswer` documents (the records answer a question before the keyword router acts). */
const degradedResult = async (
  message: string,
  initialCtx: PhilipContext | null,
  emptyDefault: string,
  source: string,
  loadAllAccount: (() => Promise<PhilipContext>) | null,
  history: ChatTurn[] = [],
  now?: Date
): Promise<ChatResult> => {
  let ctx = initialCtx;
  // Basic mode answers "what are my finances like?" from the records (verified customer only), so it
  // reads the sections the keyword check skipped; a failed read keeps the Facts it has.
  if (ctx && loadAllAccount && wantsUnreadRecords(ctx, message)) {
    ctx = await loadAllAccount().catch(() => ctx);
  }
  const fallback = fallbackRoute(message);
  const composed = composeDegradedAnswer<AgentAction>({
    ctx,
    message,
    history,
    now,
    router: {
      reply: resolveFallbackReply(fallback, emptyDefault),
      actions: fallback.action ? [fallback.action] : [],
    },
  });
  const action = composed.actions[0];
  return {
    reply: composed.reply,
    action,
    actions: action ? composed.actions : undefined,
    // QA #19 / B2: the widget tells the customer this is a simpler answer.
    degraded: true,
    meta: evalMeta(ctx, { degradedSource: `${source}:${composed.source}`, modelCalls: 0 }),
  };
};

// ─────────────────────────────────────────────────────────────────────────────
// Main API Handler
// ─────────────────────────────────────────────────────────────────────────────

export async function POST(req: Request) {
  const startedAt = Date.now();
  const deadline = createDeadline(turnDeadlineMs(process.uptime()));
  const now = new Date(startedAt);
  const body = (await req.json()) as ChatRequest;
  const message = clampChatInput(body.message);
  const idToken = typeof body.idToken === "string" ? body.idToken : "";

  if (!message) {
    return NextResponse.json(
      { reply: "Please provide a message." } satisfies ChatResult,
      { status: 400 }
    );
  }

  // No server-side conversation log (Q50, 2026-09-29): the MCP `store_chat_message` log had no
  // reader and no deletion period. The widget keeps its own history (`chatHistory.ts`).
  const respond = async (payload: ChatResult, status = 200, headers?: Record<string, string>) =>
    NextResponse.json(payload, { status, headers });

  let ctx: PhilipContext | null = null;
  let loadAllAccount: (() => Promise<PhilipContext>) | null = null;
  let preparedHistory: ChatTurn[] = [];
  let modelCalls = 0;
  try {
    const prepared = await preparePhilipTurn({
      route: "chat",
      headers: req.headers,
      idToken,
      message,
      rawHistory: body.history,
      appStatePropertyId: typeof body.appState?.propertyId === "string" ? body.appState.propertyId : undefined,
      currentPage: typeof body.appState?.currentPage === "string" ? body.appState.currentPage : undefined,
      photoMatch: body.photoMatch,
      startedAt,
      now,
    });
    if (prepared.kind === "rate-limited") {
      return await respond(
        { reply: usageLimitReply(prepared.scope, prepared.identity.status === "verified") } satisfies ChatResult,
        429,
        { "Retry-After": String(prepared.retryAfterSeconds) }
      );
    }
    ctx = prepared.ctx;
    loadAllAccount = prepared.rebuildWithAccount;
    preparedHistory = prepared.history;

    const instant = await answerInstantly(
      { ctx, message, platform: "web", navTargets: INSTANT_NAV_TARGETS, actions: CLIENT_ACTION_NAMES, instantActions: INSTANT_ACTION_NAMES,
        currentPage: typeof body.appState?.currentPage === "string" ? body.appState.currentPage : undefined,
        currentPropertyId: typeof body.appState?.propertyId === "string" ? body.appState.propertyId : undefined,
        history: prepared.history },
      prepared.rebuildWithAccount
    );
    if (instant) {
      const actions = instant.actions as AgentAction[];
      return await respond({
        reply: instant.reply,
        action: actions[0],
        actions: actions.length ? actions : undefined,
        meta: evalMeta(ctx, { instant: instant.source, modelCalls: 0 }),
      } satisfies ChatResult);
    }

    // The verified profile names the customer in the prompt; body.user only when there is none
    // (pinned). body.user never selects data: every account read used the verified uid.
    const effectiveUser = prepared.identity.status === "verified" ? prepared.identity.user : body.user ?? null;

    // Only a turn headed for the model counts against today's site-wide ceiling; past it the turn is
    // answered exactly like the no-key path.
    const modelBudgetSpent = await prepared.spendModelTurn();
    const hf = modelBudgetSpent ? null : philipChatModel();

    // If no API key, answer without the model (QA #19: marked degraded like the failure path below).
    if (!hf) {
      console.log("No model for this turn (no HF_ZEROGPU_TOKEN or HUGGINGFACE_API_KEY, or today's site-wide ceiling), answering from the keyword router and the Facts");
      return await respond(await degradedResult(
        message,
        ctx,
        "I can help with properties, appointments, balances, or connect you with our team. What would you like to do?",
        modelBudgetSpent ? "site-budget" : "no-key",
        loadAllAccount, preparedHistory, now
      ));
    }

    const askModel = async (facts: string) => {
      modelCalls += 1;
      const response = await callChatModel(
        hf,
        {
          model: MODEL_ID,
          messages: [
            { role: "system", content: buildPrompt(effectiveUser, facts, now) },
            ...prepared.history,
            { role: "user", content: message },
          ],
          max_tokens: MAX_TOKENS,
          temperature: TEMPERATURE,
          top_p: TOP_P,
          response_format: { type: "json_object" },
        },
        // Each call gets the whole remaining budget (red team); a second one runs only on needAccount.
        { deadline }
      );
      return response.choices?.[0]?.message?.content;
    };

    let responseText = await askModel(ctx.text);
    // Records on demand (Bench, 2026-10-04): the model asked for the customer's own records.
    if (asksForAccount(responseText) && canRequestAccount(ctx)) {
      ctx = await prepared.rebuildWithAccount();
      responseText = await askModel(ctx.text);
    }
    if (asksForAccount(responseText)) throw new Error("needAccount with nothing more to load");
    if (!responseText || typeof responseText !== "string") {
      throw new Error("No response content from Hugging Face");
    }

    const parsed = parseAgentResponseDetailed(responseText);
    if (parsed.kind === "unparseable") {
      throw new Error("Unparseable model output");
    }
    const guarded = applyPhilipGuards<AgentAction>({
      reply: parsed.parsed.reply.trim(),
      actions: parsed.parsed.actions ?? [],
      message,
      history: prepared.history,
      ctx,
    });
    // Q12 symptom (1) safety net: neutralize any completed-past-tense claim about a still-
    // pending, confirmation-gated action that slipped past the prompt rule (see Gap Register).
    const reply = guardPrematureCompletionClaims(guarded.reply, guarded.actions);
    // The keyword router's actions are NEVER grafted onto a model answer (Bench decision 1).
    const actions = guarded.actions.length ? guarded.actions : undefined;
    if (guarded.hits.length) console.info(`[PHILIP_GUARD] chat: ${guarded.hits.join(",")}`);

    return await respond({
      reply,
      action: actions?.[0],
      actions,
      meta: evalMeta(ctx, { modelCalls, guardHits: guarded.hits, parse: parsed.kind }),
    } satisfies ChatResult);
  } catch (error) {
    // Distinguishable tag so this is greppable in Cloud Run logs / apphosting_fetch_logs,
    // since this path returns HTTP 200 and is otherwise invisible to monitoring (Gap Register B2).
    console.error("[PHILIP_DEGRADED_MODE] chat/route.ts: LLM/provider call failed, answering from the Facts and the keyword router:", error);
    return await respond(
      await degradedResult(
        message,
        ctx,
        "I'm having trouble connecting right now, but I can still help with properties and appointments. How can I help?",
        "error",
        loadAllAccount, preparedHistory, now
      ),
      200
    );
  }
}
