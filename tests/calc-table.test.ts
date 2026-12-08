import { describe, expect, it } from 'vitest';
import { computeQuote, DEFAULT_RULE_SET } from '../src/quote';
import type { PaymentCycle, QuoteInput } from '../src/quote';
import table from '../docs/checks/calc-table.json';

interface CaseExpect {
  standardMonthlyCents: number;
  discount: { termBps: number; paymentBps: number; quantityBps: number; totalBps: number };
  ruleMonthlyCents: number;
  dealMonthlyCents: number;
  ruleContractTotalCents: number;
  freeDays: { ruleGiftRawDays: number; ruleGiftDays: number; effectiveFreeDays: number; cappedBy: string; leaseDays: number };
  dailyRentCents: number;
  contractTotalCents: number;
  firstYearAmountCents: number;
  depositCents: number;
  concessionBps: number;
  belowFloor: boolean;
  lines: Array<{ lineId: string; dealUnitPriceCents: number; belowFloor: boolean }>;
}

interface CalcCase {
  id: string;
  title: string;
  input: {
    termMonths: number;
    paymentCycle: PaymentCycle;
    startDate: string;
    manualDiscountBps: number;
    extraFreeDays: number;
    lines: Array<{ productType: string; quantity: number }>;
  };
  expect: CaseExpect;
}

const cases = (table as { cases: CalcCase[] }).cases;

function toInput(testCase: CalcCase): QuoteInput {
  return {
    orgId: 'org-demo-001',
    siteId: 'site-demo-001',
    lines: testCase.input.lines,
    termMonths: testCase.input.termMonths,
    paymentCycle: testCase.input.paymentCycle,
    startDate: testCase.input.startDate,
    manualDiscountBps: testCase.input.manualDiscountBps,
    extraFreeDays: testCase.input.extraFreeDays
  };
}

describe('AC1 核算表：20 个用例逐分一致', () => {
  it('核算表恰好 20 条，编号连续', () => {
    expect(cases).toHaveLength(20);
    expect(cases.map((item) => item.id)).toEqual(Array.from({ length: 20 }, (_, i) => 'C' + String(i + 1).padStart(2, '0')));
  });

  for (const testCase of cases) {
    it(testCase.id + ' ' + testCase.title, () => {
      const quote = computeQuote(DEFAULT_RULE_SET, toInput(testCase));
      const expected = testCase.expect;

      expect(quote.standardMonthlyCents).toBe(expected.standardMonthlyCents);
      expect(quote.discount).toMatchObject(expected.discount);
      expect(quote.ruleMonthlyCents).toBe(expected.ruleMonthlyCents);
      expect(quote.dealMonthlyCents).toBe(expected.dealMonthlyCents);
      expect(quote.ruleContractTotalCents).toBe(expected.ruleContractTotalCents);
      expect(quote.freeDays.ruleGiftRawDays).toBe(expected.freeDays.ruleGiftRawDays);
      expect(quote.freeDays.ruleGiftDays).toBe(expected.freeDays.ruleGiftDays);
      expect(quote.freeDays.effectiveFreeDays).toBe(expected.freeDays.effectiveFreeDays);
      expect(quote.freeDays.cappedBy).toBe(expected.freeDays.cappedBy);
      expect(quote.freeDays.leaseDays).toBe(expected.freeDays.leaseDays);
      expect(quote.dailyRentCents).toBe(expected.dailyRentCents);
      expect(quote.contractTotalCents).toBe(expected.contractTotalCents);
      expect(quote.firstYearAmountCents).toBe(expected.firstYearAmountCents);
      expect(quote.depositCents).toBe(expected.depositCents);
      expect(quote.concessionBps).toBe(expected.concessionBps);
      expect(quote.belowFloor).toBe(expected.belowFloor);
      expect(quote.lines.map((line) => line.lineId)).toEqual(expected.lines.map((line) => line.lineId));
      expected.lines.forEach((line, index) => {
        expect(quote.lines[index]?.dealUnitPriceCents).toBe(line.dealUnitPriceCents);
        expect(quote.lines[index]?.belowFloor).toBe(line.belowFloor);
      });
      expect(quote.inputSnapshot).toEqual(toInput(testCase));
      expect(quote.ruleVersionId).toBe(DEFAULT_RULE_SET.ruleVersionId);
    });
  }
});
