// run with: bun test ./src/lib/creditScaling.test.ts
import { describe, it, expect } from 'bun:test';
import { monthlyCostForIllustrations, scalingRows, CREDIT_PRICE_LIST } from './creditScaling';
import { PRO_MONTHLY_CREDITS, IMAGE_CREDIT_COSTS } from './billing';

describe('credit scaling estimates', () => {
  it('Pro includes 1,000 credits a month', () => {
    expect(PRO_MONTHLY_CREDITS).toBe(1000);
  });
  it('a Standard picture (Autopilot included) costs 1 credit, or 3 with reference pictures', () => {
    expect(IMAGE_CREDIT_COSTS.standard).toBe(1);
    expect(IMAGE_CREDIT_COSTS.standardWithReferences).toBe(3);
    expect(CREDIT_PRICE_LIST.find((r) => r.use.startsWith('Standard illustration ('))!.credits).toBe(1);
  });
  it('Pro at £15 covers 333 standard illustrations with reference pictures', () => {
    expect(monthlyCostForIllustrations(333)).toBe(15);
  });
  it('one more illustration needs a £12 top-up', () => {
    expect(monthlyCostForIllustrations(334)).toBe(27);
  });
  it('1,000 standard illustrations with reference pictures cost £63 a month', () => {
    expect(monthlyCostForIllustrations(1000)).toBe(63);
  });
  it('scaling table rows match the published price points', () => {
    expect(scalingRows().map((r) => [r.perMonth, r.cost])).toEqual([[333, 15], [499, 27], [665, 39], [831, 51], [1000, 63]]);
  });
  it('1,000 credits buy 52 premium illustrations and 33 audio briefings', () => {
    const find = (u: string) => CREDIT_PRICE_LIST.find((r) => r.use === u)!.perAllowance;
    expect(find('Premium illustration')).toBe(52);
    expect(find('Audio briefing')).toBe(33);
  });
});
