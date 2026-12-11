'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { ChatMessageText } from './ChatMessageText';
import { revealedText, wordEnds } from '@/lib/wordReveal';

/** Only the presentation changes. History and action execution always receive the complete reply. */
export function PhilipReply({ text, startedAt }: { text: string; startedAt?: number }) {
  const element = useRef<HTMLDivElement>(null);
  const ends = useMemo(() => wordEnds(text), [text]);
  const [now, setNow] = useState(() => Date.now());
  const [skip, setSkip] = useState(false);
  useEffect(() => {
    if (!startedAt) return;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const change = () => { if (motion.matches) setSkip(true); };
    change();
    motion.addEventListener('change', change);
    const timer = setInterval(() => {
      const time = Date.now();
      setNow(time);
      if (revealedText(text, ends, time - startedAt) === text) clearInterval(timer);
    }, 30);
    return () => { clearInterval(timer); motion.removeEventListener('change', change); };
  }, [startedAt, text, ends]);
  const visible = !startedAt || skip ? text : revealedText(text, ends, now - startedAt);
  useEffect(() => {
    const viewport = element.current?.closest('[data-slot="scroll-area-viewport"]');
    if (viewport && viewport.scrollHeight - viewport.clientHeight - viewport.scrollTop <= 72) {
      viewport.scrollTop = viewport.scrollHeight;
    }
  }, [visible]);
  return <>
    {/* The log announces the complete text once, rather than every animation frame. */}
    <div ref={element} aria-hidden="true" data-philip-reply-text=""><ChatMessageText text={visible} /></div>
    <span className="sr-only">{text}</span>
    {visible !== text && <button type="button" className="mt-1 text-xs underline underline-offset-2" onClick={() => setSkip(true)}>Show full reply</button>}
  </>;
}
