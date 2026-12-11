'use client';

import { CharCount } from '@/components/CharCount';
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Button } from './ui/button';
import { Textarea } from './ui/textarea';
import { formatDateTime } from '@/lib/dateFormat';
import { auth } from '@/lib/firebaseClient';
import {
  REPLY_MAX_LENGTH,
  canFollowUp,
  canReply,
  sendCustomerReply,
  sendInquiryFollowUp,
  sendStaffAppointmentReply,
  subscribeToThread,
  subscribeToThreadState,
  type ThreadAuthor,
  type ThreadKind,
  type ThreadMessage,
  type ThreadState,
} from '@/lib/replyThreads';

type ThreadRecord = { id: string; userId?: string; clientName?: string; propertyName?: string; department?: string; status?: string };

/** Live turn state of one inquiry or appointment, for a staff dialog that has its own reply box. */
export function useThreadState(kind: ThreadKind, id: string | null | undefined): ThreadState {
  const [state, setState] = useState<ThreadState>({});
  useEffect(() => (id ? subscribeToThreadState(kind, id, setState) : undefined), [kind, id]);
  return state;
}

/**
 * The reply thread under an inquiry or an appointment (team QA 2026-10-25): every message, oldest
 * first, and, when it is the viewer's turn, a reply box. Otherwise it says who it is waiting for. A
 * customer's open inquiry that waits on staff also gets a once-a-day "Follow up".
 *
 * `replyBox: false` shows the thread only (a staff inquiry dialog already has its Send Response).
 */
export function ReplyThread({
  kind,
  record,
  viewer,
  author,
  replyBox = true,
  legacyResponse,
}: {
  kind: ThreadKind;
  record: ThreadRecord;
  viewer: ThreadAuthor;
  /** Who is writing; defaults to the signed-in user, named "Philstar team" for staff. */
  author?: { id: string; name: string };
  replyBox?: boolean;
  /** An inquiry answered before the history existed has only its `response` field: shown as staff's. */
  legacyResponse?: string;
}) {
  const [stored, setMessages] = useState<ThreadMessage[]>([]);
  const messages: ThreadMessage[] =
    stored.length === 0 && legacyResponse ? [{ id: 'legacy', message: legacyResponse, author: 'staff' }] : stored;
  const state = useThreadState(kind, record.id);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => subscribeToThread(kind, record.id, setMessages), [kind, record.id]);
  // A conversation reads oldest to newest, so keep its newest reply in view (post-defense 2026-11-09:
  // a new reply sat below the fold of the scroll box and read as "new data at the bottom").
  const scrollBoxRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const box = scrollBoxRef.current;
    if (box) box.scrollTop = box.scrollHeight;
  }, [messages.length]);

  const myTurn = canReply(kind, viewer, state.nextReplyBy);
  const other = viewer === 'client' ? 'our team' : 'the customer';
  const label = (m: ThreadMessage) =>
    m.author === viewer ? 'You' : m.author === 'client' ? record.clientName || 'Customer' : m.authorName || 'Philstar team';

  const send = async () => {
    setBusy(true);
    try {
      const current = { ...record, status: state.status ?? record.status };
      const writer = author ?? { id: auth.currentUser?.uid ?? '', name: viewer === 'staff' ? 'Philstar team' : record.clientName ?? '' };
      if (viewer === 'client') await sendCustomerReply(kind, current, draft, writer);
      else await sendStaffAppointmentReply(current, draft, writer);
      setDraft('');
      toast.success('Reply sent.');
    } catch (error) {
      console.error('[ReplyThread] reply failed', error);
      toast.error("Couldn't send your reply. Refresh and try again.");
    } finally {
      setBusy(false);
    }
  };

  const followUp = async () => {
    setBusy(true);
    try {
      await sendInquiryFollowUp(record);
      toast.success('Follow-up sent. Our team has been reminded.');
    } catch (error) {
      console.error('[ReplyThread] follow-up failed', error);
      toast.error("Couldn't send the follow-up. You can follow up once a day.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-2">
      {messages.length > 0 ? (
        <>
          <p className="text-sm font-medium">Replies</p>
          {/* A scrolling box has to be reachable by keyboard (axe scrollable-region-focusable). */}
          <div ref={scrollBoxRef} tabIndex={0} role="group" aria-label="Replies" className="max-h-64 space-y-3 overflow-y-auto rounded-control border p-3">
            {messages.map((m) => (
              <div key={m.id} className="text-sm">
                <p className="text-xs text-muted-foreground">
                  <span className="font-medium text-foreground">{label(m)}</span>
                  {m.createdAt ? <span className="figure"> · {formatDateTime(m.createdAt)}</span> : null}
                </p>
                <p className="whitespace-pre-wrap">{m.message}</p>
              </div>
            ))}
          </div>
        </>
      ) : null}

      {state.followUpAt && viewer === 'staff' ? (
        <p className="text-xs text-muted-foreground">
          The customer followed up on <span className="figure">{formatDateTime(state.followUpAt)}</span>.
        </p>
      ) : null}

      {replyBox && myTurn ? (
        <div className="space-y-2">
          <Textarea
            aria-label="Your reply"
            value={draft}
            maxLength={REPLY_MAX_LENGTH}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={viewer === 'client' ? 'Write a reply to our team' : 'Write a reply to the customer'}
            rows={3}
          />
          <CharCount value={draft} max={REPLY_MAX_LENGTH} />
          <Button size="sm" onClick={() => void send()} disabled={busy || !draft.trim()}>
            {busy ? 'Sending...' : 'Send reply'}
          </Button>
        </div>
      ) : null}
      {replyBox && !myTurn ? (
        <p className="text-xs text-muted-foreground">Waiting for {other} to reply. You can reply again after that.</p>
      ) : null}

      {kind === 'inquiries' && viewer === 'client' && canFollowUp(state) ? (
        <Button size="sm" variant="outline" onClick={() => void followUp()} disabled={busy}>
          Follow up
        </Button>
      ) : null}
      {kind === 'inquiries' && viewer === 'client' && !canFollowUp(state) && state.followUpAt && state.status !== 'Resolved' ? (
        <p className="text-xs text-muted-foreground">
          You followed up on <span className="figure">{formatDateTime(state.followUpAt)}</span>. You can follow up again a day later.
        </p>
      ) : null}
    </div>
  );
}
