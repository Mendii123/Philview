'use client';
import React from 'react';
import { isPlainLeftClick } from '@/lib/linkClick';

type NavLinkProps = Omit<React.ComponentProps<'a'>, 'href'> & {
  href: string;
  /** Runs instead of the browser's own navigation on a plain click. */
  onNavigate: () => void;
};

/**
 * An in-app page as a real link (Q90): crawlers and screen readers see a link, and a modified click
 * opens a new tab, while a plain click still goes through `onNavigate` (AppShell's `router.push`).
 * Use it inside `<Button asChild>` to keep the button look.
 *
 * It calls `preventDefault()`, so never put it under a Radix `SheetClose`: Radix skips its close
 * handler on a prevented event. Close a sheet from `onNavigate` instead.
 */
export function NavLink({ href, onNavigate, onClick, ...rest }: NavLinkProps) {
  return (
    <a
      href={href}
      {...rest}
      onClick={(e) => {
        onClick?.(e);
        if (e.defaultPrevented || !isPlainLeftClick(e)) return;
        e.preventDefault();
        onNavigate();
      }}
    />
  );
}
