/** whats_on_page — a venue or listings page (JSON-LD → iCal/JSON feed → verified text). */
import type { EventReader, ReaderResult } from './types.ts';
import { normaliseForMatch } from '../extract.ts';
import { readWhatsOn } from '../read.ts';

async function sha1(s: string): Promise<string> {
  const d = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 20);
}

export const whatsOnPageReader: EventReader = {
  kind: 'whats_on_page',
  sourceApi: 'whats_on',
  externalId: (sourceId, key) => `${sourceId}:${key}`,
  detect: () => Promise.resolve(true), // the catch-all reader

  async read(url, prior, opts): Promise<ReaderResult> {
    const r = await readWhatsOn(url, prior, opts);
    const events = await Promise.all(r.events.map(async (e) => ({
      key: await sha1(`${normaliseForMatch(e.title)}|${e.start_date}|${e.start_time ?? ''}`),
      title: e.title,
      start_date: e.start_date,
      start_time: e.start_time,
      venue: e.venue,
      url: e.url,
      place: e.place ?? null,
      online: e.online ?? false,
      description: e.description ?? null,
      price: e.price ?? null,
      is_free: e.is_free ?? null,
      hint: e.hint ?? null,
      image: e.image ?? null,
      tags: e.tags ?? [],
      end_date: e.end_date ?? null,
      stable_key: e.source_id ? `wp:${e.source_id}` : null,
      run_start: e.run_start ?? null,
      source_subtitle: e.alt_title ?? null,
      legacy_url: e.alt_url ?? null,
    })));
    return { events, method: r.method, name: r.name, error: r.error ?? null, ...(r.partial ? { partial: true } : {}), ...(r.unchanged ? { unchanged: true } : {}), fingerprint: r.fingerprint ?? null, ...(r.reader ? { reader: r.reader } : {}) };
  },
};
