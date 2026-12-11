import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (file: string) => readFileSync(join(process.cwd(), file), 'utf8');

describe('Android sign-in Turnstile page', () => {
  it('uses the site key production uses, which nothing else links', () => {
    const key = read('apphosting.yaml').match(/NEXT_PUBLIC_TURNSTILE_SITE_KEY\s+value: "([^"]+)"/)?.[1];
    expect(key).toBeTruthy();
    expect(read('public/turnstile-mobile.html')).toContain(`sitekey: '${key}'`);
  });

  it('sends only the two actions the app verifies', () => {
    expect(read('public/turnstile-mobile.html')).toContain("action === 'signup' ? 'signup' : 'signin'");
  });
});
