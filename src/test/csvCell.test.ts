import { describe, expect, it } from 'vitest';
import { csvCell } from '@/lib/csvCell';

describe('csvCell', () => {
  it('neutralises formula-leading values', () => {
    expect(csvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
    expect(csvCell('+1')).toBe(`"'+1"`);
    expect(csvCell('@sum')).toBe(`"'@sum"`);
  });
  it('quotes ordinary values unchanged', () => {
    expect(csvCell('Anna')).toBe('"Anna"');
    expect(csvCell(null)).toBe('""');
  });
});
