/**
 * Reads `versionCode` straight out of a built APK (QA #20 review).
 *
 * **Why the artefact and not an argument.** `appConfig/android.latestVersionCode` is the one number
 * that decides whether the Android version gate can lock a customer out: Android never blocks a
 * build at or above it, so it has to be the published APK's REAL versionCode. Typed by hand it can
 * overstate the build (`22` for an APK that is `21`), and then every gated install is blocked and
 * its Download button serves the same blocked build again. The APK itself cannot be mistyped.
 *
 * An APK is a zip whose `AndroidManifest.xml` is compiled binary XML (AXML). This reads only what
 * it needs and nothing else:
 *   1. the zip's central directory, to find the manifest entry;
 *   2. the AXML resource map, which gives each attribute NAME its framework resource id;
 *   3. the first start tag (`<manifest>`), for the attribute whose id is `android:versionCode`.
 * No string decoding is needed, which is why `versionName` is not read here -- `publish-apk.js`
 * takes that from `--version` and the file name.
 *
 * Checked 2026-10-01 against the three real release APKs (v1.10.0 / 1.10.1 / 1.10.2 -> 18 / 19 /
 * 20); `src/__tests__/apkVersion.test.ts` pins it on a synthetic APK built in the test.
 *
 * Zip64 is not handled: an APK over 4 GiB cannot be installed anyway.
 */

'use strict';

const zlib = require('node:zlib');

const EOCD_SIGNATURE = 0x06054b50;
const CENTRAL_SIGNATURE = 0x02014b50;
const LOCAL_SIGNATURE = 0x04034b50;
const MANIFEST_NAME = 'AndroidManifest.xml';

const AXML_FILE = 0x0003;
const AXML_RESOURCE_MAP = 0x0180;
const AXML_START_TAG = 0x0102;
/** `android:versionCode` in the framework's attribute table (`android.R.attr.versionCode`). */
const VERSION_CODE_ATTR = 0x0101021b;
/** The typed-value kinds an integer attribute is compiled to. */
const TYPE_INT_DEC = 0x10;
const TYPE_INT_HEX = 0x11;

/** The raw bytes of one named entry in a zip buffer, inflated if it was deflated. */
function readZipEntry(zip, name) {
  // The end-of-central-directory record is the last thing in the file, followed only by an
  // optional comment of at most 65535 bytes.
  const earliest = Math.max(0, zip.length - 22 - 0xffff);
  let eocd = -1;
  for (let i = zip.length - 22; i >= earliest; i -= 1) {
    if (zip.readUInt32LE(i) === EOCD_SIGNATURE) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error('Not a zip file: no end-of-central-directory record.');

  const entryCount = zip.readUInt16LE(eocd + 10);
  let offset = zip.readUInt32LE(eocd + 16);
  for (let n = 0; n < entryCount; n += 1) {
    if (offset + 46 > zip.length || zip.readUInt32LE(offset) !== CENTRAL_SIGNATURE) {
      throw new Error('Corrupt zip: bad central directory entry.');
    }
    const method = zip.readUInt16LE(offset + 10);
    const compressedSize = zip.readUInt32LE(offset + 20);
    const nameLength = zip.readUInt16LE(offset + 28);
    const extraLength = zip.readUInt16LE(offset + 30);
    const commentLength = zip.readUInt16LE(offset + 32);
    const localOffset = zip.readUInt32LE(offset + 42);
    const entryName = zip.toString('utf8', offset + 46, offset + 46 + nameLength);
    if (entryName === name) {
      if (localOffset + 30 > zip.length || zip.readUInt32LE(localOffset) !== LOCAL_SIGNATURE) {
        throw new Error(`Corrupt zip: bad local header for ${name}.`);
      }
      // The local header carries its OWN name/extra lengths, which may differ from the central ones.
      const start =
        localOffset + 30 + zip.readUInt16LE(localOffset + 26) + zip.readUInt16LE(localOffset + 28);
      const data = zip.subarray(start, start + compressedSize);
      if (method === 0) return data;
      if (method === 8) return zlib.inflateRawSync(data);
      throw new Error(`Unsupported zip compression method ${method} for ${name}.`);
    }
    offset += 46 + nameLength + extraLength + commentLength;
  }
  throw new Error(`No ${name} in this file -- is it an APK?`);
}

/** `android:versionCode` from a compiled (binary) AndroidManifest.xml. */
function readVersionCodeFromManifest(axml) {
  if (axml.length < 8 || axml.readUInt16LE(0) !== AXML_FILE) {
    throw new Error('AndroidManifest.xml is not compiled binary XML.');
  }
  let resourceIds = null;
  let offset = axml.readUInt16LE(2);
  while (offset + 8 <= axml.length) {
    const type = axml.readUInt16LE(offset);
    const headerSize = axml.readUInt16LE(offset + 2);
    const size = axml.readUInt32LE(offset + 4);
    if (size < 8 || offset + size > axml.length) throw new Error('Corrupt AndroidManifest.xml chunk.');

    if (type === AXML_RESOURCE_MAP) {
      resourceIds = [];
      for (let p = offset + headerSize; p + 4 <= offset + size; p += 4) resourceIds.push(axml.readUInt32LE(p));
    } else if (type === AXML_START_TAG) {
      // The first start tag is <manifest>; versionCode lives nowhere else.
      if (!resourceIds) throw new Error('AndroidManifest.xml has no resource map before its first tag.');
      const body = offset + headerSize;
      const attributeStart = axml.readUInt16LE(body + 8);
      const attributeSize = axml.readUInt16LE(body + 10);
      const attributeCount = axml.readUInt16LE(body + 12);
      for (let a = 0; a < attributeCount; a += 1) {
        const at = body + attributeStart + a * attributeSize;
        const nameIndex = axml.readUInt32LE(at + 4);
        if (resourceIds[nameIndex] !== VERSION_CODE_ATTR) continue;
        const dataType = axml.readUInt8(at + 15);
        if (dataType !== TYPE_INT_DEC && dataType !== TYPE_INT_HEX) {
          throw new Error(`android:versionCode is not an integer (typed value 0x${dataType.toString(16)}).`);
        }
        const value = axml.readUInt32LE(at + 16);
        if (value < 1) throw new Error(`android:versionCode must be 1 or more, got ${value}.`);
        return value;
      }
      throw new Error('The <manifest> tag has no android:versionCode.');
    }
    offset += size;
  }
  throw new Error('AndroidManifest.xml has no <manifest> tag.');
}

/** The `versionCode` of an APK held in memory. Throws, with a reason, on anything it cannot read. */
function readApkVersionCode(apk) {
  return readVersionCodeFromManifest(readZipEntry(apk, MANIFEST_NAME));
}

module.exports = { VERSION_CODE_ATTR, readZipEntry, readVersionCodeFromManifest, readApkVersionCode };
