'use client';

import React from 'react';
import { Input } from './ui/input';
import { STAFF_EMAIL_LOCAL_PART_INPUT_MAX, STAFF_EMAIL_SUFFIX } from '@/lib/staffEmail';

interface StaffEmailInputProps {
  id: string;
  /** Only the part before the `@`; the caller builds the address with `buildStaffEmail()`. */
  value: string;
  onChange: (localPart: string) => void;
  placeholder?: string;
}

/**
 * QA #4: the email field on both staff-creation forms. The creator types the part before the `@`
 * and the domain sits beside it as fixed text, so a staff address cannot be typed onto another
 * domain by accident. The suffix is part of the field's accessible description, so a screen reader
 * announces it with the field.
 */
export function StaffEmailInput({ id, value, onChange, placeholder }: StaffEmailInputProps) {
  const suffixId = `${id}-domain`;
  return (
    <div className="flex">
      <Input
        id={id}
        type="text"
        inputMode="email"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        autoComplete="off"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        maxLength={STAFF_EMAIL_LOCAL_PART_INPUT_MAX}
        aria-describedby={suffixId}
        className="min-w-0 flex-1"
      />
      <span
        id={suffixId}
        // Three sides, not `border border-l-0`: the hand-written `.border` rule-width override and
        // Tailwind's `border-l-0` tie on specificity, so which one wins would be source order. No
        // fixed height: it stretches to the input's, which grows to 44px on a touch screen.
        className="inline-flex shrink-0 items-center border-y border-r border-input bg-muted px-3 text-sm text-muted-foreground"
      >
        {STAFF_EMAIL_SUFFIX}
      </span>
    </div>
  );
}
