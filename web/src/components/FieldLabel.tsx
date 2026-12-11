'use client';

import * as React from 'react';
import { Label } from './ui/label';

/**
 * A field label that says whether the field is required, and reddens its marker once the field has
 * been left empty on a submit attempt.
 *
 * **The asterisk is always rendered, and the colour only ever EMPHASISES it.** That ordering is the
 * accessibility requirement and it is easy to get backwards: if the asterisk appeared only when
 * invalid, "required" would be information carried by a state change, and if the asterisk were the
 * same colour as the text until it went red, "which field do I still owe?" would depend on colour
 * alone. Both fail the rule this design system already applies to status — *meaning never depends on
 * the picture alone* — and colour-blind or high-contrast users get the worst of it.
 *
 * A screen reader hears "(required)" from the `sr-only` span rather than the character `*`, which
 * several readers announce as "star" or skip entirely. Pair this with `aria-invalid` and
 * `aria-describedby` on the control itself; `describedById` is returned for that purpose.
 */
export function FieldLabel({
  htmlFor,
  children,
  required = false,
  invalid = false,
  className = '',
}: {
  htmlFor: string;
  children: React.ReactNode;
  /** Marks the field required. Renders the asterisk and the screen-reader text. */
  required?: boolean;
  /** True once a submit attempt found this required field empty. Reddens the asterisk only. */
  invalid?: boolean;
  className?: string;
}) {
  return (
    <Label htmlFor={htmlFor} className={className}>
      {children}
      {required ? (
        <>
          <span
            aria-hidden="true"
            className={invalid ? 'ml-0.5 font-semibold text-destructive' : 'ml-0.5 text-muted-foreground'}
          >
            *
          </span>
          <span className="sr-only"> (required)</span>
        </>
      ) : null}
    </Label>
  );
}

/**
 * The sentence shown under an empty required field. Returns null when there is nothing to say, so
 * a caller can render it unconditionally.
 *
 * **It is a `role="alert"` live region**: the message appears in response to the user pressing
 * Submit, which is exactly the case where a screen reader user is otherwise told nothing at all.
 */
export function FieldError({ id, message }: { id: string; message?: string | null }) {
  if (!message) return null;
  return (
    <p id={id} role="alert" className="mt-1 text-xs text-destructive">
      {message}
    </p>
  );
}
