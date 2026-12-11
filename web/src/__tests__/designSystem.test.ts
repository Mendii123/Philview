import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

/**
 * PR B of the 2026-09-26 UI overhaul: the shared pieces that stop the audit's findings coming back.
 * Each check carries a control proving its pattern matches the defect it is looking for.
 */
const COMPONENTS = join(process.cwd(), 'src', 'components');
const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((f) => {
    const full = join(dir, f);
    return statSync(full).isDirectory() ? walk(full) : full.endsWith('.tsx') ? [full] : [];
  });
const read = (f: string) => readFileSync(f, 'utf8');
const rel = (f: string) => f.slice(COMPONENTS.length + 1).split('\\').join('/');
export const componentFiles = () => walk(COMPONENTS).map((f) => ({ path: rel(f), src: read(f) }));

describe('every signed-in page opens with PageHeader (S3)', () => {
  const PAGES = [
    'dashboards/AccountantDashboard.tsx',
    'dashboards/BrokerDashboard.tsx',
    'dashboards/ClientDashboard.tsx',
    'dashboards/CompanyOwnerDashboard.tsx',
    'dashboards/DirectorDashboard.tsx',
    'dashboards/MarketingCoordinatorDashboard.tsx',
    'dashboards/marketing/MarketingCalendarPage.tsx',
    'ProfileSettingsPage.tsx',
  ];
  const H1 = /<h1\b/;

  it('control: the h1 pattern matches a bare page title', () => {
    expect(H1.test('<h1 className="text-3xl font-bold">Inquiries</h1>')).toBe(true);
  });

  for (const page of PAGES) {
    it(`${page} uses PageHeader and renders no bare <h1>`, () => {
      const src = read(join(COMPONENTS, page));
      expect(src).toMatch(/<PageHeader\b/);
      expect(H1.test(src)).toBe(false);
    });
  }
});

describe('colours come from tokens, not hex literals (S11)', () => {
  // A hex in a className escapes both themes: `text-[#1B2C48]` is navy on the dark card too.
  const HEX_CLASS = /\b(?:bg|text|border|from|to|via|ring|fill|stroke|outline|decoration)-\[#[0-9a-fA-F]{3,8}\]/;

  it('control: the pattern catches a hex utility and ignores a token one', () => {
    expect(HEX_CLASS.test('className="bg-[#0f2038] text-white"')).toBe(true);
    expect(HEX_CLASS.test('className="bg-surface-deep text-primary"')).toBe(false);
  });

  it('no component className carries a hex colour', () => {
    const offenders = componentFiles()
      .filter(({ src }) => src.split('\n').some((line) => HEX_CLASS.test(line) && !/^\s*(\/\/|\*|\{\/\*)/.test(line)))
      .map(({ path }) => path);
    expect(offenders).toEqual([]);
  });
});

describe('Badge is a square chip and never a gold fill (S1)', () => {
  const badge = read(join(COMPONENTS, 'ui', 'badge.tsx'));

  it('control: the pill and gold patterns match what they look for', () => {
    expect(/rounded-pill|rounded-full/.test('inline-flex rounded-pill border')).toBe(true);
    expect(/bg-secondary\b/.test('secondary: "border-transparent bg-secondary"')).toBe(true);
  });

  it('badge.tsx uses the control radius, not the pill', () => {
    expect(badge).not.toMatch(/rounded-pill|rounded-full/);
    expect(badge).toMatch(/rounded-control/);
  });

  it('no badge variant paints the gold secondary fill', () => {
    expect(badge).not.toMatch(/bg-secondary\b/);
  });

  it('no BUTTON variant paints the gold secondary fill either (the homepage "View in 3D" chips were gold)', () => {
    const button = read(join(COMPONENTS, 'ui', 'button.tsx'));
    expect(button).not.toMatch(/bg-secondary\b/);
  });
});

describe('a Button never repaints a variant it does not own (final review #4 / #7)', () => {
  // A call site that fills `secondary`/`outline` with an inverted colour keeps the variant's own
  // hover:text / dark: rules, which twMerge cannot see as conflicts: the Map View toggles went
  // navy-on-navy on hover and the hero CTAs went navy-on-navy in dark mode. Such buttons use the
  // `inverse` / `onDark` variants instead.
  const tagsOf = (src: string) =>
    src.split('<Button').slice(1).map((chunk) => chunk.slice(0, chunk.search(/[^=]>(?=\s*(\n|$))|\/>/) + 1));
  const REPAINT = (tag: string) =>
    // `text-primary` too: "See More Projects" was an outline repainted brand-blue, 2.28:1 on the
    // outline's own dark-mode fill (found by the dark-mode ui-audit pass).
    /variant="(secondary|outline)"/.test(tag) && /\b(bg-foreground|text-white|bg-transparent|text-primary)\b/.test(tag);

  it('control: the check catches the Map View toggle and ignores a plain secondary', () => {
    const bad = `<Button size="sm" variant="secondary" className={on ? 'bg-foreground text-background' : 'border'} onClick={() => go()}\n>`;
    const ok = `<Button size="sm" variant="secondary" onClick={() => go()}\n>`;
    expect(tagsOf(bad).some(REPAINT)).toBe(true);
    expect(tagsOf(ok).some(REPAINT)).toBe(false);
  });

  it('no component does it', () => {
    const offenders = componentFiles()
      .filter(({ path }) => !path.startsWith('ui/'))
      .filter(({ src }) => tagsOf(src).some(REPAINT))
      .map(({ path }) => path);
    expect(offenders).toEqual([]);
  });

  it('button.tsx carries the two variants those buttons need, with no dark: overrides of its own', () => {
    const button = read(join(COMPONENTS, 'ui', 'button.tsx'));
    const inverse = button.match(/inverse:\s*\n?\s*"([^"]+)"/)?.[1] ?? '';
    const onDark = button.match(/onDark:\s*\n?\s*"([^"]+)"/)?.[1] ?? '';
    expect(inverse).toMatch(/hover:text-background/);
    expect(onDark).toMatch(/hover:text-surface-deep/);
    expect(onDark).not.toMatch(/\bdark:/);
  });
});

describe('the marketing calendar keeps its tokens in every state and theme (final review #5 / #6)', () => {
  const css = readFileSync(join(process.cwd(), 'src', 'app', 'globals.css'), 'utf8');
  it('toolbar :focus / :active states are overridden (the library ties plain selectors and loads later)', () => {
    expect(css).toMatch(/\.philview-calendar \.rbc-toolbar button:focus\b/);
    expect(css).toMatch(/\.philview-calendar \.rbc-toolbar button\.rbc-active:focus\b/);
  });
  it('off-range dates drop their opacity in dark mode, where 0.75 fell below AA', () => {
    expect(css).toMatch(/\.dark \.philview-calendar \.rbc-off-range\s*\{[^}]*opacity:\s*1/);
  });
  it('the week/day time grid and agenda rows use the border token', () => {
    for (const sel of ['.rbc-timeslot-group', '.rbc-day-slot .rbc-time-slot', '.rbc-time-content > * + * > *', '.rbc-time-header-content', '.rbc-agenda-view table.rbc-agenda-table tbody > tr + tr']) {
      expect(css, sel).toContain(`.philview-calendar ${sel}`);
    }
  });
});

describe('reader-facing dates and statuses go through the shared helpers (final review #13-#15)', () => {
  it('My Properties uses lib/dateFormat, not its own browser-local formatter', () => {
    const src = read(join(COMPONENTS, 'MyPropertiesPage.tsx'));
    expect(src).toMatch(/from '@\/lib\/dateFormat'/);
    expect(src).not.toMatch(/toLocaleDateString/);
    expect(src).not.toMatch(/\{t\.recordedDate\}/);
  });
  it('the Director activity feed formats its timestamp like the Owner feed', () => {
    const src = read(join(COMPONENTS, 'dashboards', 'DirectorDashboard.tsx'));
    expect(src).not.toMatch(/formatActivityTimestamp/);
  });
  it('the client overview tile draws appointment status like every other appointment site', () => {
    const src = read(join(COMPONENTS, 'dashboards', 'ClientDashboard.tsx'));
    expect(src).not.toMatch(/appointmentStatusHue/);
  });
});

describe('accessibility findings from the final review (a0-a8)', () => {
  it('a0: the Map View icon-only buttons have names', () => {
    const src = read(join(COMPONENTS, 'PropertyMapView.tsx'));
    for (const name of ['Zoom in', 'Zoom out', 'Reset view', 'Close property details']) {
      expect(src, name).toContain(`aria-label="${name}"`);
    }
  });

  it('a1: every password show/hide toggle is a centred 44px box outside the text', () => {
    const TOGGLE = /className="absolute inset-y-0 right-[^"]*"/g;
    // The Owner's New Director form had two more until 2026-10-01, when its password fields went
    // (the server generates a temporary password now).
    const files = ['AuthPage.tsx', 'ProfileSettingsPage.tsx'];
    let seen = 0;
    for (const f of files) {
      for (const m of read(join(COMPONENTS, f)).match(TOGGLE) ?? []) {
        seen += 1;
        expect(m, f).toMatch(/\bjustify-center\b/);
        expect(m, f).toMatch(/\bw-11\b/);
      }
    }
    expect(seen).toBeGreaterThanOrEqual(5); // control: the pattern still finds the toggles
  });

  it('a2/a3/a6: the 44px rule reaches FileInput labels and the calendar toolbar, and skips text runs', () => {
    const css = readFileSync(join(process.cwd(), 'src', 'app', 'globals.css'), 'utf8');
    const block = css.slice(css.indexOf('@media (pointer: coarse)'), css.indexOf('@media (pointer: coarse)') + 1200);
    expect(block).toContain('label[for]');
    expect(block).toContain('p *');
    expect(block).not.toContain('.rbc-calendar *');
    expect(block).toContain('.rbc-month-view *');
  });

  it('a4: FileInput wrappers carry no input-field styling, and no second "Selected:" line', () => {
    const src = read(join(COMPONENTS, 'dashboards', 'AccountantDashboard.tsx'));
    const tags = src.split('<FileInput').slice(1).map((c) => c.slice(0, c.indexOf('/>')));
    expect(tags.length).toBeGreaterThanOrEqual(7); // control
    for (const t of tags) expect(t).not.toMatch(/className=\{FIELD_CLASS\}/);
    expect(src).not.toMatch(/>\s*Selected: /);
  });

  it('a5: FileInput shows the size/type limit from uploadLimits', () => {
    const src = read(join(COMPONENTS, 'FileInput.tsx'));
    expect(src).toMatch(/uploadHintFor\(/);
  });

  it('a7: the broker consultation picker can show a lot viewing', () => {
    const src = read(join(COMPONENTS, 'dashboards', 'ClientDashboard.tsx'));
    const at = src.indexOf('id="broker-consultation-type"');
    expect(at).toBeGreaterThan(-1);
    expect(src.slice(at, at + 900)).toContain('value="Viewing"');
  });

  it('a8: the public footer is rendered once, by AppShell, after <main> (a contentinfo landmark)', () => {
    const offenders = componentFiles()
      .filter(({ path }) => path !== 'AppShell.tsx' && path !== 'PublicFooter.tsx')
      .filter(({ src }) => /<PublicFooter\b/.test(src))
      .map(({ path }) => path);
    expect(offenders).toEqual([]);
    const shell = read(join(COMPONENTS, 'AppShell.tsx'));
    expect(shell.indexOf('<PublicFooter')).toBeGreaterThan(shell.indexOf('</main>'));
  });
});
