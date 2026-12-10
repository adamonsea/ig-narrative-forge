import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { safeLink, safeColour, safeItem } from './safeOutput.ts';

Deno.test('only http(s) links survive', () => {
  assertEquals(safeLink('javascript:alert(1)'), null);
  assertEquals(safeLink('data:text/html,<script>'), null);
  assertEquals(safeLink('manual-upload-123'), null);
  assertEquals(safeLink('https://example.com/a?b=1'), 'https://example.com/a?b=1');
});
Deno.test('quotes cannot break out of an attribute', () => {
  const v = safeLink('https://x.com/" onmouseover="alert(1)')!;
  assertEquals(/["'<> ]/.test(v), false);
});
Deno.test('colours are hex only', () => {
  assertEquals(safeColour('#22385a'), '#22385a');
  assertEquals(safeColour('red;background:url(javascript:x)'), '#3b82f6');
});
Deno.test('items drop bad links and ids', () => {
  const s = safeItem({ id: 'x" onclick="y', url: 'javascript:1', image_url: 'https://a.com/i.png' });
  assertEquals([s.id, s.url, s.image_url], ['', null, 'https://a.com/i.png']);
});
