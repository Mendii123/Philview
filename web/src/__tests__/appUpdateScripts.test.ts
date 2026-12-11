import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ANDROID_APP_DOWNLOAD_URL, ANDROID_APP_VERSION_CODE } from '@/lib/appDownload';

/**
 * QA #20 (web half): `scripts/seed-app-config.js` writes the Android version gate and
 * `scripts/notify-app-update.js` tells customers on old APKs to update. Both write production, so
 * neither runs here -- these pin the pure parts each exports, and the ordering rules of the send
 * as source text. Neither script requires firebase-admin at module scope, which is what lets this
 * suite load them at all.
 */
const require = createRequire(import.meta.url);

type AppConfig = {
  minSupportedVersionCode: number;
  latestVersionCode: number;
  latestVersionName: string;
  downloadUrl: string;
  message?: string;
};

type SeedArgs = { apply: boolean; force: boolean; min: number; latest: number | null; message: string | null };

const seed = require('../../scripts/seed-app-config.js') as {
  LAST_UNGATED_VERSION_NAME: string;
  LAST_UNGATED_VERSION_CODE: number;
  readDownloadUrl: (src: string) => string;
  readVersionCode: (src: string) => number;
  versionNameFromUrl: (url: string) => string | null;
  compareVersionNames: (a: string, b: string) => number;
  parseVersionCode: (raw: unknown, name: string) => number;
  parseArgs: (argv: string[]) => SeedArgs;
  buildAppConfig: (input: {
    min: number;
    latest?: number | null;
    publishedVersionCode: number;
    downloadUrl: string;
    message?: string | null;
  }) => AppConfig;
  reasonsToRefuseOverwrite: (existing: Record<string, unknown> | null | undefined, next: AppConfig) => string[];
};

type Preflight = {
  downloadUrl: string;
  appConfig: Record<string, unknown> | null;
  site: { html?: string; error?: string } | null;
};

const notify = require('../../scripts/notify-app-update.js') as {
  SITE_URL: string;
  UPDATE_TITLE: string;
  UPDATE_MESSAGE: string;
  UPDATE_TYPE: string;
  STALE_TOKEN_CODES: Set<string>;
  parseArgs: (argv: string[]) => { apply: boolean };
  campaignIdFor: (url: string) => string;
  preflightProblems: (input: Preflight) => string[];
  buildNotification: (relatedId: string) => Record<string, string>;
  buildPushData: (n: Record<string, string>) => Record<string, unknown>;
  selectAudience: (
    users: Array<{ uid: string; role?: string; archived?: boolean; tokenCount: number }>,
    alreadyNotified?: Set<string>,
    pushPending?: Set<string>
  ) => {
    notify: string[];
    repush: string[];
    archived: number;
    noDevice: number;
    alreadyNotified: number;
    notClient: number;
  };
  staleTokensFrom: (
    responses: Array<{ success: boolean; error?: { code?: string } }>,
    tokens: string[]
  ) => string[];
  pushIsSettled: (response: { successCount: number; failureCount: number }, staleCount: number) => boolean;
};

const publish = require('../../scripts/publish-apk.js') as {
  readPinnedVersionName: (src: string) => string | null;
  readPinnedVersionCode: (src: string) => number | null;
  resolveVersionCode: (input: {
    fromApk: { code?: number; error?: string };
    flagValue: string | null;
    version: string;
    pinnedName: string | null;
    pinnedCode: number | null;
  }) => number;
  repointDownloadSource: (src: string, publicUrl: string, versionCode: number) => string;
};

const root = process.cwd();
const read = (rel: string) => readFileSync(join(root, rel), 'utf8');
const URL_1102 = 'https://pub-example.r2.dev/philview-v1.10.2.apk';
const URL_1103 = 'https://pub-example.r2.dev/philview-v1.10.3.apk';
const URL_1104 = 'https://pub-example.r2.dev/philview-v1.10.4.apk';

describe('seed-app-config: the download URL and the published versionCode', () => {
  it('parses the same URL the site links to (control: the real appDownload.ts)', () => {
    expect(seed.readDownloadUrl(read('src/lib/appDownload.ts'))).toBe(ANDROID_APP_DOWNLOAD_URL);
  });

  it('parses the versionCode pinned beside it, the same number the module exports', () => {
    expect(seed.readVersionCode(read('src/lib/appDownload.ts'))).toBe(ANDROID_APP_VERSION_CODE);
    expect(Number.isInteger(ANDROID_APP_VERSION_CODE)).toBe(true);
    expect(() => seed.readVersionCode('export const OTHER = 1;')).toThrow(/ANDROID_APP_VERSION_CODE/);
  });

  it('the pinned name and code agree about which side of the last ungated build they are on', () => {
    // v1.10.2 is versionCode 20 (read out of the real APK). A newer name with a code of 20 or
    // less, or the reverse, means the two constants were not written together.
    expect(seed.LAST_UNGATED_VERSION_NAME).toBe('1.10.2');
    expect(seed.LAST_UNGATED_VERSION_CODE).toBe(20);
    const name = seed.versionNameFromUrl(ANDROID_APP_DOWNLOAD_URL) as string;
    expect(seed.compareVersionNames(name, seed.LAST_UNGATED_VERSION_NAME) > 0).toBe(
      ANDROID_APP_VERSION_CODE > seed.LAST_UNGATED_VERSION_CODE
    );
    if (name === seed.LAST_UNGATED_VERSION_NAME) expect(ANDROID_APP_VERSION_CODE).toBe(20);
  });

  it('refuses a source with no constant, and a non-https URL', () => {
    expect(() => seed.readDownloadUrl('export const OTHER = "x";')).toThrow(/ANDROID_APP_DOWNLOAD_URL/);
    expect(() =>
      seed.readDownloadUrl("export const ANDROID_APP_DOWNLOAD_URL = 'http://x.dev/philview-v1.0.0.apk';")
    ).toThrow(/https/);
  });

  it('reads the version out of the pinned file name, and nothing else', () => {
    expect(seed.versionNameFromUrl(URL_1103)).toBe('1.10.3');
    expect(seed.versionNameFromUrl(ANDROID_APP_DOWNLOAD_URL)).toMatch(/^\d+\.\d+\.\d+$/);
    expect(seed.versionNameFromUrl('https://x.dev/latest.apk')).toBeNull();
    expect(seed.versionNameFromUrl('https://x.dev/philview-v1.10.apk')).toBeNull();
  });

  it('orders version names by number, not by text', () => {
    expect(seed.compareVersionNames('1.10.2', '1.9.9')).toBeGreaterThan(0);
    expect(seed.compareVersionNames('1.10.3', '1.10.2')).toBeGreaterThan(0);
    expect(seed.compareVersionNames('1.10.2', '1.10.2')).toBe(0);
    expect(seed.compareVersionNames('1.9.9', '2.0.0')).toBeLessThan(0);
    expect(() => seed.compareVersionNames('1.10', '1.10.2')).toThrow(/x\.y\.z/);
  });
});

describe('seed-app-config: arguments', () => {
  it('is a dry run unless --apply is given', () => {
    expect(seed.parseArgs(['--min', '21']).apply).toBe(false);
    expect(seed.parseArgs(['--min', '21', '--apply']).apply).toBe(true);
  });

  it('requires --min as a whole number of 1 or more; --latest is an optional cross-check', () => {
    expect(seed.parseArgs(['--min', '21'])).toEqual({
      apply: false, force: false, min: 21, latest: null, message: null,
    });
    expect(seed.parseArgs(['--min', '20', '--latest', '21'])).toMatchObject({ min: 20, latest: 21 });
    expect(() => seed.parseArgs(['--latest', '21'])).toThrow(/Missing --min/);
    for (const bad of ['0', '-1', '21.5', 'abc', '1e3']) {
      expect(() => seed.parseVersionCode(bad, 'min'), bad).toThrow();
    }
  });

  it('refuses a flag with no value rather than reading it as absent', () => {
    expect(() => seed.parseArgs(['--min', '--latest', '21'])).toThrow(/--min needs a value/);
    expect(() => seed.parseArgs(['--min', '20', '--latest'])).toThrow(/--latest needs a value/);
  });

  it('refuses an unknown flag (a typo must not silently fall back to a default)', () => {
    expect(() => seed.parseArgs(['--min', '21', '--aply'])).toThrow(/Unknown argument --aply/);
  });

  it('refuses a stray word: an unquoted --message must not write its first word to the gate', () => {
    expect(() => seed.parseArgs(['--min', '21', '--message', 'Please', 'update', 'now', '--apply'])).toThrow(
      /Unexpected argument "update"/
    );
    expect(() => seed.parseArgs(['21', '--min', '21'])).toThrow(/Unexpected argument "21"/);
    // Control: the same text as ONE argument (what a quoted value is) parses.
    expect(seed.parseArgs(['--min', '21', '--message', 'Please update now', '--apply'])).toMatchObject({
      message: 'Please update now', apply: true,
    });
  });

  it('refuses a repeated flag rather than quietly taking the first', () => {
    expect(() => seed.parseArgs(['--min', '20', '--min', '30'])).toThrow(/--min was given more than once/);
    expect(() => seed.parseArgs(['--min', '21', '--apply', '--apply'])).toThrow(/--apply was given more than once/);
  });
});

describe('seed-app-config: the document', () => {
  const published = { publishedVersionCode: 21, downloadUrl: URL_1103 };

  it('writes exactly the gate fields, with latest taken from the published build', () => {
    const doc = seed.buildAppConfig({ min: 21, ...published });
    expect(doc).toEqual({
      minSupportedVersionCode: 21,
      latestVersionCode: 21,
      latestVersionName: '1.10.3',
      downloadUrl: URL_1103,
    });
    // Numbers, not strings: Android compares them with its own long versionCode.
    expect(typeof doc.minSupportedVersionCode).toBe('number');
    expect(typeof doc.latestVersionCode).toBe('number');
  });

  it('writes no message by default, so Android shows its own hard-block sentence', () => {
    // Android's resolveUpdateMessage() falls back to "This version of Philview is no longer
    // supported..." only when the field is absent or blank. The soft push text would hide it.
    expect('message' in seed.buildAppConfig({ min: 21, ...published })).toBe(false);
    expect('message' in seed.buildAppConfig({ min: 21, ...published, message: null })).toBe(false);
    expect(read('scripts/seed-app-config.js')).not.toContain(notify.UPDATE_MESSAGE);
  });

  it('accepts a custom message and refuses an empty one', () => {
    expect(seed.buildAppConfig({ min: 21, ...published, message: ' Update now. ' }).message).toBe('Update now.');
    expect(() => seed.buildAppConfig({ min: 21, ...published, message: '   ' })).toThrow(/must not be empty/);
  });

  it('refuses a minimum above the published build -- it would lock every customer out', () => {
    expect(() => seed.buildAppConfig({ min: 22, ...published })).toThrow(/Refused/);
    expect(() => seed.buildAppConfig({ min: 20, ...published })).not.toThrow();
  });

  it('refuses a --latest that is not the published build (the typed-number lock-out)', () => {
    // `--min 22 --latest 22` while the published APK is 21 used to pass the min <= latest check and
    // hard-block every gated install, whose Download button serves 21 again.
    expect(() => seed.buildAppConfig({ min: 22, latest: 22, ...published })).toThrow(/not the published APK/);
    expect(() => seed.buildAppConfig({ min: 21, latest: 22, ...published })).toThrow(/not the published APK/);
    expect(seed.buildAppConfig({ min: 21, latest: 21, ...published }).latestVersionCode).toBe(21);
  });

  it('refuses to seed the gate for an ungated build (the APK was not published first)', () => {
    expect(() => seed.buildAppConfig({ min: 20, publishedVersionCode: 20, downloadUrl: URL_1102 })).toThrow(
      /no version gate/
    );
  });

  it('refuses a name and a code that cannot both be right', () => {
    expect(() => seed.buildAppConfig({ min: 20, publishedVersionCode: 20, downloadUrl: URL_1103 })).toThrow(
      /cannot both\s+be right/
    );
    expect(() => seed.buildAppConfig({ min: 21, publishedVersionCode: 21, downloadUrl: URL_1102 })).toThrow(
      /cannot both\s+be right/
    );
  });

  it('takes the version name from the URL, and refuses a URL without one', () => {
    expect(() =>
      seed.buildAppConfig({ min: 1, publishedVersionCode: 21, downloadUrl: 'https://x.dev/latest.apk' })
    ).toThrow(/Could not read a version/);
  });

  it('needs no credentials for a dry run: firebase-admin is only required inside main()', () => {
    const src = read('scripts/seed-app-config.js');
    expect(src.indexOf("require('firebase-admin")).toBeGreaterThan(src.indexOf('async function main'));
    expect(src.indexOf("require('firebase-admin")).toBeGreaterThan(src.indexOf('if (!args.apply)'));
  });

  it('documents the gate the way Android implements it: a hard block, no dismissable note', () => {
    const header = read('scripts/seed-app-config.js').split("'use strict'")[0];
    expect(header).toMatch(/HARD block/);
    expect(header).toMatch(/AT OR ABOVE it is never\s+\*\s+blocked/);
    expect(header).toMatch(/There is no dismissable/);
    // The old example seeded a minimum below the latest and promised build 20 a reminder.
    expect(header).not.toContain('--min 20 --latest 21');
  });
});

describe('seed-app-config: overwriting the document already in Firestore', () => {
  const next = seed.buildAppConfig({ min: 22, publishedVersionCode: 22, downloadUrl: URL_1104 });

  it('allows a first write, an identical re-run and a normal next release', () => {
    expect(seed.reasonsToRefuseOverwrite(null, next)).toEqual([]);
    expect(seed.reasonsToRefuseOverwrite({ ...next }, next)).toEqual([]);
    expect(
      seed.reasonsToRefuseOverwrite(
        { minSupportedVersionCode: 21, latestVersionCode: 21, downloadUrl: URL_1103 },
        next
      )
    ).toEqual([]);
  });

  it('refuses to lower latestVersionCode (a checkout behind the published APK)', () => {
    const problems = seed.reasonsToRefuseOverwrite({ latestVersionCode: 23, downloadUrl: URL_1104 }, next);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(/go DOWN, 23 -> 22/);
  });

  it('refuses a new download url under an unchanged versionCode', () => {
    const problems = seed.reasonsToRefuseOverwrite({ latestVersionCode: 22, downloadUrl: URL_1103 }, next);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(/cannot share a versionCode/);
  });

  it('only --force writes past those, and the check runs before the write', () => {
    const main = read('scripts/seed-app-config.js');
    const body = main.slice(main.indexOf('async function main'));
    expect(body.indexOf('reasonsToRefuseOverwrite(')).toBeGreaterThan(-1);
    expect(body.indexOf('reasonsToRefuseOverwrite(')).toBeLessThan(body.indexOf('await ref.set('));
    expect(body).toMatch(/if \(!args\.force\) \{[\s\S]*?process\.exit\(1\);/);
  });
});

describe('publish-apk: the versionCode is pinned with the url', () => {
  const source = read('src/lib/appDownload.ts');

  it('reads what is currently pinned (control: the real appDownload.ts)', () => {
    expect(publish.readPinnedVersionName(source)).toBe(seed.versionNameFromUrl(ANDROID_APP_DOWNLOAD_URL));
    expect(publish.readPinnedVersionCode(source)).toBe(ANDROID_APP_VERSION_CODE);
  });

  it('rewrites BOTH constants and nothing else, keeping the line endings', () => {
    // A version AFTER whatever is pinned now, so this holds before and after every real publish
    // (it was written against v1.10.2 and went red the moment v1.10.3 was published).
    const nextUrl = URL_1103.replace('1.10.3', '9.9.9');
    const next = publish.repointDownloadSource(source, nextUrl, 99);
    expect(seed.readDownloadUrl(next)).toBe(nextUrl);
    expect(seed.readVersionCode(next)).toBe(99);
    expect(next.split('\n')).toHaveLength(source.split('\n').length);
    expect(next.includes('\r\n')).toBe(source.includes('\r\n'));
    const changed = next.split('\n').filter((line, i) => line !== source.split('\n')[i]);
    expect(changed).toHaveLength(2);
  });

  it('refuses to rewrite one constant without the other', () => {
    expect(() =>
      publish.repointDownloadSource("export const ANDROID_APP_DOWNLOAD_URL =\n  'https://x.dev/philview-v1.0.0.apk';", URL_1103, 21)
    ).toThrow(/ANDROID_APP_VERSION_CODE/);
    expect(() => publish.repointDownloadSource('export const ANDROID_APP_VERSION_CODE = 20;', URL_1103, 21)).toThrow(
      /ANDROID_APP_DOWNLOAD_URL/
    );
  });

  const pinned = { pinnedName: '1.10.2', pinnedCode: 20 };

  it("takes the code from the APK's own manifest", () => {
    expect(publish.resolveVersionCode({ fromApk: { code: 21 }, flagValue: null, version: '1.10.3', ...pinned })).toBe(21);
    // Re-publishing the same build is not an error.
    expect(publish.resolveVersionCode({ fromApk: { code: 20 }, flagValue: null, version: '1.10.2', ...pinned })).toBe(20);
  });

  it('refuses a --version-code that disagrees with the APK', () => {
    expect(() =>
      publish.resolveVersionCode({ fromApk: { code: 21 }, flagValue: '22', version: '1.10.3', ...pinned })
    ).toThrow(/does not match the APK/);
    expect(publish.resolveVersionCode({ fromApk: { code: 21 }, flagValue: '21', version: '1.10.3', ...pinned })).toBe(21);
  });

  it('falls back to --version-code only when the APK cannot be read, and fails with neither', () => {
    const unreadable = { fromApk: { error: 'Not a zip file' }, version: '1.10.3', ...pinned };
    expect(publish.resolveVersionCode({ ...unreadable, flagValue: '21' })).toBe(21);
    expect(() => publish.resolveVersionCode({ ...unreadable, flagValue: null })).toThrow(/Could not read versionCode/);
    expect(() => publish.resolveVersionCode({ ...unreadable, flagValue: '21.5' })).toThrow(/whole number/);
  });

  it('refuses a code that goes down, and a new version name on an old code', () => {
    expect(() =>
      publish.resolveVersionCode({ fromApk: { code: 19 }, flagValue: null, version: '1.10.1', ...pinned })
    ).toThrow(/below the 20 already published/);
    expect(() =>
      publish.resolveVersionCode({ fromApk: { code: 20 }, flagValue: null, version: '1.10.3', ...pinned })
    ).toThrow(/tells\s+builds apart by code/);
  });

  it('works the code out BEFORE the upload, and does not run when merely required', () => {
    const src = read('scripts/publish-apk.js');
    expect(src.indexOf('resolveVersionCode({')).toBeLessThan(src.indexOf("'wrangler', 'r2', 'object', 'put'"));
    expect(src).toMatch(/if \(require\.main === module\) \{\s*main\(\)/);
  });
});

describe('notify-app-update', () => {
  it('is a dry run unless --apply is given, and takes no other flag', () => {
    expect(notify.parseArgs([]).apply).toBe(false);
    expect(notify.parseArgs(['--apply']).apply).toBe(true);
    expect(() => notify.parseArgs(['--aply'])).toThrow(/Unknown argument/);
    // No flag skips the preflight: a notice sent early cannot be sent again.
    expect(() => notify.parseArgs(['--apply', '--force'])).toThrow(/Unknown argument/);
    expect(() => notify.parseArgs(['--apply', '--site-deployed'])).toThrow(/Unknown argument/);
  });

  it('says exactly what Bench asked for', () => {
    expect(notify.UPDATE_MESSAGE).toBe('A new version of Philview is available. Please download it at philview.org.');
  });

  it('keys each campaign to the published version, so a re-run notifies nobody twice', () => {
    expect(notify.campaignIdFor(URL_1103)).toBe('app-update-v1.10.3');
    expect(() => notify.campaignIdFor('https://x.dev/latest.apk')).toThrow();
    expect(notify.buildNotification('app-update-v1.10.3')).toEqual({
      type: 'system',
      title: notify.UPDATE_TITLE,
      message: notify.UPDATE_MESSAGE,
      relatedId: 'app-update-v1.10.3',
    });
  });

  it('builds a DATA-ONLY payload of strings, the shape PhilviewMessagingService draws', () => {
    const data = notify.buildPushData(notify.buildNotification('app-update-v1.10.3'));
    expect(data).toEqual({
      title: notify.UPDATE_TITLE,
      body: notify.UPDATE_MESSAGE,
      type: 'system',
      relatedId: 'app-update-v1.10.3',
    });
    for (const value of Object.values(data)) expect(typeof value).toBe('string');
  });

  it('notifies non-archived clients with a registered device who have not been notified yet', () => {
    const result = notify.selectAudience(
      [
        { uid: 'a', role: 'client', tokenCount: 2 },
        { uid: 'b', role: 'client', archived: true, tokenCount: 1 },
        { uid: 'c', role: 'client', tokenCount: 0 },
        { uid: 'd', role: 'client', tokenCount: 1 },
        { uid: 'e', role: 'broker', tokenCount: 1 },
        { uid: 'f', role: 'client', archived: false, tokenCount: 1 },
      ],
      new Set(['d'])
    );
    expect(result).toEqual({
      notify: ['a', 'f'], repush: [], archived: 1, noDevice: 1, alreadyNotified: 1, notClient: 1,
    });
  });

  it('prunes only the two token errors FCM documents as permanent', () => {
    const stale = notify.staleTokensFrom(
      [
        { success: true },
        { success: false, error: { code: 'messaging/registration-token-not-registered' } },
        { success: false, error: { code: 'messaging/invalid-registration-token' } },
        { success: false, error: { code: 'messaging/internal-error' } },
      ],
      ['t0', 't1', 't2', 't3']
    );
    expect(stale).toEqual(['t1', 't2']);
  });

  it('prunes on the same codes as src/lib/serverPush.ts (the TypeScript it ports)', () => {
    const codes = [...read('src/lib/serverPush.ts').matchAll(/"(messaging\/[a-z-]+)"/g)].map((m) => m[1]);
    expect(codes.length).toBeGreaterThan(0);
    expect([...notify.STALE_TOKEN_CODES].sort()).toEqual([...new Set(codes)].sort());
  });

  it('commits the notices before it pushes, and sends no `notification` block', () => {
    const src = read('scripts/notify-app-update.js');
    const main = src.slice(src.indexOf('async function main'));
    expect(main.indexOf('await batch.commit()')).toBeGreaterThan(-1);
    expect(main.indexOf('await batch.commit()')).toBeLessThan(main.indexOf('sendEachForMulticast'));
    expect(main).not.toMatch(/\bnotification:\s*\{/);
    expect(main).toContain("android: { priority: 'high' }");
  });
});

describe('notify-app-update: it refuses to send before the earlier steps are done', () => {
  const ready: Preflight = {
    downloadUrl: URL_1103,
    appConfig: { latestVersionName: '1.10.3', downloadUrl: URL_1103, latestVersionCode: 21 },
    site: { html: `<a href="${URL_1103}">Download for Android</a>` },
  };

  it('passes when a newer APK is published, the gate is seeded for it and the live site links to it', () => {
    expect(notify.preflightProblems(ready)).toEqual([]);
  });

  it('refuses the build it exists to move customers off (the state of this branch)', () => {
    // On this branch the pinned APK is still the broken one; sending now would tell every customer
    // "a new version is available" with nothing newer to download.
    const problems = notify.preflightProblems({
      downloadUrl: URL_1102,
      appConfig: { latestVersionName: '1.10.2', downloadUrl: URL_1102 },
      site: { html: URL_1102 },
    });
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(/nothing newer to download/);
    expect(notify.preflightProblems({ ...ready, downloadUrl: 'https://x.r2.dev/philview-v1.9.9.apk' })[0]).toMatch(
      /nothing newer to download/
    );
  });

  it('refuses when the gate is missing or seeded for another build', () => {
    expect(notify.preflightProblems({ ...ready, appConfig: null })).toEqual([
      expect.stringMatching(/appConfig\/android does not exist/),
    ]);
    expect(
      notify.preflightProblems({ ...ready, appConfig: { latestVersionName: '1.10.2', downloadUrl: URL_1102 } })
    ).toEqual([expect.stringMatching(/seeded for v1\.10\.2/)]);
    // The right name on the wrong url is still the wrong build.
    expect(
      notify.preflightProblems({ ...ready, appConfig: { latestVersionName: '1.10.3', downloadUrl: URL_1102 } })
    ).toHaveLength(1);
  });

  it('refuses when the live site still serves the old link, or cannot be read', () => {
    expect(notify.preflightProblems({ ...ready, site: { html: `<a href="${URL_1102}">` } })).toEqual([
      expect.stringMatching(/does not link to the pinned APK yet \(it serves v1\.10\.2\)/),
    ]);
    expect(notify.preflightProblems({ ...ready, site: { error: 'HTTP 503' } })).toEqual([
      expect.stringMatching(/Could not read https:\/\/philview\.org\/ \(HTTP 503\)/),
    ]);
    expect(notify.preflightProblems({ ...ready, site: null })).toHaveLength(1);
  });

  it('reports every unmet step at once', () => {
    expect(
      notify.preflightProblems({ downloadUrl: URL_1102, appConfig: null, site: { html: '' } })
    ).toHaveLength(3);
  });

  it('checks the page that really carries the link: the homepage renders ANDROID_APP_DOWNLOAD_URL', () => {
    // If the link ever leaves the homepage tree, point SITE_URL at the page that has it.
    expect(notify.SITE_URL).toBe('https://philview.org/');
    expect(read('src/components/LandingPage.tsx')).toContain('ANDROID_APP_DOWNLOAD_URL');
  });

  it('under --apply the refusal comes before any read of customers and any write', () => {
    const src = read('scripts/notify-app-update.js');
    const main = src.slice(src.indexOf('async function main'));
    const refusal = main.indexOf("console.error('\\nNothing was written or sent.');");
    expect(refusal).toBeGreaterThan(main.indexOf('preflightProblems({'));
    expect(main.slice(refusal, refusal + 80)).toContain('process.exit(1)');
    expect(refusal).toBeLessThan(main.indexOf("db.collection('users')"));
    expect(refusal).toBeLessThan(main.indexOf('db.batch()'));
    expect(refusal).toBeLessThan(main.indexOf('sendEachForMulticast'));
  });
});

describe('notify-app-update: a failed push is retried without a second notice', () => {
  const users = [
    { uid: 'new', role: 'client', tokenCount: 1 },
    { uid: 'pending', role: 'client', tokenCount: 1 },
    { uid: 'done', role: 'client', tokenCount: 1 },
    { uid: 'pending-no-device', role: 'client', tokenCount: 0 },
    { uid: 'pending-archived', role: 'client', archived: true, tokenCount: 1 },
  ];

  it('re-pushes a customer whose notice exists but whose push was never recorded', () => {
    const result = notify.selectAudience(
      users,
      new Set(['done']),
      new Set(['pending', 'pending-no-device', 'pending-archived'])
    );
    expect(result.notify).toEqual(['new']);
    expect(result.repush).toEqual(['pending']);
    expect(result).toMatchObject({ alreadyNotified: 1, noDevice: 1, archived: 1 });
  });

  it('a recorded push wins over a stray unpushed duplicate', () => {
    expect(notify.selectAudience(users, new Set(['done']), new Set(['done'])).repush).toEqual([]);
  });

  it('counts a push as settled only when a device took it or every failure was a dead token', () => {
    expect(notify.pushIsSettled({ successCount: 1, failureCount: 0 }, 0)).toBe(true);
    expect(notify.pushIsSettled({ successCount: 1, failureCount: 2 }, 0)).toBe(true);
    expect(notify.pushIsSettled({ successCount: 0, failureCount: 2 }, 2)).toBe(true);
    // FCM down or throttled for every device: leave it for the next run.
    expect(notify.pushIsSettled({ successCount: 0, failureCount: 2 }, 1)).toBe(false);
    expect(notify.pushIsSettled({ successCount: 0, failureCount: 1 }, 0)).toBe(false);
  });

  it('records the push on the notice it belongs to, and writes notices only for the un-notified', () => {
    const src = read('scripts/notify-app-update.js');
    const main = src.slice(src.indexOf('async function main'));
    // pushedAt is written after the multicast, on the existing notice, never as a new document.
    expect(main.indexOf('pushedAt: FieldValue.serverTimestamp()')).toBeGreaterThan(main.indexOf('sendEachForMulticast'));
    expect(main).toContain('noticeRefByUid.get(uid).update({ pushedAt');
    // The batch that creates notices iterates audience.notify only; the push loop covers both.
    expect(main).toMatch(/for \(const uid of audience\.notify\.slice\(i, i \+ BATCH_LIMIT\)\)/);
    expect(main).toContain('const recipients = [...audience.notify, ...audience.repush];');
    expect(main).toMatch(/for \(const uid of recipients\) \{/);
    // A notice already pushed is what "already notified" means now.
    expect(main).toContain('if (data.pushedAt) alreadyNotified.add(data.uid);');
  });
});
