import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

// Any code that reads links owners supply must use the redirect-checked fetch, never a raw fetch.
const FN = join(__dirname, '../../supabase/functions');
const SHARED = ['discovery-fallback.ts', 'ai-page-extractor.ts', 'universal-content-extractor.ts', 'newsquest-arc-client.ts', 'topicGather.ts', 'enhanced-scraping-strategies.ts', 'enhanced-retry-strategies.ts'].map(f => join(FN, '_shared', f));
const LINK_READERS = readdirSync(FN)
  .map(d => join(FN, d, 'index.ts'))
  .filter(f => existsSync(f) && /isPublicHttpUrl|fetchPublic/.test(readFileSync(f, 'utf8')));
// Fixed, trusted addresses only (literal https URLs, our own backend, the AI gateway).
const ALLOWED = /^\s*(['"]https:\/\/|`https:\/\/|`\$\{supabaseUrl\}|GATEWAY_URL|DEEPSEEK_URL)/;

describe('link safety', () => {
  for (const file of [...SHARED, ...LINK_READERS]) {
    it(`${file.split('functions/')[1]} never raw-fetches a supplied link`, () => {
      const src = readFileSync(file, 'utf8');
      const raw = [...src.matchAll(/await fetch\(([^\n]{0,40})/g)].map(m => m[1] ?? "").filter(a => !ALLOWED.test(a));
      expect(raw).toEqual([]);
    });
  }
});
