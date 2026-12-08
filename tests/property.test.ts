import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { computeQuote, DEFAULT_RULE_SET } from '../src/quote';
import type { PaymentCycle, QuoteInput } from '../src/quote';

/** AC2：1000 个随机样例，固定种子，保证可复现。 */
const RUNS = 1000;
const SEED = 20261208;

const productTypes = DEFAULT_RULE_SET.products.map((product) => product.productType);
const paymentCycles = DEFAULT_RULE_SET.paymentCycles.map((item) => item.cycle);
const startDates = ['2026-01-01', '2026-02-15', '2026-06-30', '2026-12-31'];

const lineArb = fc.record({
  productType: fc.constantFrom(...productTypes),
  quantity: fc.integer({ min: 1, max: 200 })
});

const inputArb: fc.Arbitrary<QuoteInput> = fc.record({
  orgId: fc.constant('org-demo-001'),
  siteId: fc.constant('site-demo-001'),
  lines: fc.array(lineArb, { minLength: 1, maxLength: 3 }),
  termMonths: fc.integer({ min: 1, max: 60 }),
  paymentCycle: fc.constantFrom(...paymentCycles) as fc.Arbitrary<PaymentCycle>,
  startDate: fc.constantFrom(...startDates),
  manualDiscountBps: fc.integer({ min: 0, max: 5000 }),
  extraFreeDays: fc.integer({ min: 0, max: 60 })
});

function amounts(quote: ReturnType<typeof computeQuote>): number[] {
  return [
    quote.standardMonthlyCents,
    quote.ruleMonthlyCents,
    quote.dealMonthlyCents,
    quote.dailyRentCents,
    quote.contractTotalCents,
    quote.ruleContractTotalCents,
    quote.firstYearAmountCents,
    quote.depositCents,
    quote.concessionBps,
    ...quote.lines.map((line) => line.dealUnitPriceCents)
  ];
}

describe('AC2 属性测试（fast-check，1000 个随机样例）', () => {
  it('金额非负、全部为整数分，且同一输入可重复复算', () => {
    let runs = 0;
    fc.assert(
      fc.property(inputArb, (input) => {
        runs += 1;
        const quote = computeQuote(DEFAULT_RULE_SET, input);
        const again = computeQuote(DEFAULT_RULE_SET, input);
        expect(again).toEqual(quote);
        for (const value of amounts(quote)) {
          expect(Number.isInteger(value)).toBe(true);
          expect(value).toBeGreaterThanOrEqual(0);
        }
        expect(quote.freeDays.effectiveFreeDays).toBeGreaterThanOrEqual(0);
        expect(quote.freeDays.effectiveFreeDays).toBeLessThanOrEqual(365);
      }),
      { numRuns: RUNS, seed: SEED }
    );
    expect(runs).toBe(RUNS);
  });

  it('让利率随 manual_discount_bps 单调不减（成交月租单调不增）', () => {
    let runs = 0;
    fc.assert(
      fc.property(inputArb, fc.integer({ min: 0, max: 5000 }), fc.integer({ min: 0, max: 5000 }), (input, a, b) => {
        runs += 1;
        const low = Math.min(a, b);
        const high = Math.max(a, b);
        const lower = computeQuote(DEFAULT_RULE_SET, { ...input, manualDiscountBps: low });
        const higher = computeQuote(DEFAULT_RULE_SET, { ...input, manualDiscountBps: high });
        expect(higher.dealMonthlyCents).toBeLessThanOrEqual(lower.dealMonthlyCents);
        expect(higher.concessionBps).toBeGreaterThanOrEqual(lower.concessionBps);
      }),
      { numRuns: RUNS, seed: SEED }
    );
    expect(runs).toBe(RUNS);
  });

  it('首年金额不超过合同总额', () => {
    let runs = 0;
    fc.assert(
      fc.property(inputArb, (input) => {
        runs += 1;
        const quote = computeQuote(DEFAULT_RULE_SET, input);
        expect(quote.firstYearAmountCents).toBeLessThanOrEqual(quote.contractTotalCents);
      }),
      { numRuns: RUNS, seed: SEED }
    );
    expect(runs).toBe(RUNS);
  });
});
