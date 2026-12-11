'use client';
import React from 'react';
import { CheckCircle2 } from 'lucide-react';
import { PASSWORD_RULES } from '@/lib/passwordPolicy';

/**
 * The live password checklist. `showWhenEmpty` (sign-up, team QA 2026-10-27) shows the rules before
 * anything is typed, so they are read before a submit fails; Android's sign-up does the same.
 */
export function PasswordRequirements({ password, showWhenEmpty = false }: { password: string; showWhenEmpty?: boolean }) {
  if (!password && !showWhenEmpty) return null;
  return (
    <ul className="mt-1.5 space-y-1 text-xs text-muted-foreground">
      {PASSWORD_RULES.map((rule) => {
        const met = rule.test(password);
        return (
          <li key={rule.id} className={`flex items-center gap-1.5 ${met ? 'text-emerald-600 dark:text-emerald-400' : ''}`}>
            {met
              ? <CheckCircle2 className="h-3 w-3 shrink-0" />
              : <span className="h-3 w-3 shrink-0 flex items-center justify-center">·</span>}
            {rule.label}
          </li>
        );
      })}
    </ul>
  );
}
