import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { computeQuote, DEFAULT_RULE_SET } from '../src/quote';
import App from '../src/ui/App';
import { buildInput, INITIAL_FORM } from '../src/ui/quoteForm';

function fieldInput(testId: string): HTMLInputElement {
  const wrapper = screen.getByTestId(testId);
  const input = wrapper.querySelector('input');
  if (!input) throw new Error('未找到输入框: ' + testId);
  return input as HTMLInputElement;
}

function setNumber(testId: string, value: string): void {
  const input = fieldInput(testId);
  fireEvent.change(input, { target: { value } });
  fireEvent.blur(input);
}

function centsOf(testId: string): number {
  const value = screen.getByTestId(testId).getAttribute('data-cents');
  return Number(value);
}

function bpsOf(testId: string): number {
  const value = screen.getByTestId(testId).getAttribute('data-bps');
  return Number(value);
}

async function recalc(): Promise<void> {
  await userEvent.click(screen.getByTestId('calc-button'));
}

describe('工作台界面（vitest + @testing-library/react）', () => {
  it('首屏按默认输入渲染，数值与引擎一致', () => {
    render(<App />);
    const expected = computeQuote(DEFAULT_RULE_SET, buildInput(INITIAL_FORM));
    expect(centsOf('standard-monthly')).toBe(expected.standardMonthlyCents);
    expect(centsOf('rule-monthly')).toBe(expected.ruleMonthlyCents);
    expect(centsOf('deal-monthly')).toBe(expected.dealMonthlyCents);
    expect(centsOf('contract-total')).toBe(expected.contractTotalCents);
    expect(centsOf('first-year')).toBe(expected.firstYearAmountCents);
    expect(bpsOf('concession')).toBe(expected.concessionBps);
    expect(screen.getByTestId('line-table').querySelectorAll('tbody tr')).toHaveLength(expected.lines.length);
    expect(screen.getByTestId('snapshot').textContent).toContain('open_desk');
  });

  it('AC3：把租期改成 6 个月后重新计算，首年金额等于合同总额', async () => {
    render(<App />);
    setNumber('term-field', '6');
    await recalc();
    expect(centsOf('first-year')).toBe(centsOf('contract-total'));
    const expected = computeQuote(DEFAULT_RULE_SET, { ...buildInput(INITIAL_FORM), termMonths: 6 });
    expect(centsOf('contract-total')).toBe(expected.contractTotalCents);
  });

  it('提高顾问折扣后让利率只增不减', async () => {
    render(<App />);
    setNumber('manual-field', '0');
    await recalc();
    const low = bpsOf('concession');
    setNumber('manual-field', '1200');
    await recalc();
    const high = bpsOf('concession');
    expect(high).toBeGreaterThanOrEqual(low);
  });

  it('成交单价跌破底价时给出审批提示', async () => {
    render(<App />);
    setNumber('manual-field', '3000');
    setNumber('open-desk-field', '10');
    setNumber('office-field', '0');
    await recalc();
    expect(screen.getByTestId('below-floor').getAttribute('data-below')).toBe('yes');
    expect(screen.getByTestId('below-floor').textContent).toContain('低于底价');
  });
});
