import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';
import { deflateRawSync } from 'node:zlib';

/**
 * `scripts/lib/apk-version.js` reads `versionCode` out of a built APK, so `publish-apk.js` pins the
 * published build's real code instead of a typed one (QA #20 review: an overstated
 * `latestVersionCode` is what turns the Android version gate into a lock-out).
 *
 * A real APK is ~183 MiB and lives outside the repo, so these build a tiny synthetic one: a zip
 * holding a compiled-XML manifest with the same chunk layout `aapt2` writes. The reader was also
 * run by hand against the three real release APKs (v1.10.0 / 1.10.1 / 1.10.2 -> 18 / 19 / 20).
 */
const require = createRequire(import.meta.url);

const apk = require('../../scripts/lib/apk-version.js') as {
  VERSION_CODE_ATTR: number;
  readZipEntry: (zip: Buffer, name: string) => Buffer;
  readVersionCodeFromManifest: (axml: Buffer) => number;
  readApkVersionCode: (file: Buffer) => number;
};

const VERSION_NAME_ATTR = 0x0101021c;
const TYPE_INT_DEC = 0x10;
const TYPE_STRING = 0x03;

const u16 = (n: number) => {
  const b = Buffer.alloc(2);
  b.writeUInt16LE(n);
  return b;
};
const u32 = (n: number) => {
  const b = Buffer.alloc(4);
  b.writeUInt32LE(n >>> 0);
  return b;
};

type Attr = { resourceId: number; dataType: number; data: number };

/** A compiled AndroidManifest.xml: file header, an (empty) string pool, a resource map, <manifest>. */
function buildManifest(attrs: Attr[], { withResourceMap = true } = {}): Buffer {
  const stringPool = Buffer.concat([u16(0x0001), u16(28), u32(28), Buffer.alloc(20)]);
  const resourceMap = Buffer.concat([
    u16(0x0180), u16(8), u32(8 + attrs.length * 4),
    ...attrs.map((a) => u32(a.resourceId)),
  ]);
  const attributes = attrs.map((a, index) =>
    Buffer.concat([u32(0xffffffff), u32(index), u32(0xffffffff), u16(8), Buffer.from([0, a.dataType]), u32(a.data)])
  );
  const startTag = Buffer.concat([
    u16(0x0102), u16(16), u32(16 + 20 + attrs.length * 20), u32(1), u32(0xffffffff),
    u32(0xffffffff), u32(0), u16(20), u16(20), u16(attrs.length), u16(0), u16(0), u16(0),
    ...attributes,
  ]);
  const chunks = withResourceMap ? [stringPool, resourceMap, startTag] : [stringPool, startTag];
  const body = Buffer.concat(chunks);
  return Buffer.concat([u16(0x0003), u16(8), u32(8 + body.length), body]);
}

/** A zip of the given entries, each stored (method 0) or deflated (method 8). */
function buildZip(entries: Array<{ name: string; data: Buffer; deflate?: boolean }>): Buffer {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const entry of entries) {
    const name = Buffer.from(entry.name, 'utf8');
    const stored = entry.deflate ? deflateRawSync(entry.data) : entry.data;
    const method = entry.deflate ? 8 : 0;
    // A local "extra" field of 4 bytes, like zipalign's padding: the reader must skip it.
    const extra = Buffer.alloc(4);
    const local = Buffer.concat([
      u32(0x04034b50), u16(20), u16(0), u16(method), u16(0), u16(0), u32(0),
      u32(stored.length), u32(entry.data.length), u16(name.length), u16(extra.length), name, extra, stored,
    ]);
    centrals.push(
      Buffer.concat([
        u32(0x02014b50), u16(20), u16(20), u16(0), u16(method), u16(0), u16(0), u32(0),
        u32(stored.length), u32(entry.data.length), u16(name.length), u16(0), u16(0), u16(0), u16(0), u32(0),
        u32(offset), name,
      ])
    );
    locals.push(local);
    offset += local.length;
  }
  const central = Buffer.concat(centrals);
  const end = Buffer.concat([
    u32(0x06054b50), u16(0), u16(0), u16(entries.length), u16(entries.length),
    u32(central.length), u32(offset), u16(0),
  ]);
  return Buffer.concat([...locals, central, end]);
}

const manifest21 = buildManifest([
  { resourceId: VERSION_NAME_ATTR, dataType: TYPE_STRING, data: 7 },
  { resourceId: apk.VERSION_CODE_ATTR, dataType: TYPE_INT_DEC, data: 21 },
]);
const decoy = { name: 'classes.dex', data: Buffer.from('dex\n035\0 not a manifest') };

describe('apk-version: versionCode straight from the APK', () => {
  it('reads android:versionCode from the manifest, whichever attribute it is', () => {
    expect(apk.readVersionCodeFromManifest(manifest21)).toBe(21);
    const codeFirst = buildManifest([
      { resourceId: apk.VERSION_CODE_ATTR, dataType: TYPE_INT_DEC, data: 20 },
      { resourceId: VERSION_NAME_ATTR, dataType: TYPE_STRING, data: 7 },
    ]);
    expect(apk.readVersionCodeFromManifest(codeFirst)).toBe(20);
  });

  it('finds the manifest among other entries, stored or deflated', () => {
    const stored = buildZip([decoy, { name: 'AndroidManifest.xml', data: manifest21 }]);
    const deflated = buildZip([decoy, { name: 'AndroidManifest.xml', data: manifest21, deflate: true }]);
    expect(apk.readApkVersionCode(stored)).toBe(21);
    expect(apk.readApkVersionCode(deflated)).toBe(21);
    // Control: the helper returns the entry it was asked for, not the first one.
    expect(apk.readZipEntry(stored, 'classes.dex').toString()).toContain('not a manifest');
  });

  it('matches the attribute by its framework id, never by position or by the first integer', () => {
    // android:versionCode is android.R.attr.versionCode; a neighbouring integer attribute
    // (compileSdkVersion here) must not be mistaken for it.
    expect(apk.VERSION_CODE_ATTR).toBe(0x0101021b);
    const other = buildManifest([
      { resourceId: 0x01010572, dataType: TYPE_INT_DEC, data: 36 },
      { resourceId: apk.VERSION_CODE_ATTR, dataType: TYPE_INT_DEC, data: 21 },
    ]);
    expect(apk.readVersionCodeFromManifest(other)).toBe(21);
  });

  it('fails with a reason, never a guess, on anything it cannot read', () => {
    expect(() => apk.readApkVersionCode(Buffer.from('this is not a zip file at all, just text'))).toThrow(/Not a zip file/);
    expect(() => apk.readApkVersionCode(buildZip([decoy]))).toThrow(/No AndroidManifest\.xml/);
    expect(() =>
      apk.readApkVersionCode(buildZip([{ name: 'AndroidManifest.xml', data: Buffer.from('<manifest/> plain text') }]))
    ).toThrow(/not compiled binary XML/);
    expect(() =>
      apk.readVersionCodeFromManifest(buildManifest([{ resourceId: VERSION_NAME_ATTR, dataType: TYPE_STRING, data: 7 }]))
    ).toThrow(/no android:versionCode/);
    expect(() =>
      apk.readVersionCodeFromManifest(
        buildManifest([{ resourceId: apk.VERSION_CODE_ATTR, dataType: TYPE_STRING, data: 3 }])
      )
    ).toThrow(/not an integer/);
    expect(() =>
      apk.readVersionCodeFromManifest(
        buildManifest([{ resourceId: apk.VERSION_CODE_ATTR, dataType: TYPE_INT_DEC, data: 0 }])
      )
    ).toThrow(/1 or more/);
    expect(() => apk.readVersionCodeFromManifest(buildManifest([], { withResourceMap: false }))).toThrow(
      /no resource map/
    );
  });
});
