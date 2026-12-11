import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Pins the `figure` utility — the survey direction's mono-figure rule — against the thing it
 * is actually for: **having callers.**
 *
 * ## Why a test for a font
 *
 * `--font-mono` was added to `globals.css` with the IBM Plex swap on 2026-09-14 and then had
 * **zero authored callers for a day**. The tabular figures are the *stated reason* the type
 * pairing was chosen — Malolos Heights is sold by block, lot, area and peso rate, and those
 * columns are meant to line up like a subdivision plan's own schedule — so the token existing
 * while nothing used it meant the redesign's most load-bearing decision rendered nowhere, on a
 * site that otherwise looked like the change had shipped. Nothing failed. That is the failure
 * mode this test exists for, and it is the same "failure wearing a success costume" shape the
 * typecheck note in `DEVELOPER_GUIDE.md` warns about.
 *
 * It deliberately does **not** assert a count of call sites or name particular files. Pinning
 * either would make every ordinary UI edit a test edit, and the invariant is not "these eight
 * places" — it is "this is wired to something real."
 *
 * ## The comment-stripping control, and why it is not optional here
 *
 * Twice on 2026-09-14 a new source scanner in this repo failed on documentation written by the
 * very fix it was guarding. This scanner is squarely in that trap: the word "figure" appears
 * many times in the prose explaining the utility, including in the files it scans, so a naive
 * substring search would report healthy callers made entirely of comments. `stripComments()`
 * below removes block and line comments before anything is counted, and the first test proves
 * the stripper works on a fixture that would otherwise pass — without that control, a broken
 * stripper and a healthy codebase are indistinguishable from the outside.
 */

const cssSource = readFileSync(join(process.cwd(), 'src', 'app', 'globals.css'), 'utf8');

/**
 * Removes `/* ... *\/` and `// ...` from a source string.
 *
 * Not a parser: it does not know about comment markers inside string literals, which is
 * acceptable here because it only ever over-strips, and over-stripping can only make this test
 * report *fewer* callers — i.e. fail loudly — never more.
 */
const stripComments = (source: string): string =>
  source.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\/\/[^\n]*/g, ' ');

/** Every `.tsx` under `src/`, excluding this suite's own directory. */
const collectTsxFiles = (dir: string, found: string[] = []): string[] => {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      if (entry === '__tests__') continue;
      collectTsxFiles(full, found);
    } else if (entry.endsWith('.tsx')) {
      found.push(full);
    }
  }
  return found;
};

/**
 * Counts uses of an exact class name inside a `className`, after comments are gone.
 *
 * The boundaries matter in both directions: looking for `figure` must not match `figures` or
 * `figure-col`, and looking for the bare `shadow` must not match `shadow-sm` — which is the
 * entire point of the shadow test below, since one of those two is themeable and the other
 * is not.
 */
const countClassUses = (source: string, className: string): number => {
  const code = stripComments(source);
  const pattern = new RegExp(`(^|[\\s\`{])${className}($|[\\s\`}])`);
  let count = 0;
  for (const attr of code.matchAll(/className=(?:"([^"]*)"|\{`([^`]*)`\})/g)) {
    const value = attr[1] ?? attr[2] ?? '';
    if (pattern.test(value)) count += 1;
  }
  return count;
};

const countFigureCallSites = (source: string): number => countClassUses(source, 'figure');

describe('the comment stripper (control)', () => {
  it('finds a real call site', () => {
    expect(countFigureCallSites('<p className="figure font-bold">x</p>')).toBe(1);
  });

  it('does NOT count one that only exists inside a comment', () => {
    const fixture = `
      /* The figure utility: apply className="figure" to any number a person reads as data. */
      // className="figure" would go here
      <p className="font-bold">x</p>
    `;
    expect(countFigureCallSites(fixture)).toBe(0);
  });

  it('does not match a longer class that merely starts with the same letters', () => {
    expect(countFigureCallSites('<p className="figures figure-col">x</p>')).toBe(0);
  });

  it('distinguishes the bare `shadow` from `shadow-sm` (the whole point of that test)', () => {
    expect(countClassUses('<p className="p-2 shadow">x</p>', 'shadow')).toBe(1);
    expect(countClassUses('<p className="p-2 shadow-sm shadow-lg">x</p>', 'shadow')).toBe(0);
  });
});

describe('the figure utility', () => {
  it('is declared in globals.css', () => {
    expect(stripComments(cssSource)).toMatch(/@utility\s+figure\s*\{/);
  });

  it('draws its family from --font-plex-mono, the variable next/font actually emits', () => {
    const block = stripComments(cssSource).match(/@utility\s+figure\s*\{([^}]*)\}/);
    expect(block, '@utility figure not found').toBeTruthy();
    expect(block![1]).toMatch(/font-family:\s*var\(--font-plex-mono\)/);
  });

  it('does NOT reference --font-mono, which is empty outside Tailwind utilities', () => {
    // The bug this pins shipped once and no static check could see it. `--font-mono` is
    // `var(--font-plex-mono)`, and next/font defines `--font-plex-mono` on <body>, not <html> --
    // so where Tailwind emits the alias (at :root) it resolves to invalid and is empty on every
    // element. `var(--font-mono)` in a hand-written rule therefore voids the declaration and the
    // element silently inherits Plex Sans. (This comment used to say `@theme inline` never emits
    // the variable; B93 measured that it does, once referenced -- the symptom was the same.)
    // `font-variant-numeric` and `letter-spacing` still applied, so the figures looked
    // deliberately styled while being in the wrong face. Only getComputedStyle() caught it.
    const block = stripComments(cssSource).match(/@utility\s+figure\s*\{([^}]*)\}/);
    expect(block![1]).not.toMatch(/var\(--font-mono\)/);
  });

  it('sets tabular-nums, which is the half that actually aligns a column', () => {
    const block = stripComments(cssSource).match(/@utility\s+figure\s*\{([^}]*)\}/);
    expect(block![1]).toMatch(/font-variant-numeric:\s*tabular-nums/);
  });

  it('does NOT bake in right-alignment', () => {
    // Deliberate: right-alignment is only correct in a genuine column and wrong under a
    // label-above-value `<dl>`. Call sites compose `text-right` where they really are columns.
    const block = stripComments(cssSource).match(/@utility\s+figure\s*\{([^}]*)\}/);
    expect(block![1]).not.toMatch(/text-align/);
  });

  it('--font-plex-mono is really declared by next/font in layout.tsx', () => {
    // The other end of the same wire. If the `variable:` name in layout.tsx is ever changed,
    // the utility above goes back to resolving nothing -- the exact failure, back again, and
    // once more invisible to every static check in CI.
    const layout = stripComments(readFileSync(join(process.cwd(), 'src', 'app', 'layout.tsx'), 'utf8'));
    expect(layout).toMatch(/IBM_Plex_Mono\(\{[\s\S]*?variable:\s*"--font-plex-mono"/);
    // And it has to be applied to an element the whole tree inherits from, or it resolves
    // nowhere useful.
    expect(layout).toMatch(/plexMono\.variable/);
    // The theme alias is kept for Tailwind's own `font-mono` utility; just not referenced by hand.
    expect(stripComments(cssSource)).toMatch(/--font-mono:\s*var\(--font-plex-mono\)/);
  });
});

/**
 * B93: the rule above, applied everywhere instead of to one block.
 *
 * The figure test pinned `@utility figure` only, so three later sites wrote the same thing and
 * shipped: the estate label on Map View (an inline `style` string, rendered in Google's Roboto)
 * and the marketing calendar's toolbar and date cells. A font list after the `var()` does not
 * rescue it -- a failed `var()` voids the whole declaration -- so the check is the reference
 * itself, in CSS and in any `.ts`/`.tsx` style string.
 */
const FONT_ALIAS_REFERENCE = /var\(\s*--font-(?:sans|display|mono)\s*[,)]/;

const collectSourceFiles = (dir: string, found: string[] = []): string[] => {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      if (entry === '__tests__') continue;
      collectSourceFiles(full, found);
    } else if (/\.(ts|tsx)$/.test(entry)) {
      found.push(full);
    }
  }
  return found;
};

describe('the --font-* aliases are never referenced by hand (B93)', () => {
  it('control: flags a reference in code, ignores one in a comment', () => {
    expect(FONT_ALIAS_REFERENCE.test(stripComments("'font-family:var(--font-display),system-ui'"))).toBe(true);
    expect(FONT_ALIAS_REFERENCE.test(stripComments('.x { font-family: var(--font-mono); }'))).toBe(true);
    expect(FONT_ALIAS_REFERENCE.test(stripComments('/* never write var(--font-mono) */ .x {}'))).toBe(false);
    expect(FONT_ALIAS_REFERENCE.test(stripComments('.x { font-family: var(--font-plex-mono); }'))).toBe(false);
  });

  it('globals.css uses --font-plex-* in every hand-written rule', () => {
    expect(stripComments(cssSource)).not.toMatch(FONT_ALIAS_REFERENCE);
  });

  it('no .ts/.tsx under src/ puts an alias in a style string', () => {
    const offenders = collectSourceFiles(join(process.cwd(), 'src')).filter((file) =>
      FONT_ALIAS_REFERENCE.test(stripComments(readFileSync(file, 'utf8'))),
    );
    expect(offenders).toEqual([]);
  });
});

describe('figure call sites', () => {
  const files = collectTsxFiles(join(process.cwd(), 'src'));

  it('exist in real code, not only in the comments describing them', () => {
    const total = files.reduce(
      (sum, file) => sum + countFigureCallSites(readFileSync(file, 'utf8')),
      0
    );
    // The number is context, not the invariant. Non-zero is the invariant: `--font-mono` had
    // zero authored callers for a day and nothing noticed, which is what this guards.
    expect(total).toBeGreaterThan(0);
  });

  it('include the parcel figures, which are the direction\'s worked example', () => {
    const panel = readFileSync(
      join(process.cwd(), 'src', 'components', 'LotDetailPanel.tsx'),
      'utf8'
    );
    expect(countFigureCallSites(panel)).toBeGreaterThan(0);
  });

  it('include the printed quotation, the one unambiguous financial document', () => {
    const print = readFileSync(
      join(process.cwd(), 'src', 'components', 'QuotationPrintView.tsx'),
      'utf8'
    );
    expect(countFigureCallSites(print)).toBeGreaterThan(0);
  });
});

/**
 * The `:root` and `.dark` declaration blocks, comments stripped.
 *
 * Split on the `.dark {` rule rather than the first `.dark` substring -- line 3's
 * `@custom-variant dark (&:is(.dark *))` matches that and would leave an empty light block,
 * which is exactly how the first version of the navy-rules test failed.
 */
const themeBlocks = (): Record<'light' | 'dark', string> => {
  const code = stripComments(cssSource);
  const darkAt = code.search(/^\.dark\s*\{/m);
  expect(darkAt, 'no .dark { block found in globals.css').toBeGreaterThan(0);
  return { light: code.slice(0, darkAt), dark: code.slice(darkAt) };
};

describe('the square-surface direction', () => {
  const css = stripComments(cssSource);

  const readToken = (name: string): string => {
    const match = css.match(new RegExp(`${name}:\\s*([^;]+);`));
    expect(match, `${name} not found in globals.css`).toBeTruthy();
    return match![1].trim();
  };

  it('keeps --radius-pill round while the rectangle radii are squared', () => {
    // The deliberate exception, and the one worth pinning: `--radius-pill` drives `rounded-full`
    // on avatars, the notification badge and map markers -- genuinely circular objects. A sweep
    // that squared it too would be a mistake rather than a stronger version of the direction.
    expect(readToken('--radius-pill')).not.toBe('0px');
  });

  it('defines every shadow step as a hairline ring, with no blur radius', () => {
    // The survey direction separates surfaces with rules, not blur. A zero-blur box-shadow
    // IS a hairline rule, which is what lets all 51 `shadow-*` sites change from one place
    // instead of a 51-site sweep. The spread moved from a literal `1px` to `var(--rule-width)`
    // on 2026-09-15 so the rings cannot drift away from the borders they double up with.
    // instead of a 51-site sweep. Any step with a non-zero blur is a step back.
    const steps = [...css.matchAll(/--shadow-(2xs|xs|sm|md|lg|xl|2xl):\s*([^;]+);/g)];
    expect(steps.length, 'expected all seven shadow steps to be overridden').toBe(7);
    for (const [, name, value] of steps) {
      expect(value.trim(), `--shadow-${name} should be a hairline ring`).toMatch(
        /^0 0 0 var\(--rule-width\) var\(--border\)$/
      );
    }
  });

  it('has no bare `shadow` class anywhere, because it CANNOT be themed', () => {
    // `shadow` with no suffix is a deprecated v3 alias that reads no theme key, so the
    // override above cannot reach it and it keeps a real drop shadow. There was one site
    // (`PropertyMapView`'s "no coordinates yet" label); it is now `shadow-sm`. This fails if
    // one comes back, which is the only way that mistake would ever be noticed -- it renders
    // as a slightly-too-soft edge on one element, and nothing else complains.
    const offenders = collectTsxFiles(join(process.cwd(), 'src'))
      .filter((file) => countClassUses(readFileSync(file, 'utf8'), 'shadow') > 0);
    expect(offenders, 'use shadow-sm; bare `shadow` ignores the theme').toEqual([]);
  });

  it('draws light-mode rules in navy-tinted ink, not neutral grey', () => {
    // The identity is line work off a subdivision plan, and rules are most of what that means:
    // the radius tokens and all seven shadow steps both route through `--border`. `#D9D9D9` --
    // a pure neutral, r == g == b -- carried none of it.
    //
    // The values themselves are Android's (`Neutral80` / `Neutral60` in mobile's `Color.kt`),
    // which cannot be pinned from here: this suite resolves every path against `process.cwd()`
    // and so can only read this repo, the same boundary `clientActionLists.test.ts` runs into
    // with Kotlin. What IS pinnable is the property that made them the right pick -- that the
    // rule colour is tinted rather than neutral -- so a future edit back to any grey fails.
    const lightBlock = cssSource.slice(0, cssSource.search(/^\.dark\s*\{/m));
    for (const token of ['--border', '--input', '--sidebar-border']) {
      const match = stripComments(lightBlock).match(new RegExp(`${token}:\\s*#([0-9a-fA-F]{6})`));
      expect(match, `${token} not found in the light block`).toBeTruthy();
      const hex = match![1].toLowerCase();
      const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
      expect(b, `${token} (#${hex}) should lean blue, not neutral`).toBeGreaterThan(r);
      expect(r === g && g === b, `${token} (#${hex}) is a pure neutral grey`).toBe(false);
    }
  });

  it('keeps a weight split between dividers and form-control edges', () => {
    // Mobile's own `outlineVariant`/`outline` distinction, and an accessibility fix: both were
    // `#D9D9D9`, so a text field's boundary sat near 1.5:1 on white -- under the 3:1 WCAG asks
    // for a UI component boundary -- and was exactly as faint as a divider.
    const lightBlock = stripComments(cssSource.slice(0, cssSource.search(/^\.dark\s*\{/m)));
    const border = lightBlock.match(/--border:\s*(#[0-9a-fA-F]{6})/)![1].toLowerCase();
    const input = lightBlock.match(/--input:\s*(#[0-9a-fA-F]{6})/)![1].toLowerCase();
    expect(input, '--input should be the stronger of the two').not.toBe(border);
    const lum = (h: string) =>
      [1, 3, 5].reduce((sum, i) => sum + parseInt(h.slice(i, i + 2), 16), 0);
    expect(lum(input), '--input should be darker than --border').toBeLessThan(lum(border));
  });

  it('keeps gold out of shadcn\'s interaction surface, in both themes', () => {
    // `--accent` is what a menu item, dropdown row, select option, tab, calendar day or
    // command result paints behind itself on hover/focus/open/selected -- shadcn's
    // interaction state, a subtle neutral by default. It had been set to the brand gold
    // `#F4C542`, which turned roughly 53 of the app's ~104 accent sites gold on interaction
    // and made every loading skeleton a pulsing gold slab. The direction's most explicit
    // sentence is that gold is annotation and never a fill.
    const GOLD = /#f4c542/i;
    for (const [theme, block] of Object.entries(themeBlocks())) {
      const accent = block.match(/--accent:\s*([^;]+);/);
      expect(accent, `--accent not found in the ${theme} block`).toBeTruthy();
      expect(accent![1].trim(), `--accent is the brand gold in ${theme}`).not.toMatch(GOLD);
      const sidebar = block.match(/--sidebar-accent:\s*([^;]+);/);
      expect(sidebar![1].trim(), `--sidebar-accent is the brand gold in ${theme}`).not.toMatch(GOLD);
    }
  });

  it('gives gold its own name, so a deliberate mark still has a token', () => {
    // Demoting `--accent` must not delete the colour -- the uppercase eyebrow labels and the
    // 3px rule under a heading are annotation, which is exactly what the direction wants.
    for (const [theme, block] of Object.entries(themeBlocks())) {
      expect(
        block.match(/--annotation:\s*([^;]+);/)?.[1].trim(),
        `--annotation missing or not gold in ${theme}`,
      ).toMatch(/#f4c542/i);
    }
    expect(stripComments(cssSource)).toMatch(/--color-annotation:\s*var\(--annotation\)/);
  });

  it('never uses gold as an interaction state at a call site either', () => {
    // The token split is only half of it: `hover:bg-annotation` would put gold straight back
    // on a surface, one component at a time, with the tokens still looking correct.
    const offenders = collectTsxFiles(join(process.cwd(), 'src')).filter((file) =>
      /(hover|focus|active|group-hover|data-\[[^\]]*\]):(bg|text|border)-annotation/.test(
        stripComments(readFileSync(file, 'utf8')),
      ),
    );
    expect(offenders, 'gold is a mark, not a hover surface').toEqual([]);
  });

  it('accent foreground is never the same colour as accent', () => {
    // Dark mode's `--accent-foreground` was navy and only legible because the surface behind
    // it was gold; moving the surface to a lifted navy without moving the foreground would
    // have been navy-on-navy. Cheap guard against that whole class.
    for (const [theme, block] of Object.entries(themeBlocks())) {
      const bg = block.match(/--accent:\s*([^;]+);/)![1].trim().toLowerCase();
      const fg = block.match(/--accent-foreground:\s*([^;]+);/)![1].trim().toLowerCase();
      expect(fg, `--accent-foreground equals --accent in ${theme}`).not.toBe(bg);
    }
  });

  it('keeps the rule width a WHOLE pixel, because a fractional one cannot render', () => {
    // The canvas specifies 1.5px navy rules. It was implemented at 1.5px on 2026-09-15,
    // measured in Chrome, and reverted -- this test IS that measurement, kept so the next
    // person does not pay for it again.
    //
    // Chrome resolves a used border-width by FLOORING to whole device pixels (1px minimum).
    // At devicePixelRatio 1 every value from 0.5px to 1.9px computes to exactly 1px, so a
    // 1.5px border is byte-identical to a 1px one and the change renders nothing at all.
    //
    // `box-shadow` spread does NOT floor -- it antialiases. Pixel-counted from a device-scale
    // screenshot: `border: 1.5px` painted a 1px edge at full ink; `0 0 0 1.5px` painted 2px,
    // one half-strength pixel plus one full one. All seven shadow steps are rings and 32 of
    // the 51 shadow sites also carry a border, so raising both gave a 3px edge with a
    // half-tone outer pixel -- i.e. blur, which increment 4 ("rules, not blur") had removed.
    //
    // So fractional is invisible where it was aimed and harmful where it is not. 2px is the
    // next value that floors cleanly, but doubling every rule is a design decision, not a fix.
    expect(readToken('--rule-width'), '--rule-width must be an integer px value')
      .toMatch(/^\d+px$/);
  });

  it('drives both borders and shadow rings from that one token', () => {
    // The whole point is that the two halves cannot drift. 32 of the 51 shadow sites also
    // carry a real border and read as ONE frame only because both are the same colour and the
    // same width. A literal in either place breaks that silently and looks like a render fault.
    const overrides = css.match(/\.border(-[trblxyse])?\s*\{\s*border-[a-z-]*width:\s*[^;]+;/g) ?? [];
    expect(overrides.length, 'the bare border utilities must be overridden').toBeGreaterThanOrEqual(9);
    for (const rule of overrides) {
      expect(rule, 'a border override hard-codes a width instead of using the token')
        .toContain('var(--rule-width)');
    }
  });

  it('declares --rule-width as a real custom property, not a @theme inline alias', () => {
    // The rules that consume this token are hand-written, so it must exist unconditionally. An
    // `@theme inline` entry is only emitted as a side effect of being referenced -- nothing a
    // hand-written rule should depend on, and the font aliases show how quietly that goes wrong
    // (B93). A literal in :root has no such dependency.
    expect(css.slice(css.indexOf('@theme inline'))).not.toMatch(/--rule-width:/);
  });

  it('routes shadcn\'s own radius scale through the two tokens', () => {
    // This is why squaring the app was a two-value edit. If a future change points --radius-sm
    // at a literal, that reach is silently lost and the next token edit stops working.
    for (const step of ['--radius-sm', '--radius-md', '--radius-lg']) {
      expect(readToken(step)).toBe('var(--radius-control)');
    }
    for (const step of ['--radius-xl', '--radius-2xl']) {
      expect(readToken(step)).toBe('var(--radius-surface)');
    }
  });
});
