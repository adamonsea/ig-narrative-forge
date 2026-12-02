import { describe, expect, it } from 'vitest';
import { createSafeHTML, sanitizeContentWithLinks, sanitizeHtml } from '@/lib/sanitizer';

describe('story copy links', () => {
  it('does not turn visit the town into a website link', () => {
    const html = sanitizeContentWithLinks('Bosses were urged to visit the town.');
    expect(html).toBe('Bosses were urged to visit the town.');
    expect(html).not.toContain('href');
  });

  it('keeps website and telephone text without making them clickable', () => {
    const html = sanitizeContentWithLinks('Visit bbc.co.uk or call 01323 123456.');
    expect(html).toBe('Visit bbc.co.uk or call 01323 123456.');
    expect(html).not.toContain('<a');
  });

  it('removes stored inline links, preserving their text and emphasis', () => {
    const html = sanitizeContentWithLinks('<p><strong>See</strong> <a href="https://example.com">details</a>, <a href="tel:01323123456">call</a> or <a href="mailto:a@example.com">email</a>.</p>');
    expect(html).toBe('<p><strong>See</strong> details, call or email.</p>');
  });

  it('does not turn stored link metadata into clickable copy', () => {
    expect(sanitizeContentWithLinks('Gallery opens today.', [{ text: 'Gallery', url: 'https://example.com', start: 0, end: 7 }])).toBe('Gallery opens today.');
  });

  it('defaults rendered story HTML to no links', () => {
    expect(createSafeHTML('<a href="https://example.com">Details</a>').__html).toBe('Details');
  });

  it('keeps explicit link-enabled sanitisation available for separate source attribution', () => {
    const element = document.createElement('div');
    element.innerHTML = sanitizeHtml('<a href="https://example.com">Source</a>', true);
    expect(element.querySelector('a')?.getAttribute('href')).toBe('https://example.com');
  });
});