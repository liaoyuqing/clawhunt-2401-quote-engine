import { describe, expect, it } from 'vitest';
import { computeQuote, DEFAULT_RULE_SET, LIMITS, QuoteInputError } from '../src/quote';
import type { QuoteInput, RuleSet } from '../src/quote';

const BASE: QuoteInput = {
  lines: [{ productType: 'open_desk', quantity: 4 }],
  termMonths: 12,
  paymentCycle: 'annual',
  startDate: '2026-03-01',
  manualDiscountBps: 0,
  extraFreeDays: 0
};

function expectError(input: QuoteInput, code: string): void {
  try {
    computeQuote(DEFAULT_RULE_SET, input);
    throw new Error('预期抛错但没有');
  } catch (error) {
    expect(error).toBeInstanceOf(QuoteInputError);
    expect((error as QuoteInputError).code).toBe(code);
  }
}

describe('输入校验', () => {
  it('未知产品', () => {
    expectError({ ...BASE, lines: [{ productType: 'vip_room', quantity: 1 }] }, 'unknown_product');
  });

  it('数量为 0 或超限', () => {
    expectError({ ...BASE, lines: [{ productType: 'open_desk', quantity: 0 }] }, 'invalid_input');
    expectError({ ...BASE, lines: [{ productType: 'open_desk', quantity: LIMITS.maxQuantity + 1 }] }, 'invalid_input');
  });

  it('租期越界', () => {
    expectError({ ...BASE, termMonths: 0 }, 'invalid_input');
    expectError({ ...BASE, termMonths: LIMITS.maxTermMonths + 1 }, 'invalid_input');
  });

  it('手工折扣与额外免租越界', () => {
    expectError({ ...BASE, manualDiscountBps: 5001 }, 'invalid_input');
    expectError({ ...BASE, manualDiscountBps: -1 }, 'invalid_input');
    expectError({ ...BASE, extraFreeDays: 61 }, 'invalid_input');
  });

  it('起租日格式非法', () => {
    expectError({ ...BASE, startDate: '2026-02-30' }, 'invalid_input');
    expectError({ ...BASE, startDate: '20260201' }, 'invalid_input');
  });

  it('工位号数量与数量不一致或重复', () => {
    expectError({ ...BASE, lines: [{ productType: 'open_desk', quantity: 4, unitIds: ['A-1', 'A-2'] }] }, 'invalid_input');
    expectError({ ...BASE, lines: [{ productType: 'open_desk', quantity: 2, unitIds: ['A-1', 'A-1'] }] }, 'invalid_input');
  });

  it('规则表未配置的付款周期', () => {
    expectError({ ...BASE, paymentCycle: 'biennial' as QuoteInput['paymentCycle'] }, 'unsupported_payment_cycle');
  });

  it('工位号合法时原样回显', () => {
    const quote = computeQuote(DEFAULT_RULE_SET, { ...BASE, lines: [{ productType: 'open_desk', quantity: 2, unitIds: ['W-01', 'W-02'] }] });
    expect(quote.lines[0]?.unitIds).toEqual(['W-01', 'W-02']);
  });
});

describe('规则表校验', () => {
  it('产品重复或单价非正', () => {
    const duplicated: RuleSet = { ...DEFAULT_RULE_SET, products: [DEFAULT_RULE_SET.products[0]!, DEFAULT_RULE_SET.products[0]!] };
    expect(() => computeQuote(duplicated, BASE)).toThrow(QuoteInputError);
    const zeroPrice: RuleSet = { ...DEFAULT_RULE_SET, products: [{ ...DEFAULT_RULE_SET.products[0]!, listPriceCents: 0 }] };
    expect(() => computeQuote(zeroPrice, BASE)).toThrow(QuoteInputError);
  });
});

describe('免租与金额边界', () => {
  const richFreeDays: RuleSet = {
    ...DEFAULT_RULE_SET,
    freeDays: { perTermMonths: 12, freeDays: 400, maxFreeDays: 400 }
  };

  it('总免租超过 365 天时按 365 天封顶', () => {
    const quote = computeQuote(richFreeDays, { ...BASE, extraFreeDays: 60 });
    expect(quote.freeDays.requestedFreeDays).toBe(460);
    expect(quote.freeDays.effectiveFreeDays).toBe(365);
    expect(quote.freeDays.cappedBy).toBe('max_365_days');
  });

  it('短租期时免租天数被租期天数截断', () => {
    const quote = computeQuote(DEFAULT_RULE_SET, { ...BASE, termMonths: 1, extraFreeDays: 60 });
    expect(quote.freeDays.leaseDays).toBe(30);
    expect(quote.freeDays.effectiveFreeDays).toBe(30);
    expect(quote.freeDays.cappedBy).toBe('lease_days');
    expect(quote.freeDays.freePeriod).toEqual({ startDate: '2026-03-01', endDateExclusive: '2026-03-31' });
  });

  it('免租吃满租期时合同总额仍非负', () => {
    const tiny: RuleSet = {
      ...DEFAULT_RULE_SET,
      products: [{ productType: 'open_desk', displayName: '开放工位', listPriceCents: 60, floorPriceCents: 10, unitLabel: '工位' }],
      freeDays: { perTermMonths: 12, freeDays: 365, maxFreeDays: 365 }
    };
    const quote = computeQuote(tiny, { ...BASE, lines: [{ productType: 'open_desk', quantity: 1 }], extraFreeDays: 60 });
    expect(quote.contractTotalCents).toBe(0);
    expect(quote.firstYearAmountCents).toBe(0);
    expect(quote.concessionBps).toBe(0);
  });
});
