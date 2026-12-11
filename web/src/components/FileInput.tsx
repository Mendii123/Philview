'use client';

import * as React from 'react';
import { Upload } from 'lucide-react';
import { buttonVariants } from './ui/button';
import { cn } from './ui/utils';
import { uploadHintFor } from '@/lib/uploadLimits';

/**
 * The one file picker. The browser's own `<input type="file">` renders "Choose File / No file chosen"
 * in the platform's style -- the last unstyled control on the accountant's property form (2026-09-26
 * UI audit) -- and it cannot be themed for dark mode.
 *
 * This keeps a REAL `<input type="file">` (visually hidden, still focusable, still the element the
 * caller's `onChange` receives), so every existing handler -- including the ones that reset
 * `e.target.value = ''` after rejecting a file, and the `key` remounts that clear a form -- works
 * unchanged. The visible part is a square outline button (the input's `<label>`) and a live summary
 * of what is selected.
 *
 * `bare` renders only the hidden input for callers that already own a labelled trigger (the chat
 * widget's image-search button), so the "no file input outside FileInput" test holds everywhere.
 */
type FileInputProps = Omit<React.ComponentProps<'input'>, 'type'> & {
  buttonLabel?: string;
  hint?: React.ReactNode;
  bare?: boolean;
  /** A draft can remove a picked file without reopening the native chooser. */
  selectedFiles?: readonly File[];
};

function summarise(files: FileList | readonly File[] | null): string {
  if (!files || files.length === 0) return 'No file selected';
  if (files.length === 1) return files[0].name;
  return `${files.length} files selected`;
}

export const FileInput = React.forwardRef<HTMLInputElement, FileInputProps>(function FileInput(
  { buttonLabel = 'Choose file', hint, bare = false, className, id, onChange, disabled, selectedFiles, ...inputProps },
  ref,
) {
  const generatedId = React.useId();
  const inputId = id ?? generatedId;
  const [summary, setSummary] = React.useState('No file selected');
  const shownHint = hint ?? uploadHintFor(inputProps.accept);

  if (bare) {
    return <input ref={ref} id={id} type="file" hidden onChange={onChange} disabled={disabled} {...inputProps} />;
  }

  return (
    <div className={cn('space-y-1', className)}>
      <div className="flex min-w-0 items-center gap-3">
        <input
          ref={ref}
          id={inputId}
          type="file"
          className="peer sr-only"
          disabled={disabled}
          onChange={(event) => {
            onChange?.(event);
            // Read AFTER the caller's handler: a rejected file is cleared there (`value = ''`).
            setSummary(summarise(event.target.files));
          }}
          {...inputProps}
        />
        <label
          htmlFor={inputId}
          className={cn(
            buttonVariants({ variant: 'outline', size: 'sm' }),
            'cursor-pointer peer-focus-visible:ring-[3px] peer-focus-visible:ring-ring/50',
            disabled && 'pointer-events-none opacity-50',
          )}
        >
          <Upload aria-hidden="true" />
          {buttonLabel}
        </label>
        <span className="min-w-0 truncate text-sm text-muted-foreground" aria-live="polite">
          {selectedFiles ? summarise(selectedFiles) : summary}
        </span>
      </div>
      {shownHint ? <p className="text-xs text-muted-foreground">{shownHint}</p> : null}
    </div>
  );
});
