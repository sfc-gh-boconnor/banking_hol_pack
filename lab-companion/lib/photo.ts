// Photo limits shared by the browser (which shrinks) and the server (which checks). No server imports.

export const PHOTO_PX = 256
export const THUMB_PX = 64
/** What the browser aims for. */
export const PHOTO_TARGET_BYTES = 40 * 1024
export const THUMB_TARGET_BYTES = 8 * 1024
/** What the server accepts. */
export const PHOTO_MAX_BYTES = 64 * 1024
export const THUMB_MAX_BYTES = 8 * 1024

/** True when the bytes start with a JPEG signature (FF D8 FF) and end with the end marker (FF D9). */
export function isJpeg(b: Uint8Array): boolean {
  return b.length > 4 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff && b[b.length - 2] === 0xff && b[b.length - 1] === 0xd9
}

/** Decodes a base64 string (no data: prefix) and checks it is a JPEG within the limit. */
export function checkJpegBase64(b64: unknown, maxBytes: number, what: string): { ok: true; base64: string; bytes: number } | { ok: false; error: string } {
  if (typeof b64 !== "string" || !/^[A-Za-z0-9+/]+={0,2}$/.test(b64)) return { ok: false, error: `${what} isn't valid base64` }
  const bytes = Buffer.from(b64, "base64")
  if (bytes.length > maxBytes) return { ok: false, error: `${what} is ${Math.round(bytes.length / 1024)} KB, over the ${Math.round(maxBytes / 1024)} KB limit` }
  if (!isJpeg(bytes)) return { ok: false, error: `${what} must be a JPEG` }
  return { ok: true, base64: b64, bytes: bytes.length }
}

export const IMAGE_MAX_BYTES = 3 * 1024 * 1024
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]

/** Checks a base64 PNG for a picture slide and its size. Returns the problem, or null when it is fine. */
export function checkPng(b64: unknown): string | null {
  if (typeof b64 !== "string" || !/^[A-Za-z0-9+/]+={0,2}$/.test(b64)) return "The picture isn't valid base64"
  const bytes = Buffer.from(b64, "base64")
  if (bytes.length > IMAGE_MAX_BYTES) return `The picture is ${(bytes.length / 1048576).toFixed(1)} MB, over the ${IMAGE_MAX_BYTES / 1048576} MB limit`
  if (bytes.length < 100 || !PNG_SIGNATURE.every((b, i) => bytes[i] === b)) return "The picture must be a PNG"
  return null
}
