import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Placeholder content must not reach a public page.
 *
 * Eight dashed boxes reading PARTNER LOGO were live on philview.org's homepage until 2026-09-14 —
 * a repeat-8 array of one placeholder string, shipped and then never noticed, because a placeholder
 * that *renders* looks deliberate. A visibly unfinished section is worse than no section: it tells a
 * prospective buyer the developer has no partners worth naming.
 *
 * The fix emptied the list and made the section render only when it has entries, so this guards the
 * shape as well as the symptom.
 *
 * Scoped to the public marketing pages deliberately. Staff dashboards legitimately show empty states
 * and "no data yet" copy; a prospective buyer's first impression is what is being protected.
 */

const ROOT = process.cwd();
const PUBLIC_PAGES = [
  'LandingPage.tsx',
  'AboutPage.tsx',
  'FeaturedProjectsPage.tsx',
  'BuyersGuidePage.tsx',
  'FaqsPage.tsx',
  'ContactPage.tsx',
  'LegalDocumentPage.tsx',
];

/** Placeholder copy that should never render to a visitor. */
const PLACEHOLDER_STRINGS = [
  'Partner Logo',
  'PARTNER LOGO',
  'Lorem ipsum',
  'lorem ipsum',
  'Coming soon',
];

/**
 * Strip block and line comments before scanning.
 *
 * Not tidiness — correctness. The fix for this very bug left a comment quoting the old code so a
 * future reader knows not to restore it, and the first version of this suite failed on that comment.
 * A scanner that reads documentation as code punishes writing the documentation, which is backwards.
 */
function stripComments(src: string): string {
  return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
}

function readPage(name: string): string | null {
  const path = join(ROOT, 'src', 'components', name);
  try {
    if (!statSync(path).isFile()) return null;
  } catch {
    return null;
  }
  return stripComments(readFileSync(path, 'utf8'));
}

describe('public marketing pages carry no placeholder content', () => {
  it('the PARTNER LOGO boxes are gone from the landing page', () => {
    const src = readPage('LandingPage.tsx');
    expect(src, 'LandingPage.tsx not found').toBeTruthy();
    expect(src as string).not.toContain('PARTNER_PLACEHOLDERS');
  });

  it('no public page repeats an identical placeholder string N times', () => {
    // The exact shape that produced the bug: Array.from({length: N}, () => 'Some Label')
    const repeatArray = /Array\.from\(\s*\{\s*length:\s*\d+\s*\}\s*,\s*\(\s*\)\s*=>\s*['"`]/;
    const offenders: string[] = [];
    for (const name of PUBLIC_PAGES) {
      const src = readPage(name);
      if (src && repeatArray.test(src)) offenders.push(name);
    }
    expect(offenders, 'repeat-N placeholder array on a public page').toEqual([]);
  });

  it('no public page contains known placeholder copy', () => {
    const offenders: string[] = [];
    for (const name of PUBLIC_PAGES) {
      const src = readPage(name);
      if (!src) continue;
      for (const needle of PLACEHOLDER_STRINGS) {
        if (src.includes(needle)) offenders.push(`${name}: ${needle}`);
      }
    }
    expect(offenders, 'placeholder copy on a public page').toEqual([]);
  });

  // DELIBERATE ADDITION (Philip Grounded Core Plan, Phase 1, red team): the About page's story, vision
  // and mission moved into src/lib/companyProfile.ts (shared with Philip), so scanning AboutPage.tsx
  // alone would silently stop covering that copy.
  it('the About page copy it imports from companyProfile.ts carries no placeholder or unsourced claim', () => {
    const profile = stripComments(readFileSync(join(ROOT, 'src', 'lib', 'companyProfile.ts'), 'utf8'));
    expect(readPage('AboutPage.tsx') as string).toContain('@/lib/companyProfile');
    for (const needle of [...PLACEHOLDER_STRINGS, '50+', '5,000+', 'Metro Manila and Bulacan']) {
      expect(profile, needle).not.toContain(needle);
    }
    expect(profile).toContain('Henry Lim');
  });

  it('the comment stripper actually strips, rather than matching nothing', () => {
    // Control for the control. If stripComments silently returned its input, every assertion above
    // would still pass today and would start failing the moment someone documented a placeholder.
    const sample = "const a = 1;\n/* Partner Logo */\n// Lorem ipsum\nconst b = 'real';";
    const stripped = stripComments(sample);
    expect(stripped).not.toContain('Partner Logo');
    expect(stripped).not.toContain('Lorem ipsum');
    expect(stripped).toContain("const b = 'real';");
  });

  it('every page in the list exists, so a rename cannot silently empty this suite', () => {
    const present = PUBLIC_PAGES.filter((name) => readPage(name) !== null);
    expect(present).toEqual(PUBLIC_PAGES);
  });

  it('the public page list is not shorter than the app has Page components', () => {
    const components = readdirSync(join(ROOT, 'src', 'components')).filter((f) => f.endsWith('Page.tsx'));
    expect(components.length).toBeGreaterThanOrEqual(PUBLIC_PAGES.length);
  });
});
