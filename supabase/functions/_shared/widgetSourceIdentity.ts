import { SOURCE_ALIASES } from './publisherNames.ts';

/** A story always keeps its real publication, never an old embed's selection alias. */
export function widgetSourceKey(name: string | null): string | null {
  return name ? name.trim().toLowerCase() : null;
}

/** Compatibility aliases apply only to existing featured selections, not source identities. */
export function widgetSourceList(raw: string | null, legacyFeatured = false): string[] {
  return (raw || '').slice(0, 600).split(',')
    .map(n => n.trim().toLowerCase())
    .map(n => legacyFeatured ? (SOURCE_ALIASES[n] || n) : n)
    .filter(n => n.length > 0 && n.length <= 80)
    .slice(0, 25);
}