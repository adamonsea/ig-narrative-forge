import { describe, it, expect } from 'vitest';
import { liveHeadline } from '@/lib/liveHeadline';

describe('liveHeadline', () => {
  it('shows the written headline, not the original title', () => {
    expect(liveHeadline({ title: 'Drink', slides: [{ slide_number: 2, content: 'Body' }, { slide_number: 1, content: 'Police seek dashcam footage after Polegate crash' }] }))
      .toBe('Police seek dashcam footage after Polegate crash');
  });
  it('falls back to the stored title when slides are not loaded', () => {
    expect(liveHeadline({ title: 'Original', slides: [] })).toBe('Original');
  });
});
