'use client';

import React, { useEffect, useRef, useState } from 'react';
import { OPEN_CHAT_EVENT, PHILIP_NOTE_EVENT, currentChatSession, takePhilipNotes } from '@/lib/philipChat';
import type { User } from '@/types/user';
import type { ChatAction } from '@/types/actions';
import { auth } from '@/lib/firebaseClient';
import { Button } from './ui/button';
import { CHAT_SUGGESTIONS } from '@/lib/chatSuggestions';
import { FileInput } from './FileInput';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { ScrollArea } from './ui/scroll-area';
import { ArrowLeft, ArrowRight, History, ImageIcon, SquarePen, Send, Trash2, X } from 'lucide-react';
import {
  type PastConversation,
  deletePastConversation,
  listPastConversations,
  loadChatHistory,
  openPastConversation,
  saveChatHistory,
  startNewConversation,
} from '@/lib/chatHistory';
import { announceAction, isActionAnnouncement } from '@/lib/chatAnnouncements';
import { isInstantAction, runInstantAction } from '@/lib/chatInstantActions';
import { chatThinkingLabel } from '@/lib/chatThinking';
import { ConfirmDestructive } from './ConfirmDestructive';
import { chatInputLimit } from '@/lib/chatInputLimit';
import type { PhotoMatchTurn, PhotoVerdict } from '@/lib/photoMatch';
import { PHOTO_PICK_MAX_BYTES, prepareImageUpload } from '@/lib/photoUpload';
import { PhilipReply } from './PhilipReply';
import { Textarea } from './ui/textarea';
import {
  shouldConfirmAction,
  describeAction,
  describeScheduleAppointmentConfirmation,
  fallbackCommand,
  isChatServerFailure,
  PHILIP_BASIC_MODE_NOTICE,
} from '@/lib/chatWidgetActions';
import { requiresAutoSubmitConfirmation } from '@/types/actions';

interface Message {
  id: string;
  text: string;
  isBot: boolean;
  timestamp: Date;
  revealStartedAt?: number;
  actionButton?: { label: string; action: ChatAction };
  degraded?: boolean;
  confirmationFor?: ChatAction;
  /** An action announcement ("Taking you to Appointments…"), drawn as a status line, not a reply. */
  status?: boolean;
  /** The customer's photo, drawn in place of `text`. Not saved: a reopened chat shows `text`. */
  imageUrl?: string;
}

type ChatHistoryMessage = {
  role: 'user' | 'assistant';
  content: string;
};

// 8 (4 exchanges) was sized for gpt-oss-20b on the free tier's $0.10/mo credits. Raised to 20
// on 2026-09-08 alongside the 120b swap. NOTE: this cap exists in FOUR places across both repos
// -- here, chat/route.ts, mobile-agent/route.ts, and Android's ChatbotScreen.kt takeLast(). They
// must move together or web and Android remember different amounts of the same conversation.
const HISTORY_LIMIT = 20;

const createSessionId = () => {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
};

interface ChatbotProps {
  currentUser: User | null;
  currentPage?: string;
  /** Signed-in customers use the floating launcher; guests use the public header row. */
  floating?: boolean;
  inFloatingStack?: boolean;
  /** Keep the launcher above a listing's fixed viewing actions. */
  aboveBottomActions?: boolean;
  onNavigate: (page: string) => void;
  onLogout: () => void;
  onAction?: (action: ChatAction) => void;
}

// The app's [[...slug]] catch-all route remounts AppShell (and this component with it)
// whenever a chat action navigates to a path with a different segment count — e.g. a
// confirmed action going from /client to /client/appointments. These module-level values
// survive that remount within the same page load, so a chat-triggered navigation doesn't
// visibly close the widget or lose the exchange that was still inside the 800ms debounced
// Firestore save. They reset on a real page reload/logout since the module is freshly loaded.
let persistedIsOpen = false;
let persistedMessagesByUser: { userId: string; session: number; messages: Message[] } | null = null;
type PersistedPending = { userId: string; pendingAction: ChatAction | null; actionQueue: ChatAction[]; degraded: boolean };
let persistedPendingByUser: PersistedPending | null = null;

// QA 2026-10-19: "the chat gets interrupted when navigating to other tabs". Changing page remounts
// this component, so a reply landing after the move reached the old, unmounted instance and was
// lost. The request now lives here, outside any instance: whichever instance is mounted when it
// settles shows the reply (exactly once, `claimed`), and a fresh instance shows the typing dots.
type AgentResult =
  | { kind: 'ok'; reply: string; actions: ChatAction[]; degraded?: boolean }
  | { kind: 'refused'; reply: string }
  | { kind: 'error' };
type InFlightReply = { userKey: string; text: string; promise: Promise<AgentResult>; claimed: boolean; startedAt: number };
let inFlightReply: InFlightReply | null = null;

// Photo search v2: the last photo result rides along on the next turns as `photoMatch`, so Philip can
// answer "how much is it?" about it. Module-level for the same remount reason as above; scoped to the
// user and sign-in session, and cleared by New conversation or another photo.
let lastPhotoMatch: { userKey: string; session: number; match: PhotoMatchTurn } | null = null;

/** The signal itself lives in `@/lib/philipChat` so a caller can import it without pulling
 *  this whole component -- and its dynamic-import split -- back into their bundle. */

/** Its own component so the one-second tick re-renders this line, not the whole conversation. */
function ThinkingLabel({ since }: { since: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(tick);
  }, []);
  return <span role="status" className="text-xs">{chatThinkingLabel(now - since)}</span>;
}

export function Chatbot({ currentUser, currentPage, floating = false, aboveBottomActions = false, inFloatingStack = false, onNavigate, onLogout, onAction }: ChatbotProps) {
  const GREETING_TEXT = "Hello! I'm Philip, your virtual assistant. How can I help you today?";
  const makeGreeting = (): Message => ({
    id: '1',
    text: GREETING_TEXT,
    isBot: true,
    timestamp: new Date(),
  });

  const hadCachedMessages =
    currentUser != null && persistedMessagesByUser?.userId === currentUser.id && persistedMessagesByUser.session === currentChatSession();

  const [isOpen, setIsOpen] = useState(persistedIsOpen);
  const [isTyping, setIsTyping] = useState(false);
  // When the reply being waited for was asked, kept on the request so a page change does not restart it.
  const [thinkingSince, setThinkingSince] = useState<number | null>(null);
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);
  const isLoadingHistoryRef = useRef(false);
  const hadCachedMessagesRef = useRef(hadCachedMessages);
  const [messages, setMessageState] = useState<Message[]>(() =>
    hadCachedMessages ? persistedMessagesByUser!.messages : [makeGreeting()]
  );
  // Functional updates append new turns; direct assignments restore history or reset the session.
  const setMessages = (update: Message[] | ((previous: Message[]) => Message[])) => {
    setMessageState((previous) => {
      if (typeof update !== 'function') return update;
      const oldText = new Map(previous.map((m) => [m.id, m.text]));
      return update(previous).map((m) => m.isBot && !m.status && oldText.get(m.id) !== m.text && m.id !== '1'
        ? { ...m, revealStartedAt: Date.now() } : m);
    });
  };
  const [inputText, setInputText] = useState('');
  const inputLimit = chatInputLimit(inputText);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreviewUrl, setImagePreviewUrl] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const photoButtonRef = useRef<HTMLButtonElement>(null);
  const messageIdRef = useRef(
    hadCachedMessages
      ? Math.max(1, ...persistedMessagesByUser!.messages.map((m) => parseInt(m.id, 10) || 0))
      : 1
  );
  const sessionIdRef = useRef<string>(createSessionId());
  const scrollAnchorRef = useRef<HTMLDivElement | null>(null);
  // A confirmation that is still waiting must survive the remount too. One reply can carry
  // `show_property` (runs at once and navigates) plus `schedule_appointment` (asks first): the
  // navigation remounted this component and the "Proceed? (yes/no)" message was left with no
  // Confirm buttons and nothing behind it, so a typed "yes" went to the model as a new message
  // (found 2026-10-02). These three are written through to the module cache SYNCHRONOUSLY, not in
  // an effect: the navigation is only one animation frame behind.
  const cachedPending =
    currentUser != null && persistedPendingByUser?.userId === currentUser.id ? persistedPendingByUser : null;
  const [pendingAction, setPendingActionState] = useState<ChatAction | null>(cachedPending?.pendingAction ?? null);
  const [actionQueue, setActionQueueState] = useState<ChatAction[]>(cachedPending?.actionQueue ?? []);
  // QA #19: whether the queued actions came from a degraded (keyword-router) reply, so a
  // confirmation prompt raised for one of them after the first is confirmed is marked too.
  const [actionQueueDegraded, setActionQueueDegradedState] = useState(cachedPending?.degraded ?? false);
  const rememberPending = (patch: Partial<Omit<PersistedPending, 'userId'>>) => {
    if (!currentUser) return;
    const base =
      persistedPendingByUser?.userId === currentUser.id
        ? persistedPendingByUser
        : { userId: currentUser.id, pendingAction: null, actionQueue: [], degraded: false };
    persistedPendingByUser = { ...base, ...patch };
  };
  const setPendingAction = (action: ChatAction | null) => {
    rememberPending({ pendingAction: action });
    setPendingActionState(action);
  };
  const setActionQueue = (queue: ChatAction[]) => {
    rememberPending({ actionQueue: queue });
    setActionQueueState(queue);
  };
  const setActionQueueDegraded = (degraded: boolean) => {
    rememberPending({ degraded });
    setActionQueueDegradedState(degraded);
  };
  // Past conversations (Bench, 2026-10-02): the History view replaces the message list in place.
  const [showHistory, setShowHistory] = useState(false);
  const [pastConversations, setPastConversations] = useState<PastConversation[] | null>(null);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [historyBusy, setHistoryBusy] = useState(false);
  // A debounced save landing mid New/Open would write the old conversation back into `current`
  // after the batch moved it. A ref, because the timer reads it after the render that set it.
  const historyOpRef = useRef(false);

  useEffect(() => {
    return () => {
      if (imagePreviewUrl) URL.revokeObjectURL(imagePreviewUrl);
    };
  }, [imagePreviewUrl]);

  // A reply still on its way from before a page change: show the typing dots and take it over.
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    const pending = inFlightReply;
    if (pending && !pending.claimed && pending.userKey === (currentUser?.id ?? 'guest')) {
      setIsTyping(true);
      setThinkingSince(pending.startedAt);
      void pending.promise.then((result) => {
        if (!mountedRef.current || pending.claimed) return;
        pending.claimed = true;
        if (inFlightReply === pending) inFlightReply = null;
        showAgentResult(result, pending.text);
      });
    }
    return () => {
      mountedRef.current = false;
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keep the module-level cache in sync so a route-triggered remount can resume instantly.
  useEffect(() => {
    persistedIsOpen = isOpen;
  }, [isOpen]);

  // Listens for openPhilipChat() calls from anywhere in the app (e.g. PropertyDetailPage's
  // "Inquire" button) -- see the rationale on openPhilipChat itself.
  useEffect(() => {
    const handleOpenRequest = (event: Event) => {
      setIsOpen(true);
      const prefill = (event as CustomEvent<{ prefill?: string }>).detail?.prefill;
      if (prefill) setInputText(prefill);
    };
    window.addEventListener(OPEN_CHAT_EVENT, handleOpenRequest);
    return () => window.removeEventListener(OPEN_CHAT_EVENT, handleOpenRequest);
  }, []);

  // A page reporting the RESULT of something Philip started (see `tellPhilipChat`): shown as
  // Philip's message and the chat opened, so "your request has been sent" cannot be missed. Drained
  // on mount too, because the action that leads to the result remounts this component.
  useEffect(() => {
    const showNotes = () => {
      const notes = takePhilipNotes();
      if (notes.length === 0) return;
      setIsOpen(true);
      setShowHistory(false);
      setMessages((prev) => [
        ...prev,
        ...notes.map((text) => {
          messageIdRef.current += 1;
          return { id: messageIdRef.current.toString(), text, isBot: true, timestamp: new Date() };
        }),
      ]);
    };
    showNotes();
    window.addEventListener(PHILIP_NOTE_EVENT, showNotes);
    return () => window.removeEventListener(PHILIP_NOTE_EVENT, showNotes);
  }, []);

  useEffect(() => {
    if (currentUser) {
      persistedMessagesByUser = { userId: currentUser.id, session: currentChatSession(), messages };
    }
  }, [messages, currentUser]);

  // Load chat history from Firestore whenever the logged-in user changes
  useEffect(() => {
    if (!currentUser) return;
    if (hadCachedMessagesRef.current) {
      // Already resumed from a same-session cache that's at least as fresh as Firestore
      // (a Firestore reload here could lose an exchange still inside the save debounce).
      return;
    }
    isLoadingHistoryRef.current = true;
    setIsLoadingHistory(true);
    loadChatHistory(currentUser.id)
      .then((stored) => {
        if (stored.length > 0) showStoredMessages(stored);
      })
      .catch(() => { /* keep default greeting */ })
      .finally(() => {
        isLoadingHistoryRef.current = false;
        setIsLoadingHistory(false);
      });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser?.id]);

  // Persist messages to Firestore after every change (debounced, skipped during load)
  useEffect(() => {
    if (!currentUser || isLoadingHistoryRef.current) return;
    const timer = setTimeout(() => {
      if (isLoadingHistoryRef.current || historyOpRef.current) return;
      const toStore = toStoredMessages(messages);
      void saveChatHistory(currentUser.id, toStore);
    }, 800);
    return () => clearTimeout(timer);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messages, currentUser?.id]);

  // A chat-triggered navigation remounts this component, and a fresh scroll area starts at the
  // TOP -- so the customer saw the greeting, not the reply that had just navigated ("it resets to
  // the very beginning", Bench 2026-10-02). Land on the newest message whenever the conversation
  // is shown: on mount, on opening, after a load, and on leaving the History view -- and on every
  // new message or typing indicator, so the customer's own message is in view the moment they send
  // it (it used to wait for Philip's reply before scrolling).
  useEffect(() => {
    if (!isOpen || showHistory || isLoadingHistory) return;
    const frame = requestAnimationFrame(() => {
      scrollAnchorRef.current?.scrollIntoView({ block: 'end' });
    });
    return () => cancelAnimationFrame(frame);
  }, [isOpen, showHistory, isLoadingHistory, messages.length, isTyping]);

  // The stored shape is shared with Android ({ id, text, isBot, timestamp }), so every UI-only
  // field is dropped here -- Firestore also rejects the `undefined` an optional field would carry.
  const toStoredMessages = (items: Message[]) =>
    items.map(({ id, text, isBot, timestamp }) => ({
      id, text, isBot,
      timestamp: timestamp.toISOString(),
    }));

  const showStoredMessages = (stored: { id: string; text: string; isBot: boolean; timestamp: string }[]) => {
    setMessages(
      stored.map((m) => ({
        ...m,
        timestamp: new Date(m.timestamp),
        status: m.isBot && isActionAnnouncement(m.text) ? true : undefined,
      })),
    );
    const maxId = Math.max(...stored.map((m) => parseInt(m.id, 10) || 0));
    if (maxId > messageIdRef.current) messageIdRef.current = maxId;
  };

  const nextId = () => {
    messageIdRef.current += 1;
    return messageIdRef.current.toString();
  };

  const buildHistory = (items: Message[]): ChatHistoryMessage[] => {
    return items
      .filter((item) => {
        const text = item.text.trim();
        if (!text) return false;
        if (item.status || (item.isBot && isActionAnnouncement(text))) return false;
        const lower = text.toLowerCase();
        if (lower.includes('proceed with:')) return false;
        if (lower.includes('please reply with')) return false;
        if (lower === 'okay, working on that now.') return false;
        return true;
      })
      .slice(-HISTORY_LIMIT)
      .map((item) => ({
        role: item.isBot ? 'assistant' : 'user',
        content: item.text,
      }));
  };

  const resetPendingActions = () => {
    setPendingAction(null);
    setActionQueue([]);
    setActionQueueDegraded(false);
  };

  // Bench, 2026-10-02: starting over must not lose the old conversation. "New conversation" keeps
  // it under History (on the website and in the app) and starts fresh; the greeting that follows is
  // saved by the effect above. A failure leaves the conversation where it was.
  const handleNewConversation = async () => {
    if (historyBusy) return;
    const previous = messages;
    if (currentUser) {
      setHistoryBusy(true);
      historyOpRef.current = true;
      try {
        await startNewConversation(currentUser.id, toStoredMessages(previous));
      } catch (error) {
        console.warn('Could not start a new Philip conversation', error);
        setHistoryError('Could not start a new conversation. Please try again.');
        return;
      } finally {
        historyOpRef.current = false;
        setHistoryBusy(false);
      }
    }
    resetPendingActions();
    lastPhotoMatch = null;
    setHistoryError(null);
    setShowHistory(false);
    setMessages([makeGreeting()]);
  };

  const refreshPastConversations = async () => {
    if (!currentUser) return;
    setHistoryError(null);
    try {
      setPastConversations(await listPastConversations(currentUser.id));
    } catch (error) {
      console.warn('Could not load past Philip conversations', error);
      setPastConversations([]);
      setHistoryError('Could not load your past conversations. Please try again.');
    }
  };

  const handleShowHistory = () => {
    setShowHistory(true);
    setPastConversations(null);
    void refreshPastConversations();
  };

  const handleOpenPastConversation = async (conversationId: string) => {
    if (!currentUser || historyBusy) return;
    setHistoryBusy(true);
    historyOpRef.current = true;
    setHistoryError(null);
    try {
      const reopened = await openPastConversation(currentUser.id, conversationId, toStoredMessages(messages));
      resetPendingActions();
      if (reopened.length > 0) showStoredMessages(reopened);
      else setMessages([makeGreeting()]);
      setShowHistory(false);
    } catch (error) {
      console.warn('Could not open that Philip conversation', error);
      setHistoryError('Could not open that conversation. Please try again.');
      void refreshPastConversations();
    } finally {
      historyOpRef.current = false;
      setHistoryBusy(false);
    }
  };

  const handleDeletePastConversation = async (conversationId: string) => {
    if (!currentUser) return;
    setHistoryError(null);
    try {
      await deletePastConversation(currentUser.id, conversationId);
      setPastConversations((prev) => prev?.filter((c) => c.id !== conversationId) ?? null);
    } catch (error) {
      console.warn('Could not delete that Philip conversation', error);
      setHistoryError('Could not delete that conversation. Please try again.');
    }
  };

  const handleImageSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    pickImage(file);
  };

  /** A pasted screenshot takes the same path as a chosen file. Pasted text is left to the input. */
  const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const file = Array.from(e.clipboardData.files).find((entry) => entry.type.startsWith('image/'));
    if (!file) return;
    e.preventDefault();
    pickImage(file);
  };

  const pickImage = (file: File) => {
    const allowed = new Set(['image/jpeg', 'image/png', 'image/webp']);
    if (!allowed.has(file.type)) {
      setMessages((prev) => [
        ...prev,
        { id: nextId(), text: 'Please select a JPEG, PNG, or WebP image.', isBot: true, timestamp: new Date() },
      ]);
      scrollToBottomSoon();
      return;
    }
    // A large photo is shrunk before upload (prepareImageUpload); only an absurd file is refused here.
    if (file.size > PHOTO_PICK_MAX_BYTES) {
      setMessages((prev) => [
        ...prev,
        { id: nextId(), text: 'Image is too large. Please select an image under 40 MB.', isBot: true, timestamp: new Date() },
      ]);
      scrollToBottomSoon();
      return;
    }

    if (imagePreviewUrl) URL.revokeObjectURL(imagePreviewUrl);
    setImageFile(file);
    setImagePreviewUrl(URL.createObjectURL(file));
  };

  const sendImageToAgent = async (file: File) => {
    setIsTyping(true);
    try {
      let idToken: string | undefined;
      try {
        idToken = await auth.currentUser?.getIdToken();
      } catch {
        idToken = undefined;
      }

      const upload = await prepareImageUpload(file);
      if (!upload) {
        setMessages((prev) => [
          ...prev,
          { id: nextId(), text: 'Image is too large. Please select an image under 5 MB.', isBot: true, timestamp: new Date() },
        ]);
        scrollToBottomSoon();
        return;
      }
      const formData = new FormData();
      formData.append('image', upload, upload === file ? file.name : 'photo.jpg');
      if (currentUser) formData.append('user', JSON.stringify(currentUser));
      if (idToken) formData.append('idToken', idToken);

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 60_000);
      let response: Response;
      try {
        response = await fetch('/api/image-search', {
          method: 'POST',
          body: formData,
          signal: controller.signal,
        });
      } catch {
        clearTimeout(timeoutId);
        setMessages((prev) => [
          ...prev,
          {
            id: nextId(),
            text: "I had trouble analyzing your image. Please try again or describe what you're looking for in text.",
            isBot: true,
            timestamp: new Date(),
          },
        ]);
        scrollToBottomSoon();
        return;
      }
      clearTimeout(timeoutId);

      type ImageSearchReply = {
        reply?: string;
        action?: ChatAction;
        version?: number;
        verdict?: PhotoVerdict;
        matches?: Array<{ propertyId: string; score: number }>;
      };
      let data: ImageSearchReply;
      try {
        data = (await response.json()) as ImageSearchReply;
      } catch {
        data = { reply: 'I was unable to process your image.' };
      }
      // v2: keep the result for the next turns. The reply itself is composed in code by the route.
      if (data.version === 2 && data.verdict) {
        lastPhotoMatch = {
          userKey: currentUser?.id ?? 'guest',
          session: currentChatSession(),
          match: { verdict: data.verdict, matches: (data.matches ?? []).map(({ propertyId, score }) => ({ propertyId, score })) },
        };
      }

      const reply = data.reply ?? 'I analyzed your image.';

      if (data.action) {
        const actionWithId = { ...data.action, actionId: data.action.actionId ?? nextId() };

        // show_property gets an inline clickable button — don't auto-navigate
        if (actionWithId.type === 'client' && actionWithId.name === 'show_property') {
          const propName =
            (actionWithId.payload as { propertyName?: string } | undefined)?.propertyName ??
            'this property';
          setMessages((prev) => [
            ...prev,
            {
              id: nextId(),
              text: reply,
              isBot: true,
              timestamp: new Date(),
              actionButton: { label: `View ${propName}`, action: actionWithId },
            },
          ]);
          scrollToBottomSoon();
          return;
        }

        if (reply.trim().length > 0) {
          setMessages((prev) => [
            ...prev,
            { id: nextId(), text: reply, isBot: true, timestamp: new Date() },
          ]);
        }
        executeAction(actionWithId, { showStatus: false });
        scrollToBottomSoon();
        return;
      }

      setMessages((prev) => [
        ...prev,
        { id: nextId(), text: reply, isBot: true, timestamp: new Date() },
      ]);
      scrollToBottomSoon();
    } finally {
      setIsTyping(false);
    }
  };

  const handleSendMessage = () => {
    if (imageFile) {
      // shortcut: this blob URL is never revoked, so the photo lasts until the page closes. Fine for a
      // few chat photos; revoke it on sign-out if a session ever holds many.
      const userMessage: Message = {
        id: nextId(),
        // Android's IMAGE_SEARCH_CHAT_USER_TEXT: both platforms save to the same conversation.
        text: 'Sent a photo to find a similar property.',
        isBot: false,
        timestamp: new Date(),
        imageUrl: URL.createObjectURL(imageFile),
      };
      const searching: Message = {
        id: nextId(),
        text: 'Searching for properties similar to your image...',
        isBot: true,
        timestamp: new Date(),
      };
      setMessages((prev) => [...prev, userMessage, searching]);
      void sendImageToAgent(imageFile);
      setImageFile(null);
      if (imagePreviewUrl) URL.revokeObjectURL(imagePreviewUrl);
      setImagePreviewUrl(null);
      return;
    }

    if (!inputText.trim() || chatInputLimit(inputText).tooLong) return;

    const userMessage: Message = {
      id: nextId(),
      text: inputText,
      isBot: false,
      timestamp: new Date(),
    };

    setMessages((prev) => [...prev, userMessage]);

    // If awaiting confirmation for an action
    if (pendingAction) {
      const lower = inputText.toLowerCase();
      const isYes = lower.includes('yes') || lower.includes('confirm') || lower.includes('do it') || lower.includes('go ahead');
      const isNo = lower.includes('no') || lower.includes('cancel') || lower.includes('stop');

      if (isYes) {
        handleConfirmYes();
        setInputText('');
        return;
      }

      if (isNo) {
        handleConfirmNo();
        setInputText('');
        return;
      }

      setMessages((prev) => [
        ...prev,
        {
          id: nextId(),
          text: 'Please reply with "yes" to proceed or "no" to cancel.',
          isBot: true,
          timestamp: new Date(),
        },
      ]);
      setInputText('');
      scrollToBottomSoon();
      return;
    }

    const history = buildHistory(messages);
    void sendToAgent(inputText, history);
    setInputText('');
  };

  const sendToAgent = async (text: string, history: ChatHistoryMessage[]) => {
    setIsTyping(true);
    const startedAt = Date.now();
    setThinkingSince(startedAt);
    const request: InFlightReply = {
      userKey: currentUser?.id ?? 'guest',
      text,
      promise: requestAgentReply(text, history),
      claimed: false,
      startedAt,
    };
    inFlightReply = request;
    const result = await request.promise;
    // Unmounted by a page change: left for the instance now on screen (see the mount effect), which
    // may mount after the reply has already arrived.
    if (!mountedRef.current || request.claimed) return;
    request.claimed = true;
    if (inFlightReply === request) inFlightReply = null;
    showAgentResult(result, text);
  };

  /** The network half of a turn, with no component state, so it can outlive this instance. */
  const requestAgentReply = async (text: string, history: ChatHistoryMessage[]): Promise<AgentResult> => {
    try {
      let idToken: string | undefined;
      try {
        idToken = await auth.currentUser?.getIdToken();
      } catch {
        idToken = undefined;
      }

      const openPropertyId = /^\/properties\/([^/]+)/.exec(window.location.pathname)?.[1];
      const photoMatch =
        lastPhotoMatch && lastPhotoMatch.userKey === (currentUser?.id ?? 'guest') && lastPhotoMatch.session === currentChatSession()
          ? lastPhotoMatch.match
          : undefined;
      const controller = new AbortController();
      // Above the server's 40 s turn deadline (src/lib/philip/config.ts), matching Android's 45 s.
      const timeoutId = setTimeout(() => controller.abort(), 45_000);
      let response: Response;
      try {
        response = await fetch('/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            message: text,
            user: currentUser,
            history,
            idToken,
            sessionId: sessionIdRef.current,
            // The listing on screen, so "save this house" and "how much is this?" mean it (Android sends the same).
            appState: { currentPage, ...(openPropertyId ? { propertyId: openPropertyId } : {}) },
            ...(photoMatch ? { photoMatch } : {}),
          }),
          signal: controller.signal,
        });
      } catch (e) {
        clearTimeout(timeoutId);
        throw e;
      }
      clearTimeout(timeoutId);

      // QA #19: a 5xx is the route failing, not the customer being signed out -- it takes the
      // same local fallback (and the same basic-mode notice) as a network failure, in the catch.
      if (isChatServerFailure(response.status)) {
        throw new Error(`/api/chat answered ${response.status}`);
      }

      let data: { reply?: string; action?: ChatAction; actions?: ChatAction[]; degraded?: boolean };
      try {
        data = (await response.json()) as { reply?: string; action?: ChatAction; actions?: ChatAction[]; degraded?: boolean };
      } catch {
        data = { reply: 'Received an empty response. Using fallback routing.' };
      }

      if (!response.ok) return { kind: 'refused', reply: data.reply ?? 'Please sign in to continue.' };

      const actionsFromServer =
        Array.isArray(data.actions) && data.actions.length > 0
          ? data.actions
          : data.action
            ? [data.action]
            : [];
      return { kind: 'ok', reply: data.reply ?? 'Noted.', actions: actionsFromServer, degraded: data.degraded };
    } catch (error) {
      console.error('Chat error', error);
      return { kind: 'error' };
    }
  };

  /** The state half of a turn: run on whichever instance is mounted when the reply arrives. */
  const showAgentResult = (result: AgentResult, text: string) => {
    try {
      if (result.kind === 'refused') {
        setMessages((prev) => [
          ...prev,
          {
            id: nextId(),
            text: result.reply,
            isBot: true,
            timestamp: new Date(),
          },
        ]);
        scrollToBottomSoon();
        return;
      }

      if (result.kind === 'ok') {
        if (result.actions.length > 0) {
          processActions(result.actions, result.reply, result.degraded);
          return;
        }
        setMessages((prev) => [
          ...prev,
          {
            id: nextId(),
            text: result.reply,
            isBot: true,
            timestamp: new Date(),
            degraded: result.degraded,
          },
        ]);
        scrollToBottomSoon();
        return;
      }

      const fallback = fallbackCommand(text);
      if (fallback.action) {
        processActions([fallback.action], fallback.reply, true);
        return;
      }

      setMessages((prev) => [
        ...prev,
        {
          id: nextId(),
          text: fallback.reply || getBotResponse(text),
          isBot: true,
          timestamp: new Date(),
          degraded: true,
        },
      ]);
      scrollToBottomSoon();
    } finally {
      setIsTyping(false);
      setThinkingSince(null);
    }
  };

  const queueConfirmation = (action: ChatAction, reply: string, degraded?: boolean) => {
    const description = requiresAutoSubmitConfirmation(action)
      ? describeScheduleAppointmentConfirmation(
          ((action as { payload?: Record<string, unknown> }).payload ?? {}) as Record<string, unknown>,
        )
      : action.type === 'client' && action.name === 'schedule_appointment'
        ? // Without autoSubmit a "yes" only fills the form. The model's own description here read
          // "schedule the appointment", which promised more than happens.
          'fill in the booking form for you to review and send'
        : action.description || describeAction(action);
    const prompt = description
      ? `${reply}\n\nProceed with: ${description}? (yes/no)`
      : `${reply}\n\nProceed? (yes/no)`;
    setPendingAction(action);
    setMessages((prev) => [
      ...prev,
      {
        id: nextId(),
        text: prompt.trim(),
        isBot: true,
        timestamp: new Date(),
        confirmationFor: action,
        // QA #19: a prompt the backup router raised is marked like any other backup reply.
        degraded,
      },
    ]);
    scrollToBottomSoon();
  };

  // Executes a sequence of actions in order (web/mobile actions[] parity — Philip Agentic
  // Roadmap #7). Stops and queues the remainder as soon as one needs confirmation; the rest
  // resume once the user confirms (handleConfirmYes) or the whole queue is dropped (handleConfirmNo).
  const processActions = (actions: ChatAction[], reply: string, degraded?: boolean) => {
    if (actions.length === 0) return;
    const [first, ...rest] = actions;
    const firstWithId = { ...first, actionId: first.actionId ?? nextId() };
    if (shouldConfirmAction(firstWithId)) {
      setActionQueue(rest);
      setActionQueueDegraded(degraded === true);
      queueConfirmation(firstWithId, reply, degraded);
      return;
    }
    if (reply.trim().length > 0) {
      setMessages((prev) => [
        ...prev,
        { id: nextId(), text: reply, isBot: true, timestamp: new Date(), degraded },
      ]);
    }
    executeAction(firstWithId);
    if (rest.length > 0) {
      processActions(rest, '', degraded);
    }
  };

  const handleConfirmYes = () => {
    if (!pendingAction) return;
    const action = pendingAction;
    setPendingAction(null);
    executeAction(action);
    if (actionQueue.length > 0) {
      const queue = actionQueue;
      setActionQueue([]);
      setActionQueueDegraded(false);
      processActions(queue, '', actionQueueDegraded);
    }
  };

  const handleConfirmNo = () => {
    setPendingAction(null);
    setActionQueue([]);
    setActionQueueDegraded(false);
    setMessages((prev) => [
      ...prev,
      {
        id: nextId(),
        text: 'Okay, cancelled that request.',
        isBot: true,
        timestamp: new Date(),
      },
    ]);
    scrollToBottomSoon();
  };

  const executeAction = (
    action: ChatAction,
    options?: { showStatus?: boolean }
  ) => {
    // An action Philip's code offered runs here and stays on this page; there is nothing to announce.
    if (isInstantAction(action)) {
      if (!currentUser) return;
      void runInstantAction(action, currentUser).then((text) => {
        setMessages((prev) => [...prev, { id: nextId(), text, isBot: true, timestamp: new Date() }]);
        scrollToBottomSoon();
      });
      return;
    }

    // These are destinations inside this widget, not URLs. No image is sent until the user selects it.
    if (action.type === 'navigate' && action.target === 'chat_history') {
      handleShowHistory();
      return;
    }
    if (action.type === 'navigate' && action.target === 'image_search') {
      setShowHistory(false);
      requestAnimationFrame(() => photoButtonRef.current?.focus());
      return;
    }
    if (action.type === 'navigate' && action.target === 'notifications') {
      setIsOpen(false);
      persistedIsOpen = false;
    }

    // Every action is announced -- where it is taking the customer and why -- in a line built from
    // the action itself (`announceAction`), so it is right even when the model's reply is vague.
    if (options?.showStatus !== false) {
      setMessages((prev) => [
        ...prev,
        {
          id: nextId(),
          text: announceAction(action),
          isBot: true,
          timestamp: new Date(),
          status: true,
        },
      ]);
    }

    // Defer the handoff to the parent (onNavigate/onAction — either can trigger app
    // navigation, e.g. show_property) so this component's own state updates from this
    // action and any sibling actions processActions is still queuing (messages,
    // pendingAction) commit and sync to the module-level persisted cache first. Without
    // this, a same-tick navigation can remount the page tree before that sync effect
    // runs, silently dropping a still-pending confirmation (Gap Register Q11).
    requestAnimationFrame(() => {
      if (action.type === 'logout') {
        onLogout();
        onAction?.(action);
        return;
      }
      if (action.type === 'navigate') {
        if (onAction) onAction(action);
        else onNavigate(action.target);
        return;
      }
      onAction?.(action);
    });
    scrollToBottomSoon();
  };

  const scrollToBottomSoon = () => {
    requestAnimationFrame(() => {
      scrollAnchorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    });
  };

  const getBotResponse = (input: string): string => {
    const lowerInput = input.toLowerCase();

    if (lowerInput.includes('property') || lowerInput.includes('properties')) {
      return 'I can open the property list or show details for a specific project. Which one should I pull up?';
    }

    if (lowerInput.includes('appointment') || lowerInput.includes('schedule')) {
      return 'I can open the appointment form and fill in your details if you share them.';
    }

    if (lowerInput.includes('price') || lowerInput.includes('cost')) {
      return 'I can show listed prices when available or connect you with the team for an exact quote.';
    }

    if (lowerInput.includes('financing') || lowerInput.includes('payment')) {
      return 'I can connect you with a broker or accountant for financing questions and show your balance if you are signed in.';
    }

    if (lowerInput.includes('location') || lowerInput.includes('where')) {
      return 'I can show locations and map details for any property you’re interested in.';
    }

    return currentUser
      ? 'Thanks! I can also navigate: say "go to dashboard", "open properties", "appointments", "balance", or "logout".'
      : 'Thanks! You can log in to access role dashboards, appointments, and balance.';
  };

  if (!isOpen) {
    return (
      <Button
        onClick={() => setIsOpen(true)}
        variant="outline"
        // Boxy, like the rest of the UI (team QA 2026-10-19): the control radius token, a hairline
        // rule and the card ground, instead of a filled pill.
        className={`pointer-events-auto shrink-0 ml-auto h-11 gap-2 px-3 py-1 border border-border bg-card text-foreground hover:bg-accent hover:text-accent-foreground ${floating && !inFloatingStack ? `fixed right-4 z-40 ${aboveBottomActions ? 'bottom-[calc(5.5rem+env(safe-area-inset-bottom))]' : 'bottom-[calc(1rem+env(safe-area-inset-bottom))]'}` : ''}`}
        aria-label="Open Philip, the AI chat assistant"
        data-philip-fab=""
      >
        {/* Philip himself (public/philip-avatar.svg, Bench 2026-10-03), not a generic chat bubble. */}
        {/* eslint-disable-next-line @next/next/no-img-element -- images are unoptimized by design (DEVELOPER_GUIDE.md) */}
        <img src="/philip-avatar.svg" alt="" aria-hidden="true" className="h-8 w-8 shrink-0" />
        {/* The label says what the face is (Bench, 2026-10-04: visitors may not know it is a chat assistant). */}
        <span aria-hidden="true" className="text-base font-medium">Ask Philip</span>
      </Button>
    );
  }

  // Team QA 2026-11-01 (QG-1, Bench): a signed-out visitor is asked to sign in, not offered the chat.
  if (!currentUser) {
    return (
      <Card className={`${inFloatingStack ? 'pointer-events-auto relative w-96 min-h-0 overflow-auto' : 'fixed left-3 right-3 bottom-3 sm:left-auto sm:right-4 sm:bottom-4 sm:w-96'} max-w-[calc(100vw-2rem)] shadow-lg z-50`}>
        <CardHeader className="flex flex-row items-center justify-between py-3">
          <div className="flex items-center gap-2">
            {/* eslint-disable-next-line @next/next/no-img-element -- images are unoptimized by design (DEVELOPER_GUIDE.md) */}
            <img src="/philip-avatar.svg" alt="" aria-hidden="true" className="h-8 w-8 shrink-0" />
            <CardTitle className="text-base">Ask Philip</CardTitle>
          </div>
          <Button variant="ghost" size="icon" onClick={() => setIsOpen(false)} className="h-6 w-6" aria-label="Close chat">
            <X className="h-3 w-3" />
          </Button>
        </CardHeader>
        <CardContent className="space-y-3 pb-4">
          <p className="text-sm text-muted-foreground">Please sign in to chat with Philip.</p>
          <Button
            className="w-full"
            onClick={() => {
              setIsOpen(false);
              onNavigate('login');
            }}
          >
            Sign in
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className={`${inFloatingStack ? 'pointer-events-auto relative w-96 min-h-0 shrink' : 'fixed left-3 right-3 bottom-3 sm:left-auto sm:right-4 sm:bottom-4 sm:w-96'} max-w-[calc(100vw-2rem)] h-[min(75dvh,32rem)] shadow-lg z-50 flex flex-col overflow-hidden`}>
      <CardHeader className="flex flex-row items-center justify-between py-3">
        <div className="flex items-center gap-2">
          {/* eslint-disable-next-line @next/next/no-img-element -- images are unoptimized by design (DEVELOPER_GUIDE.md) */}
          <img src="/philip-avatar.svg" alt="" aria-hidden="true" className="h-8 w-8 shrink-0" />
          <CardTitle className="text-base">{showHistory ? 'Past conversations' : 'Ask Philip'}</CardTitle>
        </div>
        <div className="flex items-center gap-1">
          {currentUser && (
            <Button
              variant="ghost"
              size="icon"
              onClick={showHistory ? () => setShowHistory(false) : handleShowHistory}
              className="h-6 w-6 text-muted-foreground hover:text-foreground"
              title={showHistory ? 'Back to the conversation' : 'Past conversations'}
              aria-label={showHistory ? 'Back to the conversation' : 'Past conversations'}
            >
              {showHistory ? <ArrowLeft className="h-3.5 w-3.5" /> : <History className="h-3.5 w-3.5" />}
            </Button>
          )}
          <Button
            variant="ghost"
            size="icon"
            onClick={() => void handleNewConversation()}
            disabled={historyBusy}
            className="h-6 w-6 text-muted-foreground hover:text-foreground"
            title="New conversation"
            aria-label="New conversation"
          >
            <SquarePen className="h-3.5 w-3.5" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            onClick={() => setIsOpen(false)}
            className="h-6 w-6"
            aria-label="Close chat"
          >
            <X className="h-4 w-4" />
          </Button>
        </div>
      </CardHeader>
      <CardContent className="flex-1 flex flex-col p-3 space-y-3 min-h-0">
        {historyError && (
          <p role="alert" className="text-xs text-destructive">{historyError}</p>
        )}
        {showHistory ? (
          <ScrollArea className="flex-1 overflow-y-auto">
            <div className="space-y-2 pr-2 pb-2">
              <p className="text-xs text-muted-foreground">
                Saved on the website and in the Philview app for 90 days. Open one to continue it.
              </p>
              {pastConversations === null ? (
                <p className="text-sm text-muted-foreground">Loading…</p>
              ) : pastConversations.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No past conversations yet. Start a new one with the pencil button and this one is kept here.
                </p>
              ) : (
                <ul className="divide-y divide-border border-y border-border">
                  {pastConversations.map((conversation) => (
                    <li key={conversation.id} className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => void handleOpenPastConversation(conversation.id)}
                        disabled={historyBusy}
                        className="flex-1 min-w-0 py-2 pr-1 text-left hover:bg-muted disabled:opacity-60"
                      >
                        <span className="block truncate text-sm text-foreground">{conversation.title}</span>
                        <span className="figure block text-xs text-muted-foreground">
                          {new Date(conversation.updatedAtMs).toLocaleString(undefined, {
                            dateStyle: 'medium',
                            timeStyle: 'short',
                          })}
                        </span>
                      </button>
                      <ConfirmDestructive
                        trigger={
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7 shrink-0 text-muted-foreground hover:text-foreground"
                            aria-label={`Delete conversation: ${conversation.title}`}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        }
                        title="Delete this conversation?"
                        description="This deletes it on the website and in the Philview app. It cannot be undone."
                        confirmLabel="Delete conversation"
                        onConfirm={() => handleDeletePastConversation(conversation.id)}
                      />
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </ScrollArea>
        ) : (
        <ScrollArea className="flex-1 overflow-y-auto">
          <div className="space-y-3 pr-2 pb-2" role="log" aria-live="polite" aria-label="Conversation with Philip">
            {isLoadingHistory && (
              <div className="flex justify-start">
                <div className="border bg-muted text-foreground rounded-control p-2 text-sm flex items-center gap-2">
                  <div className="h-3 w-3 rounded-full border-2 border-primary border-t-transparent animate-spin" />
                  Loading conversation…
                </div>
              </div>
            )}
            {messages.map((message) => message.status ? (
              <p
                key={message.id}
                role="status"
                className="flex items-start gap-1.5 px-1 text-xs text-muted-foreground"
              >
                <ArrowRight className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" />
                <span>{message.text}</span>
              </p>
            ) : (
              <div
                key={message.id}
                className={`flex ${message.isBot ? 'justify-start' : 'justify-end'}`}
              >
                <div
                  className={`min-w-0 max-w-[88%] rounded-control p-2 sm:max-w-[80%] ${
                    message.isBot
                      ? 'border bg-muted text-foreground'
                      : 'bg-primary text-primary-foreground'
                  }`}
                >
                  {message.isBot ? (
                    <PhilipReply text={message.text} startedAt={message.revealStartedAt} />
                  ) : message.imageUrl ? (
                    <img src={message.imageUrl} alt="Your photo" className="max-h-48 w-full object-cover" />
                  ) : (
                    <p className="whitespace-pre-line text-sm [overflow-wrap:anywhere]">{message.text}</p>
                  )}
                  {/* QA #19: the explanation is the visible sentence itself, not a tooltip --
                      a hover title never reaches a phone, and "Limited mode" said nothing. */}
                  {message.degraded && (
                    <p className="mt-1.5 text-xs text-muted-foreground">{PHILIP_BASIC_MODE_NOTICE}</p>
                  )}
                  {message.actionButton && (
                    <button
                      onClick={() => executeAction(message.actionButton!.action)}
                      className="mt-2 block text-xs font-semibold underline underline-offset-2 hover:opacity-75 text-left"
                    >
                      {message.actionButton.label} →
                    </button>
                  )}
                  {message.confirmationFor && pendingAction?.actionId === message.confirmationFor.actionId && (
                    <div className="mt-2 flex gap-2">
                      <Button size="sm" className="h-7 px-3 text-xs" onClick={handleConfirmYes}>
                        Confirm
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 px-3 text-xs"
                        onClick={handleConfirmNo}
                      >
                        Cancel
                      </Button>
                    </div>
                  )}
                </div>
              </div>
            ))}
            {isTyping && (
              <div className="flex justify-start">
                <div className="border bg-muted text-foreground rounded-control px-3 py-2.5 flex items-center gap-2">
                  <span className="flex items-center gap-1 shrink-0" aria-hidden="true">
                    <span className="h-2 w-2 rounded-full bg-current opacity-60 animate-bounce [animation-delay:0ms]" />
                    <span className="h-2 w-2 rounded-full bg-current opacity-60 animate-bounce [animation-delay:150ms]" />
                    <span className="h-2 w-2 rounded-full bg-current opacity-60 animate-bounce [animation-delay:300ms]" />
                  </span>
                  {thinkingSince !== null && <ThinkingLabel since={thinkingSince} />}
                </div>
              </div>
            )}
            <div ref={scrollAnchorRef} />
          </div>
        </ScrollArea>
        )}
        {!showHistory && (
        <div className="flex flex-col gap-2">
          {imagePreviewUrl && (
            <div className="relative w-16 h-16 shrink-0">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={imagePreviewUrl} alt="Selected" className="w-16 h-16 object-cover rounded border" />
              <button
                onClick={() => { setImageFile(null); if (imagePreviewUrl) URL.revokeObjectURL(imagePreviewUrl); setImagePreviewUrl(null); }}
                className="absolute -top-1 -right-1 bg-background border rounded-control p-0.5 hover:bg-muted"
                aria-label="Remove image"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          )}
          {/*
            C31: Philip's capability is otherwise invisible -- the customer faces an empty box and
            has to guess, so most of its 18 client actions are never found. Shown only while the
            input is empty and no image is staged, so these answer "what can I even ask?" and then
            get out of the way the moment someone starts typing. And only at the START of a
            conversation (Bench, 2026-10-02): once the customer has said anything they are gone
            until a new conversation, so they stop taking room from the chat itself.
          */}
          {!messages.some((m) => !m.isBot) && !inputText.trim() && !imageFile && (
            <div className="mb-2 flex flex-wrap gap-2">
              {CHAT_SUGGESTIONS.map((suggestion) => (
                <button
                  key={suggestion}
                  type="button"
                  // PASTE, never send. Asked for explicitly, and it is also the safer design:
                  // several of Philip's actions are side-effectful, so a chip that fired
                  // immediately would put one stray click between a customer and a real
                  // consequence. Pasting keeps their confirmation step intact.
                  onClick={() => setInputText(suggestion)}
                  className="rounded-control border border-border bg-card px-3 py-1 text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                >
                  {suggestion}
                </button>
              ))}
            </div>
          )}
          <div className="flex items-center gap-2">
            <FileInput
              bare
              accept="image/jpeg,image/png,image/webp"
              ref={fileInputRef}
              onChange={handleImageSelect}
            />
            <Button
              variant="ghost"
              size="icon"
              onClick={() => fileInputRef.current?.click()}
              className="shrink-0 h-8 w-8 text-muted-foreground hover:text-foreground"
              title="Upload an image to find similar properties"
              aria-label="Upload an image to find similar properties"
              ref={photoButtonRef}
              type="button"
            >
              <ImageIcon className="h-4 w-4" />
            </Button>
            {/* A box that grows to four lines and then scrolls: one line hid most of a long message. */}
            <Textarea
              rows={1}
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              onPaste={handlePaste}
              placeholder={imageFile ? 'Press send to search by image...' : 'Ask Philip a question'}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  handleSendMessage();
                }
              }}
              aria-label="Message Philip"
              aria-invalid={inputLimit.tooLong}
              aria-describedby={inputLimit.note ? 'philip-input-limit' : undefined}
              className="min-h-9 max-h-24 flex-1 overflow-y-auto py-1.5 [field-sizing:content]"
            />
            <Button
              onClick={handleSendMessage}
              disabled={inputLimit.tooLong}
              size="icon"
              aria-label="Send message"
              className="shrink-0 bg-primary hover:bg-primary/85"
            >
              <Send className="h-4 w-4" />
            </Button>
          </div>
          {inputLimit.note ? (
            <p id="philip-input-limit" role="status" className={`mt-1 text-right text-xs ${inputLimit.tooLong ? 'text-destructive' : 'text-muted-foreground'}`}>
              {inputLimit.note}
            </p>
          ) : null}
        </div>
        )}
      </CardContent>
    </Card>
  );
}
