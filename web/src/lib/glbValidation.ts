/**
 * Structural validation of a GLB (binary glTF) before it is handed to a client as a model.
 *
 * **This is the web mirror of Android's `util/GlbValidation.kt`, and the rules are deliberately
 * identical** — same magic, same minimum version, same declared-length sanity check, run in the
 * same order. Android's tests pin that order for a reason worth repeating here: a body that is not
 * a GLB at all must be rejected for its *magic*, not for a version parsed out of unrelated bytes,
 * or the reported reason sends the reader somewhere useless.
 *
 * There is **no build-time link between the two files** — as with `passwordPolicy.ts` and
 * `PasswordPolicy.kt`, the tests on both sides are the link. Change them in the same pass.
 *
 * **One honest difference from Android, forced by the medium.** Android validates a complete file
 * on disk, so it always knows the true length. The proxy validates the *prefix of a stream* and
 * often only knows what upstream declared in `Content-Length`. So `totalBytes` is nullable here,
 * and the length cross-check is skipped — not silently weakened — when the size is genuinely
 * unknown. The magic and version checks, which are what actually catch an HTML error page served
 * with HTTP 200, need no length at all and are fully equivalent.
 *
 * This is a *cheap structural* check, not a parse: it reads the 12-byte header only. It catches
 * the failures that really happen — an error page with a 200 status, a truncated transfer, a
 * wrong-version asset — and deliberately does not inspect chunk contents or geometry.
 */

export type GlbCheck = { ok: true } | { ok: false; reason: string };

/** 100 MB, matching both the proxy's existing stream cap and Android's `GLB_MAX_BYTES`. */
export const GLB_MAX_BYTES = 100 * 1024 * 1024;

/** magic + version + total length, 4 bytes each, little-endian. */
export const GLB_HEADER_BYTES = 12;

/** "glTF" read as a little-endian uint32. */
const GLB_MAGIC = 0x46546c67;

const hex = (n: number) => `0x${(n >>> 0).toString(16)}`;

/**
 * The rules, with no I/O so they can be tested directly.
 *
 * @param header  Leading bytes of the body. Fewer than {@link GLB_HEADER_BYTES} is itself a
 *                rejection — a body too short to hold a header cannot be a model.
 * @param totalBytes Total size when known (upstream `Content-Length`, or the real count when the
 *                body ended inside the header). `null` means genuinely unknown, and the two
 *                length-dependent checks are then skipped rather than guessed at.
 */
export function checkGlbHeader(
  header: Uint8Array,
  totalBytes: number | null,
  maxBytes: number = GLB_MAX_BYTES
): GlbCheck {
  if (totalBytes !== null) {
    if (totalBytes < GLB_HEADER_BYTES) {
      return { ok: false, reason: `shorter than a GLB header (${totalBytes} bytes)` };
    }
    if (totalBytes > maxBytes) {
      return { ok: false, reason: `larger than the ${maxBytes} byte cap (${totalBytes} bytes)` };
    }
  }

  if (header.byteLength < GLB_HEADER_BYTES) {
    return { ok: false, reason: `could only read ${header.byteLength} header bytes` };
  }

  const view = new DataView(header.buffer, header.byteOffset, GLB_HEADER_BYTES);
  const magic = view.getUint32(0, true);
  const version = view.getUint32(4, true);
  const declaredLength = view.getUint32(8, true);

  if (magic !== GLB_MAGIC) {
    return { ok: false, reason: `bad magic ${hex(magic)}, expected ${hex(GLB_MAGIC)}` };
  }
  if (version < 2) {
    return { ok: false, reason: `glTF version ${version}, expected >= 2` };
  }
  if (declaredLength <= 0) {
    return { ok: false, reason: `header declares ${declaredLength} bytes` };
  }
  if (totalBytes !== null && declaredLength > totalBytes) {
    return {
      ok: false,
      reason: `header declares ${declaredLength} bytes but body is ${totalBytes}`,
    };
  }
  return { ok: true };
}

/** Joins buffered chunks into one array. Used to assemble the header from however many reads it took. */
export function concatChunks(chunks: Uint8Array[], totalBytes: number): Uint8Array {
  const out = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    if (offset >= totalBytes) break;
    const take = Math.min(chunk.byteLength, totalBytes - offset);
    out.set(chunk.subarray(0, take), offset);
    offset += take;
  }
  return out;
}
