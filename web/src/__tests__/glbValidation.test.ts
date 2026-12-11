import { describe, it, expect } from 'vitest';
import { checkGlbHeader, concatChunks, GLB_MAX_BYTES } from '@/lib/glbValidation';

/**
 * Web mirror of Android's `GlbValidationTest`. Same rules, same order.
 *
 * There is no build-time link between `glbValidation.ts` and `util/GlbValidation.kt` — these tests
 * and Android's are the link, which is exactly the arrangement `passwordPolicy.ts` /
 * `PasswordPolicy.kt` already use. If one side's rules change, change both in the same pass.
 */

const header = (
  opts: { magic?: number; version?: number; declaredLength?: number; bytes?: number } = {}
) => {
  const buf = new Uint8Array(opts.bytes ?? 12);
  if (buf.byteLength >= 12) {
    const view = new DataView(buf.buffer);
    view.setUint32(0, opts.magic ?? 0x46546c67, true);
    view.setUint32(4, opts.version ?? 2, true);
    view.setUint32(8, opts.declaredLength ?? 64, true);
  }
  return buf;
};

describe('checkGlbHeader — accepts', () => {
  it('a well-formed GLB whose declared length matches the body', () => {
    expect(checkGlbHeader(header({ declaredLength: 64 }), 64)).toEqual({ ok: true });
  });

  it('a declared length shorter than the body (trailing bytes are not our problem here)', () => {
    expect(checkGlbHeader(header({ declaredLength: 32 }), 64)).toEqual({ ok: true });
  });

  it('a version above 2', () => {
    expect(checkGlbHeader(header({ version: 3 }), 64)).toEqual({ ok: true });
  });

  it('an unknown total size, skipping the length checks rather than guessing', () => {
    expect(checkGlbHeader(header({ declaredLength: 5_000_000 }), null)).toEqual({ ok: true });
  });
});

describe('checkGlbHeader — rejects', () => {
  it('a body shorter than a header', () => {
    const res = checkGlbHeader(header(), 8);
    expect(res.ok).toBe(false);
    expect(res.ok === false && res.reason).toContain('shorter than a GLB header');
  });

  it('a body larger than the cap', () => {
    const res = checkGlbHeader(header(), GLB_MAX_BYTES + 1);
    expect(res.ok).toBe(false);
    expect(res.ok === false && res.reason).toContain('larger than the');
  });

  it('a truncated header even when the declared total looks fine', () => {
    const res = checkGlbHeader(new Uint8Array([0x67, 0x6c, 0x54]), 64);
    expect(res.ok).toBe(false);
    expect(res.ok === false && res.reason).toContain('could only read 3 header bytes');
  });

  it('HTML served with a 200', () => {
    const html = new TextEncoder().encode('<!DOCTYPE html><html><body>error</body></html>');
    const res = checkGlbHeader(html, html.byteLength);
    expect(res.ok).toBe(false);
    expect(res.ok === false && res.reason).toContain('bad magic');
  });

  it('glTF version 1', () => {
    const res = checkGlbHeader(header({ version: 1 }), 64);
    expect(res.ok).toBe(false);
    expect(res.ok === false && res.reason).toContain('version 1');
  });

  it('a zero declared length', () => {
    const res = checkGlbHeader(header({ declaredLength: 0 }), 64);
    expect(res.ok).toBe(false);
    expect(res.ok === false && res.reason).toContain('declares 0 bytes');
  });

  it('a header claiming more bytes than the body holds', () => {
    const res = checkGlbHeader(header({ declaredLength: 500 }), 64);
    expect(res.ok).toBe(false);
    expect(res.ok === false && res.reason).toContain('but body is 64');
  });
});

// Android's suite pins this and the reason generalises: a body that is not a GLB at all must be
// rejected for its MAGIC, not for a version or length parsed out of unrelated bytes. Otherwise the
// reported reason sends whoever reads the log somewhere useless.
describe('checkGlbHeader — check order', () => {
  it('blames the magic, not the version, for non-GLB bytes that also decode to version 0', () => {
    const junk = new Uint8Array(12); // all zeroes: magic 0, version 0, length 0
    const res = checkGlbHeader(junk, 12);
    expect(res.ok).toBe(false);
    expect(res.ok === false && res.reason).toContain('bad magic');
    expect(res.ok === false && res.reason).not.toContain('version');
  });

  it('blames the size before reading any bytes at all', () => {
    const res = checkGlbHeader(new Uint8Array(0), 4);
    expect(res.ok).toBe(false);
    expect(res.ok === false && res.reason).toContain('shorter than a GLB header');
  });
});

describe('concatChunks', () => {
  it('joins split chunks up to the requested length', () => {
    const out = concatChunks([new Uint8Array([1, 2]), new Uint8Array([3, 4]), new Uint8Array([5])], 5);
    expect(Array.from(out)).toEqual([1, 2, 3, 4, 5]);
  });

  it('stops at the requested length when more was buffered', () => {
    const out = concatChunks([new Uint8Array([1, 2, 3, 4, 5, 6])], 3);
    expect(Array.from(out)).toEqual([1, 2, 3]);
  });

  it('zero-pads when the chunks fall short, so a short read stays short', () => {
    // The caller decides what a short read means; this must not silently fabricate a valid header.
    const out = concatChunks([new Uint8Array([1, 2])], 4);
    expect(Array.from(out)).toEqual([1, 2, 0, 0]);
  });
});
