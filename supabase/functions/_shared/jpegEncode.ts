/**
 * The JPG copy of a picture made in our own code (edge functions only): decode WebP, PNG or JPEG, scale the
 * longest side down to SHARE.maxSide, and write a progressive sRGB JPEG, stepping the quality down until it is
 * under SHARE.maxBytes. Pure pixel work: no image model, no storage conversion. Returns null when it can't, and
 * the caller falls back. The codecs are small WebAssembly files fetched once per cold start.
 */
import decodeWebp, { init as initWebp } from 'npm:@jsquash/webp@1.4.0/decode.js';
import decodePng, { init as initPng } from 'npm:@jsquash/png@3.0.1/decode.js';
import decodeJpeg, { init as initJpegDec } from 'npm:@jsquash/jpeg@1.6.0/decode.js';
import encodeJpeg, { init as initJpegEnc } from 'npm:@jsquash/jpeg@1.6.0/encode.js';
import resize, { initResize } from 'npm:@jsquash/resize@2.1.0';
import { SHARE, type ShareEncoder } from './sharePicture.ts';

const CDN = 'https://cdn.jsdelivr.net/npm/';
const ready = new Map<string, Promise<unknown>>();
const once = (file: string, init: (m: WebAssembly.Module) => Promise<unknown>) => {
  if (!ready.has(file)) {
    ready.set(file, (async () => {
      const res = await fetch(CDN + file, { signal: AbortSignal.timeout(10_000) });
      if (!res.ok) throw new Error('codec unavailable');
      await init(await WebAssembly.compile(await res.arrayBuffer()));
    })().catch((e) => { ready.delete(file); throw e; }));
  }
  return ready.get(file)!;
};

/** What the bytes really are, whatever the file is called. */
export function pictureKind(b: Uint8Array): 'webp' | 'png' | 'jpeg' | null {
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'png';
  if (b[0] === 0xff && b[1] === 0xd8) return 'jpeg';
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return 'webp';
  return null;
}

export const encodeShareJpeg: ShareEncoder = async (bytes) => {
  try {
    const kind = pictureKind(bytes);
    if (!kind) return null;
    const buf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
    let img: ImageData;
    if (kind === 'webp') { await once('@jsquash/webp@1.4.0/codec/dec/webp_dec.wasm', initWebp as never); img = await decodeWebp(buf); }
    else if (kind === 'png') { await once('@jsquash/png@3.0.1/codec/pkg/squoosh_png_bg.wasm', initPng as never); img = await decodePng(buf); }
    else { await once('@jsquash/jpeg@1.6.0/codec/dec/mozjpeg_dec.wasm', initJpegDec as never); img = await decodeJpeg(buf); }
    const scale = Math.min(1, SHARE.maxSide / Math.max(img.width, img.height));
    if (scale < 1) {
      await once('@jsquash/resize@2.1.0/lib/resize/pkg/squoosh_resize_bg.wasm', initResize as never);
      img = await resize(img, { width: Math.max(1, Math.round(img.width * scale)), height: Math.max(1, Math.round(img.height * scale)) });
    }
    await once('@jsquash/jpeg@1.6.0/codec/enc/mozjpeg_enc.wasm', initJpegEnc as never);
    for (const quality of SHARE.qualities) {
      const out = new Uint8Array(await encodeJpeg(img, { quality, progressive: true }));
      if (out.length <= SHARE.maxBytes) return { bytes: out, width: img.width, height: img.height };
    }
  } catch { /* the caller falls back */ }
  return null;
};
