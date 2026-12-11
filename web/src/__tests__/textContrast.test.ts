import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Q71's second half: **nothing pinned text contrast**, which is why four invisible-or-unreadable-text
 * defects shipped on 2026-09-17 -- a white close glyph on a white disc, a property name at 1.2:1, a
 * price at 1.7:1 and a KPI at 1.9:1 in light mode. Every one of them passed `tsc`, lint and the whole
 * suite, because no check in this repo resolved a colour.
 *
 * This resolves the design tokens out of `globals.css` and asserts the foreground/background pairs
 * actually meet WCAG AA. It cannot catch a hardcoded `text-white` in a component -- only a real
 * browser can -- but it pins the layer the whole palette is built on, and it is what would have made
 * the four defects above a failing test rather than a QA sweep finding.
 *
 * **Thresholds are the WCAG AA numbers, not a house style:** 4.5:1 for normal text, 3:1 for a UI
 * component boundary (which is the rule `--input` was raised to meet on 2026-09-14).
 */

const GLOBALS = join(process.cwd(), 'src', 'app', 'globals.css');
const css = readFileSync(GLOBALS, 'utf8');

/** Pulls one top-level rule block out by selector, brace-counting rather than regexing to the first `}`. */
function ruleBlock(selector: string): string {
  const start = css.indexOf(`${selector} {`);
  if (start === -1) throw new Error(`no ${selector} block in globals.css`);
  let depth = 0;
  for (let i = start; i < css.length; i += 1) {
    if (css[i] === '{') depth += 1;
    else if (css[i] === '}') {
      depth -= 1;
      if (depth === 0) return css.slice(start, i + 1);
    }
  }
  throw new Error(`unterminated ${selector} block`);
}

function tokens(block: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of block.matchAll(/--([a-z0-9-]+):\s*([^;]+);/g)) out[m[1]] = m[2].trim();
  return out;
}

function luminance(hex: string): number {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  const channel = (v: number) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  const [r, g, b] = [0, 2, 4].map((i) => channel(parseInt(full.slice(i, i + 2), 16) / 255));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const THEMES = { light: tokens(ruleBlock(':root')), dark: tokens(ruleBlock('.dark')) };

/** Foreground-on-background pairs that carry real text. */
const TEXT_PAIRS: Array<[string, string]> = [
  ['foreground', 'background'],
  ['foreground', 'card'],
  ['card-foreground', 'card'],
  ['popover-foreground', 'popover'],
  ['muted-foreground', 'card'],
  ['muted-foreground', 'background'],
  ['muted-foreground', 'muted'],
  ['primary-foreground', 'primary'],
  ['secondary-foreground', 'secondary'],
  ['accent-foreground', 'accent'],
  ['annotation-foreground', 'annotation'],
  ['destructive-foreground', 'destructive'],
  // `--destructive` is used BOTH ways, and these two pairs are why. It is a surface behind a label
  // on the destructive button, and a TEXT colour via ~16 `text-destructive` sites -- FieldLabel's
  // required-field asterisk, alert.tsx, five dashboards. Only the surface pair was listed here
  // until 2026-09-22, and the absence let a fix for the surface ship a REGRESSION in the text:
  // darkening dark's orange from #f0875a to #cc4a13 cleared white-on-it (2.52 -> 4.61) while
  // taking text-on-card from 4.52 to 2.47. A browser caught it; this suite had no pair to fail on.
  ['destructive', 'card'],
  ['destructive', 'background'],
  // Gold as TEXT (eyebrows, step labels). `--annotation` itself is a mark colour -- #F4C542 on white
  // is ~1.6:1, and the 2026-09-26 UI audit found it failing axe on every public page and every staff
  // chart eyebrow. Text takes `--annotation-ink`; the mark (the 3 px rule, the swatch) keeps gold.
  ['annotation-ink', 'card'],
  ['annotation-ink', 'background'],
  // Brand blue as TEXT (Q87 H5). `--primary` is a button surface: dark's value is locked at 4.63:1
  // under a white label, which made every `text-primary` price 2.46:1 on the dark card. Nothing here
  // listed primary as a foreground, so no pair could fail. Text takes `--primary-ink`.
  ['primary-ink', 'card'],
  ['primary-ink', 'background'],
  ['primary-ink', 'muted'],
];

/**
 * Pairs that do NOT meet AA today. **Empty since 2026-09-22 -- all three recorded failures are
 * FIXED**, and the list is kept (rather than deleted) because the assertion at the bottom is what
 * stops a future failure hiding by being quietly added here.
 *
 * What the three were, and what each cost to clear:
 *
 * - `light:destructive` -- white on `#E67E22` was **2.85:1**. Now `#C2410C`, **5.18:1**. The button
 *   was never the main win: `text-destructive` has ~16 consumers (`FieldLabel`'s required-field
 *   mark, `alert.tsx`, five dashboards), and every one of them was rendering at 2.85:1 **as text on
 *   white**. That is the same number, because the pair is symmetric -- which is why this one fix
 *   moves far more of the app than the destructive button alone.
 * - `dark:destructive` -- white on `#f0875a` was **2.52:1**. Fixed by changing the FOREGROUND to
 *   navy (**5.54:1**), not the background. Darkening the orange to `#cc4a13` was tried first, and a
 *   browser showed it dropping `text-destructive` on the card from 4.52:1 to **2.47:1** -- trading a
 *   passing pair for a failing one, on the token's more common use. See the two new TEXT_PAIRS.
 * - `dark:primary` -- white on `#4a7fc1` was **4.12:1**. Now `#4076BC`, **4.63:1**.
 *
 * `ui/button.tsx` also hardcoded `text-white` instead of reading `--destructive-foreground`, so the
 * token was NOT authoritative and changing it alone would not have fixed the button. Fixed in the
 * same pass, along with `dark:bg-destructive/60` -- see the dark-mode trade-off test below.
 */
const KNOWN_BELOW_AA = new Set<string>([]);

const AA_TEXT = 4.5;
const AA_UI = 3;

describe('design tokens meet WCAG AA (Q71)', () => {
  it('control: the ratio maths is right, so a green run means something', () => {
    // Without this the assertions below pass just as happily on a broken formula.
    expect(contrast('#ffffff', '#000000')).toBeCloseTo(21, 1);
    expect(contrast('#ffffff', '#ffffff')).toBeCloseTo(1, 5);
    // The real defect this suite exists for: 1.2:1 text is a fail, and the maths must say so.
    expect(contrast('#ffffff', '#f5f5f5')).toBeLessThan(AA_TEXT);
  });

  it('control: both theme blocks actually parsed, rather than silently yielding nothing', () => {
    expect(Object.keys(THEMES.light).length).toBeGreaterThan(20);
    expect(Object.keys(THEMES.dark).length).toBeGreaterThan(20);
    expect(THEMES.light.background).toBe('#ffffff');
  });

  for (const [themeName, theme] of Object.entries(THEMES)) {
    for (const [fg, bg] of TEXT_PAIRS) {
      const label = `${themeName}:${fg}/${bg}`;
      const expected = KNOWN_BELOW_AA.has(label) ? 'is a KNOWN failure' : `meets ${AA_TEXT}:1`;

      it(`${label} ${expected}`, () => {
        const f = theme[fg];
        const b = theme[bg];
        expect(f, `${fg} missing from ${themeName}`).toBeDefined();
        expect(b, `${bg} missing from ${themeName}`).toBeDefined();
        // A token that stops being a literal hex would otherwise make this pass by not running.
        expect(f.startsWith('#'), `${fg} is no longer a hex literal (${f})`).toBe(true);
        expect(b.startsWith('#'), `${bg} is no longer a hex literal (${b})`).toBe(true);

        const ratio = contrast(f, b);
        if (KNOWN_BELOW_AA.has(label)) {
          // Pinned against getting worse; the upper bound is what still calls it a failure.
          expect(ratio).toBeGreaterThan(2.4);
          expect(ratio).toBeLessThan(AA_TEXT);
        } else {
          expect(ratio, `${label} is ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(AA_TEXT);
        }
      });
    }
  }

  it('gold text on the cream marketing surface meets AA (light; dark maps the surface to --background)', () => {
    const ink = THEMES.light['annotation-ink'];
    expect(ink, 'annotation-ink missing from :root').toBeDefined();
    expect(contrast(ink, THEMES.light['surface-marketing'])).toBeGreaterThanOrEqual(AA_TEXT);
  });

  it('no component paints TEXT in the mark-only gold (text-annotation without -ink/-foreground)', () => {
    const walk = (dir: string): string[] =>
      readdirSync(dir).flatMap((f) => {
        const full = join(dir, f);
        return statSync(full).isDirectory() ? walk(full) : full.endsWith('.tsx') ? [full] : [];
      });
    const BAD = /\btext-annotation(?![-\w])/;
    expect(BAD.test('className="text-annotation uppercase"'), 'control').toBe(true);
    expect(BAD.test('className="text-annotation-ink"'), 'control').toBe(false);
    const offenders = walk(join(process.cwd(), 'src')).filter((f) => BAD.test(readFileSync(f, 'utf8')));
    expect(offenders).toEqual([]);
  });

  it('no component paints TEXT in the button-surface blue (text-primary without -ink/-foreground)', () => {
    const walk = (dir: string): string[] =>
      readdirSync(dir).flatMap((f) => {
        const full = join(dir, f);
        if (statSync(full).isDirectory()) return f === '__tests__' ? [] : walk(full);
        return /\.(tsx|ts|css)$/.test(full) ? [full] : [];
      });
    const BAD = /\btext-primary(?![-\w])/;
    expect(BAD.test('className="figure text-primary"'), 'control').toBe(true);
    expect(BAD.test('className="hover:text-primary/80"'), 'control').toBe(true);
    expect(BAD.test('className="text-primary-ink text-primary-foreground"'), 'control').toBe(false);
    const offenders = walk(join(process.cwd(), 'src')).filter((f) => BAD.test(readFileSync(f, 'utf8')));
    expect(offenders).toEqual([]);
    // The dark value is the point: as text it must clear AA where the surface token cannot.
    expect(contrast(THEMES.dark.primary, THEMES.dark.card)).toBeLessThan(AA_TEXT);
    expect(contrast(THEMES.dark['primary-ink'], THEMES.dark.accent)).toBeGreaterThanOrEqual(AA_TEXT);
  });

  it('the known-failure list is EMPTY -- every recorded pair now meets AA', () => {
    // The point of the list is that it cannot grow quietly. Adding a pair here is a deliberate act
    // that has to change this assertion too.
    expect([...KNOWN_BELOW_AA].sort()).toEqual([]);
  });

  /**
   * **A destructive token must work in BOTH directions, and the two themes solve it differently.**
   *
   * Light's `--destructive` is dark (`#C2410C`), so its label is white and it reads as text on the
   * white page. Dark's is light (`#f0875a`), so its label must be NAVY -- the same shape
   * `--secondary` and `--annotation` already use for gold, and the mirror of the `--accent-foreground`
   * navy-to-white flip recorded in DEVELOPER_GUIDE.md.
   *
   * **The trap is that darkening dark's orange looks like the fix and is not.** It buys
   * white-on-destructive and sells text-on-card, which is the pair with ~16 consumers.
   */
  it('each theme pairs destructive with a foreground of the opposite weight', () => {
    // Light: dark surface, light label. Dark: light surface, dark label. If a future edit makes
    // both themes use a white label again, dark's text sites are what silently break.
    expect(contrast(THEMES.light.destructive, '#ffffff')).toBeGreaterThanOrEqual(AA_TEXT);
    expect(THEMES.dark['destructive-foreground']).not.toBe('#ffffff');
    expect(contrast(THEMES.dark.destructive, THEMES.dark['destructive-foreground'])).toBeGreaterThanOrEqual(AA_TEXT);
  });

  it('the destructive button reads the token rather than hardcoding a colour', () => {
    // The token is only authoritative if the component actually uses it. `text-white` here is what
    // made the original defect survivable: darkening --destructive alone would not have moved the
    // button, and `dark:bg-destructive/60` repainted it at 1.59:1 against the card.
    const button = readFileSync(join(process.cwd(), 'src', 'components', 'ui', 'button.tsx'), 'utf8');
    const destructiveVariant = button.slice(button.indexOf('destructive:'), button.indexOf('outline:'));
    expect(destructiveVariant).toContain('text-destructive-foreground');
    expect(destructiveVariant).not.toContain('text-white');
    expect(destructiveVariant).not.toContain('dark:bg-destructive/60');
  });

  it('a text input boundary is distinguishable from a divider (the 2026-09-14 fix)', () => {
    // --input was raised from the divider grey to #75808F precisely because a field boundary is a
    // UI component and owes 3:1, where a divider does not. This pins the reason, not just the hex.
    expect(contrast(THEMES.light.input, THEMES.light.background)).toBeGreaterThanOrEqual(AA_UI);
    expect(THEMES.light.input).not.toBe(THEMES.light.border);
  });
});
