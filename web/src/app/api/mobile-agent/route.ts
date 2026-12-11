import { NextResponse } from "next/server";
import { z } from "zod";
import { StructuredOutputParser } from "@langchain/core/output_parsers";
import { requiresAutoSubmitConfirmation, requiresEscalationConfirmation, requiresRescheduleConfirmation, guardPrematureCompletionClaims } from "@/types/actions";
import { buildCompanyChatOneLiner } from "@/lib/companyInfo";
import { findFaqAnswer } from "@/lib/knowledgeBase";
import { extractJsonObjects } from "@/lib/agentJson";
import { MAX_TOKENS, MIN_MS_TO_START_CALL, TEMPERATURE, TOP_P } from "@/lib/philip/config";
import { asksForAccount, canRequestAccount, type PhilipContext } from "@/lib/philip/context";
import { composeDegradedAnswer } from "@/lib/philip/degraded";
import { wantsUnreadRecords } from "@/lib/philip/degradedFacts";
import { departmentForTopic } from "@/lib/philip/department";
import { ASK_TOPIC, applyPhilipGuards } from "@/lib/philip/guards";
import { clampChatInput, type ChatTurn } from "@/lib/philip/history";
import { answerInstantly } from "@/lib/philip/instant";
import { callChatModel, philipChatModel, type ChatModel } from "@/lib/philip/model";
import { explicitHumanRequest, cancellationRequested } from "@/lib/philip/intents";
import { evalMeta, preparePhilipTurn } from "@/lib/philip/prepare";
import { usageLimitReply } from "@/lib/philip/usageLimit";
import { PHILIP_IDENTITY, buildGroundedExamples, buildSharedRules } from "@/lib/philip/rules";
import { createDeadline, manilaDateIso, manilaDateIsoPlusDays, turnDeadlineMs, type Deadline } from "@/lib/philip/time";

// ─────────────────────────────────────────────────────────────────────────────
// Philip, Android route (Philip Grounded Core Plan, Phase 1).
//
// Same Facts, rules and guards as /api/chat (src/lib/philip). The MCP server is no longer on this
// path; Facts are read in-process with firebase-admin. At most three model calls, all under one turn
// deadline (TURN_DEADLINE_MS): the JSON-mode primary call, a prose "lite" retry that now CARRIES the Facts, and a JSON
// repair. The keyword router answers only when every call failed; its actions are never attached to
// a model answer (Bench decision 1), so a good answer no longer auto-opens a screen and closes the chat.
// ─────────────────────────────────────────────────────────────────────────────

type ChatHistoryMessage = {
  role: "user" | "assistant";
  content: string;
};

type MobileChatRequest = {
  message?: string;
  user?: { role?: string; name?: string; email?: string } | null;
  history?: ChatHistoryMessage[];
  idToken?: string;
  sessionId?: string;
  appState?: Record<string, unknown>;
  capabilities?: {
    actions?: string[];
    navTargets?: string[];
    /** Actions Philip's code may send (src/lib/philip/instant.ts); never shown to the model. */
    instantActions?: string[];
    instantNavTargets?: string[];
    propertyFilters?: boolean;
    /** The app sends `photoMatch` (photo search v2). Without it the field is ignored, so older APKs are unaffected. */
    photoMatch?: boolean;
  };
  photoMatch?: unknown;
};

type MobileChatResult = {
  reply: string;
  actions?: AgentAction[];
  degraded?: boolean;
  /** Only when PHILIP_EVAL_META=1 (the evaluation harness); never set in production. */
  meta?: Record<string, unknown>;
};

type ChatCompletionMessage = {
  role: "system" | "user" | "assistant";
  content: string;
};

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

const DEFAULT_HF_CHAT_MODEL = "openai/gpt-oss-120b";
const MODEL_ID = process.env.HF_CHAT_MODEL ?? DEFAULT_HF_CHAT_MODEL;

// Includes the customer's own screens (inquiries ... wishlist, Q84, 2026-10-05). An app that does not
// declare them sends its own capabilities, which override this list, and gets APP_SCREEN_WHERE instead.
const NAV_TARGETS = [
  "dashboard",
  "properties",
  "appointments",
  "balance",
  "company",
  "menu",
  "notifications",
  "image_search",
  "ar_viewer",
  "inquiries",
  "documents",
  "interiors",
  "myProperties",
  "wishlist",
  "faqs",
] as const;

/**
 * Where a customer screen lives in the Android app, for the ones the app's chat cannot open (its
 * ChatContract.kt declares the targets). Keyed by the target id an app would declare to open it, so a
 * newer APK that adds the target stops getting the hint (PhilviewApp.kt, 2026-10-04).
 */
const APP_SCREEN_WHERE: Record<string, string> = {
  inquiries: "My Inquiries is under the Activity tab",
  documents: "My Documents is under the Activity tab",
  interiors: "My Interior Requests is under the Activity tab",
  myProperties: "My Properties opens from the Balance screen",
  wishlist: "Saved Properties opens from Browse Properties",
};

const CLIENT_ACTIONS = [
  "filter_properties",
  "clear_property_filters",
  "set_view_mode",
  "show_property",
  "close_property",
  "schedule_appointment",
  "submit_appointment",
  "reset_appointment_form",
  "toggle_appointment_form",
  "cancel_appointment",
  "dismiss_appointment",
  "view_confirmed_property",
  "open_ar_view",
  "show_balance",
  "show_responses",
  "show_company_details",
  "escalate_inquiry",
  "reschedule_appointment",
] as const;

const CONFIRMATION_CLIENT_ACTIONS = new Set(["cancel_appointment", "dismiss_appointment", "escalate_inquiry", "reschedule_appointment"]);

/**
 * {"type":"client","name":"navigate","target":X} is the model's common way of writing a navigation
 * (live 2026-10-04: "Take me to my documents" was dropped, and its "opening..." sentence with it). It is
 * read as a navigate before validation, so the target is still checked against the declared list.
 */
const looseNavigate = (value: unknown) => {
  const v = value as { type?: unknown; name?: unknown; target?: unknown; payload?: { target?: unknown } } | null;
  if (!v) return value;
  // It also puts the target in the payload ({"payload":{"target":"balance"}}).
  const target = typeof v.target === "string" ? v.target : typeof v.payload?.target === "string" ? v.payload.target : undefined;
  const isNavigate = v.type === "navigate" || (v.type === "client" && typeof v.name === "string" && v.name.toLowerCase() === "navigate");
  return isNavigate && target ? { ...v, type: "navigate", name: undefined, target } : value;
};

const actionSchema = z.preprocess(looseNavigate, z.discriminatedUnion("type", [
  z.object({
    type: z.literal("navigate"),
    target: z.enum(NAV_TARGETS),
    payload: z.record(z.any()).optional(),
    description: z.string().optional(),
    requiresConfirmation: z.boolean().optional(),
  }),
  z.object({
    type: z.literal("logout"),
    description: z.string().optional(),
    requiresConfirmation: z.boolean().optional(),
  }),
  z.object({
    type: z.literal("client"),
    name: z.enum(CLIENT_ACTIONS),
    payload: z.record(z.any()).optional(),
    description: z.string().optional(),
    requiresConfirmation: z.boolean().optional(),
  }),
]));

const responseSchema = z.object({
  reply: z.string(),
  actions: z.array(actionSchema).default([]),
});

/** What the parsers hand on: a reply and the actions that passed the schema. */
type ParsedResponse = { reply: string; actions: AgentAction[] };

/** "Today" in Philippine time (UTC+8), not UTC: before 08:00 PHT the UTC date is still yesterday. */
const toIsoDate = (value: Date) => manilaDateIso(value);

const containsAny = (value: string, terms: string[]) =>
  terms.some((term) => value.includes(term));

const THINK_BLOCK_RE = /<think>[\s\S]*?<\/think>/gi;
// Match <think>, </think>, and variants with attributes/whitespace.
const THINK_TAG_RE = /<\/?think[^>]*>/gi;

const stripThink = (text: string): string => {
  if (!text) return "";

  // Drop complete <think> blocks first.
  let cleaned = text.replace(THINK_BLOCK_RE, "");

  // If a model outputs an unterminated <think>, drop it and everything after it.
  const openIndex = cleaned.toLowerCase().indexOf("<think");
  if (openIndex >= 0) {
    cleaned = cleaned.slice(0, openIndex);
  }

  // Remove any stray tags.
  cleaned = cleaned.replace(THINK_TAG_RE, "");
  return cleaned;
};

const stripThinkTagsOnly = (text: string): string => {
  if (!text) return "";
  return text.replace(THINK_TAG_RE, "");
};

const stripCodeFences = (text: string): string => {
  // Keep content, remove only fence markers.
  return text.replace(/```(?:json)?/gi, "").replace(/```/g, "");
};

const collapseWhitespace = (text: string): string => {
  return text.replace(/\r\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
};

const sanitizeAssistantReply = (text: string): string => {
  if (!text) return "";

  let cleaned = stripCodeFences(stripThink(text));
  cleaned = cleaned.replace(/^\s*(assistant|user)\s*[:\n]+\s*/i, "");

  // Avoid leaking planner/agent headings.
  cleaned = cleaned.replace(
    /^\s*(thoughts?|analysis|reasoning|plan|action|observation)\s*:\s*.*$/gim,
    ""
  );

  cleaned = collapseWhitespace(cleaned);

  if (
    cleaned.startsWith("{") ||
    cleaned.includes(`"reply":`) ||
    cleaned.includes(`"actions":`) ||
    cleaned.toLowerCase().includes("format instructions")
  ) {
    // If the model dumped (partial) JSON or formatting guidance, don't surface it.
    return "";
  }

  return cleaned;
};

// jsonMode must only be passed for prompts that actually ask the model for a JSON
// object (the primary structured attempt, and the JSON-repair prompt). buildLiteSystemPrompt's
// prose-only fallback path deliberately asks for a short plain-text answer instead — forcing
// JSON mode there would fight that prompt's own instructions rather than help it (C15).
const runHfChat = async (
  hf: ChatModel,
  messages: ChatCompletionMessage[],
  jsonMode: boolean,
  failureLabel: string,
  timing: { deadline: Deadline; capMs?: number }
) => {
  try {
    const response = await callChatModel(
      hf,
      {
        model: MODEL_ID,
        messages,
        // Favor deterministic, schema-following output over creativity.
        //
        // Q52: max_tokens is 900 on both routes (src/lib/philip/config.ts MAX_TOKENS). The symptom of
        // running out is NOT a cut-off sentence: `extractJsonObjects()` yields no candidate for an
        // unclosed object, so a truncated response used to read as Philip queuing no action at all.
        max_tokens: MAX_TOKENS,
        temperature: TEMPERATURE,
        top_p: TOP_P,
        ...(jsonMode ? { response_format: { type: "json_object" } as const } : {}),
      },
      timing
    );
    return response.choices?.[0]?.message?.content?.trim() ?? "";
  } catch (error) {
    console.error(`[PHILIP_DEGRADED_MODE] mobile-agent/route.ts: ${failureLabel}:`, error);
    return "";
  }
};

/**
 * The system prompt. `contextBlock` is the Facts from src/lib/philip/context.ts; the shared rules are
 * identical on both routes. The client's declared `capabilities` override the route's own lists, so
 * Android's ChatContract.kt is the real action contract here.
 */
export const buildSystemPrompt = (
  user?: { role?: string; name?: string; email?: string } | null,
  contextBlock?: string,
  appState?: Record<string, unknown>,
  capabilities?: { actions?: string[]; navTargets?: string[] },
  now: Date = new Date()
): string => {
  const role = user?.role ?? "client";
  const name = user?.name ?? "Customer";
  const email = user?.email ?? "not provided";
  const tomorrowIso = manilaDateIsoPlusDays(now, 1);
  const navTargets = capabilities?.navTargets ?? [...NAV_TARGETS];
  // Android does not declare faqs, so on Android how-to questions are answered from the knowledge base
  // instead of promising a screen that never opens.
  const faqLine = navTargets.includes("faqs")
    ? ' For "how do I use this app" questions, navigate to faqs.'
    : " Answer how-to questions from the knowledge base in the FACTS.";
  // Only for screens the installed app cannot open from chat (Android's own AppRoutes.kt holds them all).
  const unreachable = Object.entries(APP_SCREEN_WHERE).filter(([target]) => !navTargets.includes(target)).map(([, where]) => where);
  const screensLine = unreachable.length
    ? `\n- Pages you cannot open in the app: ${unreachable.join("; ")}. Say where they are, with "actions": [].`
    : "";

  return `${PHILIP_IDENTITY} You are answering in the Philview Android app.
Never output <think> tags or internal reasoning.

${buildSharedRules(now)}

In the app:
- You can also help the user navigate the Philview app (${navTargets.join(", ")}).${faqLine}
- An action that does not need confirmation runs THE MOMENT you include it, and the app moves the customer to another screen. So never ask "Shall I open…?" / "Would you like me to show…?" about an action you are including — say plainly what you are opening ("Opening Villa Hasen's details."). If you only want to offer it, ask and include NO action.
- When one reply covers multiple actions, phrase each part according to that specific action's own status — do not let a completed-sounding phrase for one action bleed into another that still needs confirmation (see the show_property + schedule_appointment example below).

${contextBlock ?? ""}

App state (from the mobile app):
${JSON.stringify(appState ?? {}, null, 2)}

Capabilities:
- Allowed client actions: ${(capabilities?.actions ?? CLIENT_ACTIONS).join(", ")}
- Allowed navigation targets: ${navTargets.join(", ")}

Action guidelines:
- Always respond with a SINGLE JSON object: {"reply": string, "actions": [action, ...]}, where an action is {"type":"navigate","target":TARGET} or {"type":"logout"} or {"type":"client","name":ACTION,"payload":{...},"requiresConfirmation":true|false}.
- Do not wrap JSON in Markdown code fences.
- Always include "reply". When no actions are needed — including every question you can answer from the FACTS — return "actions": [].
- Use "actions" only when the customer asks you to open, show, book, cancel, change or send something, or asks for a person — never attach bonus actions to a purely informational answer. Use multiple actions only when one request genuinely needs sequential steps.
- For app navigation (menu, notifications, image search), use a "navigate" action with the target screen.
- Open ONLY a page in the allowed navigation targets, and never a different page in place of the one asked for (QA 2026-10-04: "Open my documents" opened Company).${screensLine}
- For scheduling requests: ALWAYS return schedule_appointment and include any extracted fields (date, time, type, notes, contact, propertyId or propertyName).
- If user says no property, set "noProperty": true in payload.
- Use open_ar_view with propertyId if AR requested; use propertyName/query if ID is unknown.
- If you need multiple steps, return multiple actions in order.

Examples:
User: show balance
Assistant: {"reply":"Opening your balance now.","actions":[{"type":"client","name":"show_balance"}]}
User: open image search
Assistant: {"reply":"Opening image search now.","actions":[{"type":"navigate","target":"image_search"}]}
User: schedule an appointment tomorrow at 2pm, no property, contact 0917 123 4567
Assistant: {"reply":"Got it. Opening the appointment form.","actions":[{"type":"client","name":"schedule_appointment","payload":{"date":"${tomorrowIso}","time":"14:00","type":"Residential Consultation","contact":"0917 123 4567","noProperty":true}}]}
${buildGroundedExamples("actions")}
User: can you connect me with an accountant about my balance
Assistant: {"reply":"I can send your balance question to our accounting team. Shall I send it?","actions":[{"type":"client","name":"escalate_inquiry","payload":{"message":"Customer wants to speak with an accountant about their balance.","department":"accountant"},"requiresConfirmation":true}]}
User: I want to talk to someone
Assistant: {"reply":"I'm happy to help. What is your question about: a property, your payments or quotation, or a venue or event?","actions":[]}
User: I need to dispute a charge on my account, this doesn't look right
Assistant: {"reply":"I'm sorry about that. How long has the charge been showing, and how much is it?","actions":[]}
User: since last week, it's a charge I don't recognize
Assistant: {"reply":"Thank you. I can send this to our accounting team so they can look into it for you.","actions":[{"type":"client","name":"escalate_inquiry","payload":{"message":"Customer disputes a charge on their account (showing since last week) and wants it reviewed.","department":"accountant"},"requiresConfirmation":true}]}
User: I want to talk to a broker
Assistant: {"reply":"What would you like to ask our broker team about?","actions":[]}
User: can you move my appointment to July 20 at 3pm
Assistant: {"reply":"I can move your appointment to July 20 at 3:00 PM.","actions":[{"type":"client","name":"reschedule_appointment","payload":{"newDate":"2026-07-20","newTime":"15:00"},"requiresConfirmation":true}]}
User: show me Villa Hasen and schedule a viewing for it on August 15 at 3pm
Assistant: {"reply":"Here are Villa Hasen's details. Shall I book a viewing for August 15 at 3:00 PM?","actions":[{"type":"client","name":"show_property","payload":{"query":"Villa Hasen"}},{"type":"client","name":"schedule_appointment","payload":{"date":"2026-08-15","time":"15:00","propertyName":"Villa Hasen"},"requiresConfirmation":true}]}
User: browse properties in Quezon City and cancel my upcoming appointment
Assistant: {"reply":"Here are properties in Quezon City. Shall I cancel your upcoming appointment?","actions":[{"type":"client","name":"filter_properties","payload":{"location":"Quezon City"}},{"type":"client","name":"cancel_appointment","requiresConfirmation":true}]}

User profile:
- Name: ${name}
- Role: ${role}
- Email: ${email}
`;
};

/**
 * The recovery prompt for the second call. Prose, no JSON mode (C15). `extraContext` is now the
 * Facts, so a recovered answer is as grounded as a primary one (it used to carry no listings at all).
 */
export const buildLiteSystemPrompt = (
  user?: { role?: string; name?: string; email?: string } | null,
  capabilities?: { actions?: string[]; navTargets?: string[] },
  extraContext?: string
) => {
  const role = user?.role ?? "client";
  const name = user?.name ?? "Customer";
  const navTargets = (capabilities?.navTargets ?? NAV_TARGETS).join(", ");
  return `You are Philip, the customer assistant on Philview, the app of Philstar Marketing & Development Inc. (PMDI, also called Philstar).
Answer in 1-3 sentences, in English, from the FACTS below when they are provided. Be warm, professional, and concise. Plain text; for three or more items, a lead-in sentence then one "- " line per item. No other Markdown.
Stay within PMDI's listings and estate, appointments, balances, quotations, and company info. If outside scope, politely redirect.
Do not fabricate prices, availability, or policies. Every peso amount you state must appear in the FACTS. All monetary amounts are Philippine Pesos — always format as "PHP" or "₱" (e.g. "PHP 1,234,567"), never "$" or "USD". Requirement/policy questions: answer only from the "Company knowledge base" section below when provided; otherwise say you do not have that information and offer to pass the question to the team — never list requirements from memory. Documents: photocopies only.
Never claim an action is already done — actions run only after your reply, and confirmation-gated ones only after the user agrees. Use reschedule_appointment (always confirmation-gated) to change an appointment's date/time — never say "rescheduled" before it runs.
Supported app features (do not tell the user any of these are unavailable): ${navTargets}.
${extraContext ? `${extraContext}\n` : ""}User: ${name} (${role}).`;
};

export const fallbackRoute = (text: string): MobileChatResult => {
  const lower = text.toLowerCase();

  if (lower.includes("logout") || lower.includes("sign out")) {
    return {
      reply: "I can sign you out.",
      actions: [{ type: "logout", description: "sign you out", requiresConfirmation: true }],
    };
  }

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
    if (!department) return { reply: ASK_TOPIC, actions: [] };
    const teamLabel = department === "accountant" ? "accounting" : department === "marketing" ? "marketing" : "broker";
    return {
      reply: `I'll connect you with our ${teamLabel} team.`,
      actions: [
        {
          type: "client",
          name: "escalate_inquiry",
          payload: { message: text, department },
          description: `send this to our ${teamLabel} team`,
          requiresConfirmation: true,
        },
      ],
    };
  }

  if (containsAny(lower, ["notification", "notifications"])) {
    return {
      reply: "Opening your notifications now.",
      actions: [{ type: "navigate", target: "notifications" }],
    };
  }

  if (
    containsAny(lower, [
      "image search",
      "image-search",
      "photo search",
      "search by image",
      "upload a photo",
      "uploading a photo",
      "upload an image",
      "uploading an image",
      "search using a photo",
      "photo to search",
      "camera",
      "scan",
    ])
  ) {
    return {
      reply: "Opening image search now.",
      actions: [{ type: "navigate", target: "image_search" }],
    };
  }

  if (containsAny(lower, ["dashboard", "home"])) {
    return {
      reply: "Opening the dashboard.",
      actions: [{ type: "navigate", target: "dashboard" }],
    };
  }

  if (lower.includes("menu")) {
    return {
      reply: "Opening the menu.",
      actions: [{ type: "navigate", target: "menu" }],
    };
  }

  if (
    lower.includes("faq") ||
    lower.includes("frequently asked") ||
    lower.includes("how do i use") ||
    lower.includes("how to use this app") ||
    lower.includes("how does this app work")
  ) {
    return {
      reply: "Opening Frequently Asked Questions.",
      actions: [{ type: "navigate", target: "faqs" }],
    };
  }

  if (cancellationRequested(text)) {
    return {
      reply: "I can cancel a pending appointment.",
      actions: [
        {
          type: "client",
          name: "cancel_appointment",
          description: "cancel a pending appointment",
          requiresConfirmation: true,
        },
      ],
    };
  }

  // Reschedule (checked before the generic scheduling branch below, since "reschedule"
  // contains "schedule" as a substring).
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
      actions: [
        {
          type: "client",
          name: "reschedule_appointment",
          description: "reschedule your appointment",
          payload: Object.keys(payload).length ? payload : undefined,
          requiresConfirmation: true,
        },
      ],
    };
  }

  if (lower.includes("appointment") || lower.includes("schedule") || /\bbook(?:ing|ings|ed)?\b/.test(lower)) {
    const now = new Date();
    const todayIso = toIsoDate(now);
    const tomorrow = new Date(now);
    tomorrow.setDate(tomorrow.getDate() + 1);
    const tomorrowIso = toIsoDate(tomorrow);

    const pad2 = (value: number) => String(value).padStart(2, "0");
    const payload: Record<string, unknown> = {};

    if (lower.includes("tomorrow")) {
      payload.date = tomorrowIso;
    } else if (lower.includes("today")) {
      payload.date = todayIso;
    } else {
      const dateMatch = text.match(/\b(\d{4}-\d{2}-\d{2})\b/);
      if (dateMatch) payload.date = dateMatch[1];
    }

    const timeMatch = text.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/i);
    const time24Match = text.match(/\b([01]?\d|2[0-3]):([0-5]\d)\b/);
    if (timeMatch) {
      const hourRaw = Number(timeMatch[1]);
      const minuteRaw = timeMatch[2] ? Number(timeMatch[2]) : 0;
      const meridiem = (timeMatch[3] ?? "").toLowerCase();
      if (!Number.isNaN(hourRaw) && !Number.isNaN(minuteRaw)) {
        let hour = hourRaw % 12;
        if (meridiem === "pm") hour += 12;
        payload.time = `${pad2(hour)}:${pad2(minuteRaw)}`;
      }
    } else if (time24Match) {
      payload.time = `${pad2(Number(time24Match[1]))}:${pad2(Number(time24Match[2]))}`;
    }

    const phoneMatch = text.match(/(\+?\d[\d\s-]{7,}\d)/);
    if (phoneMatch) {
      payload.contact = phoneMatch[1].trim();
    }

    if (
      lower.includes("no property") ||
      lower.includes("without property") ||
      lower.includes("no specific property")
    ) {
      payload.noProperty = true;
    }

    // Only the first matching branch ever runs here, so a compound request like "show me
    // Villa Hasen and schedule a viewing" silently drops the property half (Gap Register
    // Q10). Flag the narrow "show me" case only, to avoid false-positiving on plain
    // "schedule a viewing for a property" requests.
    const alsoWantsPropertyView = lower.includes("show me");
    return {
      reply: alsoWantsPropertyView
        ? "Opening the appointment form now. I can only act on one request at a time here — ask me to show that property separately and I'll pull it up."
        : "Opening the appointment form now.",
      actions: [
        {
          type: "client",
          name: "schedule_appointment",
          description: "open the appointment form",
          payload: Object.keys(payload).length ? payload : undefined,
        },
      ],
    };
  }

  const isArRequest =
    /\bar\b/.test(lower) ||
    containsAny(lower, ["augmented", "3d", "viewer", "customize", "furniture", "interior"]);
  if (isArRequest) {
    const payload: Record<string, unknown> = {};
    const propertyIdMatch =
      text.match(/\bproperty\s*(?:id|#)\s*[:#]?\s*([a-z0-9_-]{3,})\b/i) ??
      text.match(/\bpropertyId\s*[:#]?\s*([a-z0-9_-]{3,})\b/i);
    if (propertyIdMatch) payload.propertyId = propertyIdMatch[1];
    const query = text
      .replace(/\b(open|show|view|launch)\b/gi, "")
      .replace(/\b(ar|augmented|reality|viewer|customize)\b/gi, "")
      .replace(/\bfor\b/gi, "")
      .replace(/\bproperty\b/gi, "")
      .trim();
    if (query) payload.query = query;
    return {
      reply: "Opening the AR viewer.",
      actions: [
        {
          type: "client",
          name: "open_ar_view",
          description: "open the AR viewer",
          payload: Object.keys(payload).length ? payload : undefined,
        },
      ],
    };
  }

  // Knowledge base (official FAQ) answers — after the action intents above so
  // forms/screens win, before the coarse balance/property catch-alls below so
  // policy questions ("payment plans?", "documents to buy a property?") get the
  // grounded answer instead of a mismatched navigation action.
  const faqAnswer = findFaqAnswer(text);
  if (faqAnswer) {
    return { reply: faqAnswer };
  }

  if (lower.includes("balance") || lower.includes("payment") || lower.includes("account")) {
    return {
      reply: "Opening your balance now.",
      actions: [{ type: "client", name: "show_balance" }],
    };
  }

  if (lower.includes("response") || lower.includes("update")) {
    return {
      reply: "Opening your responses and updates.",
      actions: [{ type: "client", name: "show_responses" }],
    };
  }

  if (containsAny(lower, ["property", "properties", "browse", "listing", "listings"])) {
    return {
      reply: "Opening the properties list.",
      actions: [{ type: "client", name: "filter_properties" }],
    };
  }

  const hasPhoneNumber = /(\+?\d[\d\s-]{7,}\d)/.test(text);
  const isSchedulingRequest = containsAny(lower, ["appointment", "schedule", "book", "viewing", "visit"]);
  if (
    lower.includes("company") ||
    lower.includes("philview") ||
    lower.includes("philstar") ||
    lower.includes("address") ||
    lower.includes("email") ||
    lower.includes("phone") ||
    (lower.includes("contact") && !isSchedulingRequest && !hasPhoneNumber)
  ) {
    return {
      reply: buildCompanyChatOneLiner(),
      actions: [
        {
          type: "client",
          name: "show_company_details",
          description: "open the company details page",
          requiresConfirmation: false,
        },
      ],
    };
  }

  if (lower.includes("what is this") || lower === "what is philview") {
    return {
      reply:
        "Philview is a customer platform for Philstar Marketing & Development that helps you explore properties, schedule viewings, and track your account balance. Would you like help with properties, appointments, or your balance?",
    };
  }

  return {
    reply:
      "I can help with properties, appointments, balances, or company details. If this is outside real estate, I can connect you with our team.",
  };
};

export const normalizeActions = (
  actions: AgentAction[] | undefined,
  capabilities?: { actions?: string[]; navTargets?: string[] }
): AgentAction[] | undefined => {
  if (!actions?.length) return undefined;
  const allowedActions = new Set(capabilities?.actions ?? CLIENT_ACTIONS);
  const allowedTargets = new Set(capabilities?.navTargets ?? NAV_TARGETS);
  const normalized = actions
    .map((action): AgentAction | null => {
      if (action.type === "navigate") {
        if (!allowedTargets.has(action.target)) return null;
        return { ...action, requiresConfirmation: false };
      }
      if (action.type === "logout") {
        return { ...action, requiresConfirmation: true };
      }
      if (action.type === "client") {
        if (!allowedActions.has(action.name)) return null;
        const payload = (action.payload ?? {}) as Record<string, unknown>;
        const requiresConfirmation = (requiresAutoSubmitConfirmation({
          type: "client",
          name: action.name,
          payload,
        }) || requiresEscalationConfirmation({ type: "client", name: action.name })
          || requiresRescheduleConfirmation({ type: "client", name: action.name }))
          ? true
          : typeof action.requiresConfirmation === "boolean"
            ? action.requiresConfirmation
            : CONFIRMATION_CLIENT_ACTIONS.has(action.name);
        return { ...action, requiresConfirmation };
      }
      return null;
    })
    .filter((action) => action !== null) as AgentAction[];
  return normalized.length ? normalized : undefined;
};

/**
 * StructuredOutputParser first (the manuscript's LangChain parser), then each JSON candidate against
 * the strict schema, then a LENIENT per-action salvage: a reply with one malformed action keeps the
 * reply and the valid actions instead of being thrown away whole.
 */
const parser = StructuredOutputParser.fromZodSchema(responseSchema);

const parseResponse = async (output: string): Promise<ParsedResponse | null> => {
  const cleaned = collapseWhitespace(stripCodeFences(stripThink(output)));
  const fenceStripped = collapseWhitespace(stripCodeFences(output));

  try {
    return await parser.parse(cleaned);
  } catch {
    // Fall through to candidate extraction.
  }

  // The model may return extra text; try extracting JSON objects and validating them.
  // Important: extract from multiple variants so an unterminated <think> doesn't destroy the JSON.
  const sources = [cleaned, fenceStripped, collapseWhitespace(stripThinkTagsOnly(fenceStripped))];
  const candidates = sources.flatMap((source) => extractJsonObjects(source));

  for (const candidate of candidates) {
    try {
      const result = responseSchema.safeParse(JSON.parse(candidate));
      if (result.success) return result.data;
    } catch {
      // Try the next candidate.
    }
  }

  for (const candidate of candidates) {
    try {
      const raw = JSON.parse(candidate) as { reply?: unknown; actions?: unknown };
      if (typeof raw.reply !== "string") continue;
      const actions = (Array.isArray(raw.actions) ? raw.actions : [])
        .map((action) => actionSchema.safeParse(action))
        .filter((result) => result.success)
        .map((result) => result.data as AgentAction);
      return { reply: raw.reply, actions };
    } catch {
      // Try the next candidate.
    }
  }

  return null;
};

export async function POST(req: Request) {
  const startedAt = Date.now();
  const deadline = createDeadline(turnDeadlineMs(process.uptime()));
  const now = new Date(startedAt);
  const body = (await req.json()) as MobileChatRequest;
  const message = clampChatInput(body.message);
  const idToken = typeof body.idToken === "string" ? body.idToken : "";

  if (!message) {
    return NextResponse.json(
      { reply: "Please provide a message." } satisfies MobileChatResult,
      { status: 400 }
    );
  }

  // No server-side conversation log (Q50, 2026-09-29): the MCP `store_chat_message` log had no
  // reader and no deletion period.
  const respond = async (payload: MobileChatResult, status = 200, headers?: Record<string, string>) =>
    NextResponse.json(payload, { status, headers });

  let ctx: PhilipContext | null = null;
  let loadAllAccount: (() => Promise<PhilipContext>) | null = null;
  let preparedHistory: ChatTurn[] = [];
  let modelCalls = 0;

  /** Every call failed: the order `composeDegradedAnswer` documents (the records answer a question before the keyword router acts). */
  const degraded = async (source: string): Promise<MobileChatResult> => {
    // Basic mode answers "what are my finances like?" from the records (verified customer only), so
    // it reads the sections the keyword check skipped; a failed read keeps the Facts it has.
    if (ctx && loadAllAccount && wantsUnreadRecords(ctx, message)) {
      const partial = ctx;
      ctx = await loadAllAccount().catch(() => partial);
    }
    const fallback = fallbackRoute(message);
    const composed = composeDegradedAnswer<AgentAction>({
      ctx,
      message,
      history: preparedHistory,
      now,
      router: { reply: fallback.reply, actions: normalizeActions(fallback.actions, body.capabilities) ?? [] },
    });
    return {
      reply: composed.reply,
      actions: composed.actions.length ? composed.actions : undefined,
      // QA #19 / B2: the app says this is a simpler answer.
      degraded: true,
      meta: evalMeta(ctx, { degradedSource: `${source}:${composed.source}`, modelCalls }),
    };
  };

  try {
    const appStatePropertyId = typeof body.appState?.propertyId === "string" ? body.appState.propertyId : undefined;
    const prepared = await preparePhilipTurn({
      route: "mobile-agent",
      headers: req.headers,
      idToken,
      message,
      rawHistory: body.history,
      appStatePropertyId,
      currentPage: typeof body.appState?.currentRoute === "string" ? body.appState.currentRoute : undefined,
      photoMatch: body.capabilities?.photoMatch === true ? body.photoMatch : undefined,
      startedAt,
      now,
    });
    if (prepared.kind === "rate-limited") {
      return await respond(
        { reply: usageLimitReply(prepared.scope, prepared.identity.status === "verified") } satisfies MobileChatResult,
        429,
        { "Retry-After": String(prepared.retryAfterSeconds) }
      );
    }
    ctx = prepared.ctx;
    loadAllAccount = prepared.rebuildWithAccount;
    preparedHistory = prepared.history;

    // Reaches every installed APK with a web deploy: nothing here is outside what the app declares.
    const instant = await answerInstantly(
      {
        ctx,
        message,
        platform: "android",
        navTargets: [...(body.capabilities?.navTargets ?? NAV_TARGETS), ...(body.capabilities?.instantNavTargets ?? [])],
        actions: body.capabilities?.actions ?? CLIENT_ACTIONS,
        instantActions: body.capabilities?.instantActions ?? [],
        propertyFilters: body.capabilities?.propertyFilters === true,
        currentPage: typeof body.appState?.currentRoute === "string" ? body.appState.currentRoute : undefined,
        currentPropertyId: appStatePropertyId,
        history: prepared.history,
      },
      prepared.rebuildWithAccount
    );
    if (instant) {
      return await respond({
        reply: instant.reply,
        actions: instant.actions.length ? (instant.actions as AgentAction[]) : undefined,
        meta: evalMeta(ctx, { instant: instant.source, modelCalls: 0 }),
      } satisfies MobileChatResult);
    }

    const effectiveUser = prepared.identity.status === "verified" ? prepared.identity.user : body.user ?? null;

    // Only a turn headed for the model counts against today's site-wide ceiling; past it the turn is
    // answered exactly like the no-key path.
    const modelBudgetSpent = await prepared.spendModelTurn();
    const hf = modelBudgetSpent ? null : philipChatModel();
    if (!hf) {
      // QA #19: answered without the model, marked degraded so the app can say this is a simpler answer.
      return await respond(await degraded(modelBudgetSpent ? "site-budget" : "no-key"));
    }

    // The 2,599-char LangChain getFormatInstructions() block is no longer appended: it asked for a
    // Markdown code fence the prompt forbids. One compact schema line in the prompt replaces it; the
    // parser itself stays (parseResponse).
    const conversation = prepared.history.map((item) => ({ role: item.role, content: item.content }));
    const callJson = (facts: string) => {
      modelCalls += 1;
      return runHfChat(
        hf,
        [{ role: "system", content: buildSystemPrompt(effectiveUser, facts, body.appState, body.capabilities, now) }, ...conversation, { role: "user", content: message }],
        true,
        "HF chatCompletion failed",
        { deadline }
      );
    };

    // Call 1: JSON mode, given the whole remaining budget like the web route. It used to be capped at 30 s to
    // leave room for the lite retry, but on the ZeroGPU Space that retry never once finished in the ~9.5 s left
    // (0 of 2 in every eval since 2026-10-14), while the cap cut off calls that answer in 30-37 s (6 of 159 web
    // first calls). Paid-path first calls never passed 10.7 s (2,049 turns), so nothing changes there.
    let raw = await callJson(ctx.text);
    // Records on demand (Bench, 2026-10-04): the model asked for the customer's own records.
    if (asksForAccount(raw) && canRequestAccount(ctx) && deadline.remaining() >= MIN_MS_TO_START_CALL) {
      ctx = await prepared.rebuildWithAccount();
      raw = await callJson(ctx.text);
    }
    // A bare needAccount that could not be served is not an answer: fall through to the lite call.
    if (asksForAccount(raw)) raw = "";

    // Call 2: the prose lite prompt, now carrying the same Facts (it used to carry none).
    if (!raw && deadline.remaining() >= MIN_MS_TO_START_CALL) {
      modelCalls += 1;
      raw = await runHfChat(
        hf,
        [
          { role: "system", content: buildLiteSystemPrompt(effectiveUser, body.capabilities, ctx.text) },
          ...conversation,
          { role: "user", content: message },
        ],
        false,
        "HF lite chatCompletion failed",
        { deadline }
      );
      if (asksForAccount(raw)) raw = "";
    }

    let parsed = raw ? await parseResponse(raw) : null;

    // Call 3 (at most): one attempt to coerce drifted output into valid JSON.
    if (!parsed && raw && (raw.includes("{") || raw.toLowerCase().includes("actions")) && deadline.remaining() >= MIN_MS_TO_START_CALL) {
      const repairPrompt = `Return a SINGLE JSON object with keys "reply" (string) and "actions" (array).
Do NOT output anything else (no markdown, no commentary, no <think>).
If you cannot produce actions, set "actions": [].

Convert the following into a valid JSON object:
${raw}`.trim();

      modelCalls += 1;
      const repairedRaw = await runHfChat(hf, [{ role: "user", content: repairPrompt }], true, "HF prompt repair failed", { deadline });
      if (repairedRaw) {
        parsed = await parseResponse(repairedRaw);
        if (parsed) {
          raw = repairedRaw;
        }
      }
    }

    if (!parsed) {
      // Prose from a model call (the lite retry is prose by design) is a real answer: accept it with
      // NO actions and no degraded flag (red team). Only when nothing usable came back at all does
      // the keyword router answer, marked degraded.
      const prose = sanitizeAssistantReply(raw);
      if (!prose) return await respond(await degraded("no-usable-output"));
      const guarded = applyPhilipGuards<AgentAction>({ reply: prose, actions: [], message, history: prepared.history, ctx });
      if (guarded.hits.length) console.info(`[PHILIP_GUARD] mobile-agent: ${guarded.hits.join(",")}`);
      return await respond({
        reply: guardPrematureCompletionClaims(guarded.reply, guarded.actions),
        actions: guarded.actions.length ? guarded.actions : undefined,
        meta: evalMeta(ctx, { modelCalls, guardHits: guarded.hits, parse: "prose" }),
      });
    }

    // The keyword router's actions are NEVER attached to a model answer (Bench decision 1): an
    // informational answer stays on the chat screen instead of auto-opening a page.
    const normalizedActions = normalizeActions(parsed.actions, body.capabilities) ?? [];
    const modelReply = sanitizeAssistantReply(parsed.reply?.trim() || "");
    if (!modelReply && normalizedActions.length === 0) return await respond(await degraded("empty-reply"));
    const guarded = applyPhilipGuards<AgentAction>({
      reply: modelReply || "Okay.",
      actions: normalizedActions,
      message,
      history: prepared.history,
      ctx,
    });
    if (guarded.hits.length) console.info(`[PHILIP_GUARD] mobile-agent: ${guarded.hits.join(",")}`);
    // Q12 symptom (1) safety net: neutralize any completed-past-tense claim about a still-
    // pending, confirmation-gated action that slipped past the prompt rule (see Gap Register).
    return await respond({
      reply: guardPrematureCompletionClaims(guarded.reply, guarded.actions),
      actions: guarded.actions.length ? guarded.actions : undefined,
      meta: evalMeta(ctx, { modelCalls, guardHits: guarded.hits, parse: "envelope" }),
    });
  } catch (error) {
    // Distinguishable tag so this is greppable in Cloud Run logs / apphosting_fetch_logs,
    // since this path returns HTTP 200 and is otherwise invisible to monitoring (Gap Register B2).
    console.error("[PHILIP_DEGRADED_MODE] mobile-agent/route.ts: LLM/provider call failed, answering from the Facts and the keyword router:", error);
    return await respond(await degraded("error"));
  }
}
