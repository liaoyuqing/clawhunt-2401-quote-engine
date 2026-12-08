import { describe, expect, it } from 'vitest';
import { computeQuote, DEFAULT_RULE_SET } from '../src/quote';
import type { PaymentCycle, QuoteInput } from '../src/quote';

/** AC3：租期 6 个月时，首年金额必须等于合同总额。 */
interface SixMonthCase {
  name: string;
  input: QuoteInput;
}

function makeInput(paymentCycle: PaymentCycle, manualDiscountBps: number, extraFreeDays: number): QuoteInput {
  return {
    orgId: 'org-demo-001',
    siteId: 'site-demo-001',
    lines: [{ lineId: 'line-1', productType: 'open_desk', quantity: 12 }],
    termMonths: 6,
    paymentCycle,
    startDate: '2026-04-01',
    manualDiscountBps,
    extraFreeDays
  };
}

const cases: SixMonthCase[] = [
  { name: '月付 · 无手工折扣', input: makeInput('monthly', 0, 0) },
  { name: '季付 · 手工 300 bps', input: makeInput('quarterly', 300, 0) },
  { name: '半年付 · 手工 1000 bps · 额外免租 10 天', input: makeInput('semiannual', 1000, 10) },
  { name: '年付 · 手工 5000 bps（顶格折扣）', input: makeInput('annual', 5000, 0) },
  { name: '月付 · 额外免租 60 天（被租期天数截断）', input: makeInput('monthly', 0, 60) }
];

describe('AC3 租期 6 个月：首年金额 = 合同总额', () => {
  for (const testCase of cases) {
    it(testCase.name, () => {
      const quote = computeQuote(DEFAULT_RULE_SET, testCase.input);
      expect(quote.termMonths).toBe(6);
      expect(quote.firstYearMonths).toBe(6);
      expect(quote.firstYearAmountCents).toBe(quote.contractTotalCents);
    });
  }

  it('核算表 C02 也满足（6 个月 · 季付 · 8 个开放工位）', () => {
    const quote = computeQuote(DEFAULT_RULE_SET, {
      orgId: 'org-demo-001',
      siteId: 'site-demo-001',
      lines: [{ productType: 'open_desk', quantity: 8 }],
      termMonths: 6,
      paymentCycle: 'quarterly',
      startDate: '2026-04-01',
      manualDiscountBps: 0,
      extraFreeDays: 0
    });
    expect(quote.contractTotalCents).toBe(5673600);
    expect(quote.firstYearAmountCents).toBe(5673600);
  });
});
