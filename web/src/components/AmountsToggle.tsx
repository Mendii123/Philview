'use client';

import React from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { Button } from './ui/button';
import { toggleAmountsShown, useAmountsShown } from '@/lib/moneyVisibility';

/** The header's eye button: shows or hides every amount on the signed-in pages (`moneyVisibility.ts`). */
export function AmountsToggle() {
  const shown = useAmountsShown();
  const label = shown ? 'Hide amounts' : 'Show amounts';
  return (
    <Button variant="ghost" size="icon" onClick={toggleAmountsShown} aria-label={label} aria-pressed={shown} title={label}>
      {shown ? <EyeOff className="h-5 w-5" aria-hidden="true" /> : <Eye className="h-5 w-5" aria-hidden="true" />}
    </Button>
  );
}
