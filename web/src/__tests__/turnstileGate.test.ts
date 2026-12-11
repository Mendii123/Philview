import { describe, expect, it } from 'vitest';
import { turnstileBlock } from '@/lib/turnstileGate';

describe('turnstileBlock', () => {
  it('asks for the tick while the widget is up with no token', () => {
    expect(turnstileBlock('ready', '')).toBe('Please complete the security check.');
  });

  it('waits while the widget is still loading', () => {
    expect(turnstileBlock('loading', '')).toBe('The security check is still loading. Please try again in a moment.');
  });

  it('only lets a ready widget with a nonblank token through', () => {
    expect(turnstileBlock('ready', 'token')).toBeNull();
    expect(turnstileBlock('loading', 'token')).not.toBeNull();
    expect(turnstileBlock('ready', '  ')).not.toBeNull();
  });

  it('blocks an attempt when the widget failed, including a stale token', () => {
    expect(turnstileBlock('failed', '')).not.toBeNull();
    expect(turnstileBlock('failed', 'old-token')).not.toBeNull();
  });
});
