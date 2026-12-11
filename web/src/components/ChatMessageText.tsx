'use client';

import * as React from 'react';
import { parseChatText, type ChatSpan } from '@/lib/chatFormat';

/** One chat bubble's text, laid out from `parseChatText` (src/lib/chatFormat.ts). React escapes every span. */
export function ChatMessageText({ text }: { text: string }) {
  const blocks = React.useMemo(() => parseChatText(text), [text]);
  return (
    <div className="space-y-1.5 text-sm [overflow-wrap:anywhere]">
      {blocks.map((block, i) => {
        if (block.kind === 'paragraph') {
          return (
            <p key={i}>
              {block.lines.map((line, j) => (
                <React.Fragment key={j}>
                  {j > 0 && <br />}
                  <Spans spans={line} />
                </React.Fragment>
              ))}
            </p>
          );
        }
        const items = block.items.map((item, j) => (
          <li key={j}>
            <Spans spans={item} />
          </li>
        ));
        return block.kind === 'bullets' ? (
          <ul key={i} className="list-disc space-y-0.5 pl-5">
            {items}
          </ul>
        ) : (
          <ol key={i} start={block.start} className="list-decimal space-y-0.5 pl-5">
            {items}
          </ol>
        );
      })}
    </div>
  );
}

function Spans({ spans }: { spans: ChatSpan[] }) {
  return (
    <>
      {spans.map((span, k) => (span.bold ? <strong key={k} className="font-semibold">{span.text}</strong> : <React.Fragment key={k}>{span.text}</React.Fragment>))}
    </>
  );
}
