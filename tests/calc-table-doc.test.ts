import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import table from '../docs/checks/calc-table.json';

interface CaseExpect {
  standardMonthlyCents: number;
  discount: { termBps: number; paymentBps: number; quantityBps: number };
  ruleMonthlyCents: number;
  dealMonthlyCents: number;
  freeDays: { effectiveFreeDays: number };
  dailyRentCents: number;
  contractTotalCents: number;
  firstYearAmountCents: number;
  depositCents: number;
  concessionBps: number;
  belowFloor: boolean;
}

interface CalcCase {
  id: string;
  input: { lines: Array<{ quantity: number }>; termMonths: number; manualDiscountBps: number; extraFreeDays: number };
  expect: CaseExpect;
}

function num(cell: string): number {
  return Number(cell.replace(/[,\s]/g, ''));
}

function parseTable(markdown: string): { header: string[]; rows: string[][] } {
  const lines = markdown.split(/\r?\n/);
  const start = lines.findIndex((line) => line.startsWith('| 用例 |'));
  if (start < 0) throw new Error('核算表缺少汇总表表头');
  const header = lines[start]!.split('|').slice(1, -1).map((cell) => cell.trim());
  const rows: string[][] = [];
  for (let i = start + 2; i < lines.length; i += 1) {
    const line = lines[i]!;
    if (!line.startsWith('|')) break;
    rows.push(line.split('|').slice(1, -1).map((cell) => cell.trim()));
  }
  return { header, rows };
}

// vitest 的工作目录是工程根目录
const markdownPath = path.resolve(process.cwd(), 'docs/checks/calc-table.md');
const parsed = parseTable(readFileSync(markdownPath, 'utf8'));
const cases = (table as { cases: CalcCase[] }).cases;

describe('AC1 核算表：Markdown 汇总表与 JSON 表逐格一致', () => {
  it('表头包含全部核对列', () => {
    expect(parsed.header).toEqual([
      '用例', '场景', '工位数', '租期月', '付款', '手工 bps', '额外免租', '标准月租', '租期/付款/数量 bps',
      '规则月租', '成交月租', '免租天数', '日租', '合同总额', '首年金额', '押金', '让利率 bps', '低于底价'
    ]);
  });

  it('行数与用例数一致', () => {
    expect(parsed.rows).toHaveLength(cases.length);
  });

  it('每一格都与 JSON 期望值相同', () => {
    const index = new Map(parsed.header.map((name, i) => [name, i]));
    for (const [rowIndex, row] of parsed.rows.entries()) {
      const testCase = cases[rowIndex]!;
      const cell = (name: string): string => row[index.get(name)!]!;
      expect(cell('用例')).toBe(testCase.id);
      expect(num(cell('工位数'))).toBe(testCase.input.lines.reduce((sum, line) => sum + line.quantity, 0));
      expect(num(cell('租期月'))).toBe(testCase.input.termMonths);
      expect(num(cell('手工 bps'))).toBe(testCase.input.manualDiscountBps);
      expect(num(cell('额外免租'))).toBe(testCase.input.extraFreeDays);
      expect(num(cell('标准月租'))).toBe(testCase.expect.standardMonthlyCents);
      expect(cell('租期/付款/数量 bps')).toBe(
        [testCase.expect.discount.termBps, testCase.expect.discount.paymentBps, testCase.expect.discount.quantityBps].join('/')
      );
      expect(num(cell('规则月租'))).toBe(testCase.expect.ruleMonthlyCents);
      expect(num(cell('成交月租'))).toBe(testCase.expect.dealMonthlyCents);
      expect(num(cell('免租天数'))).toBe(testCase.expect.freeDays.effectiveFreeDays);
      expect(num(cell('日租'))).toBe(testCase.expect.dailyRentCents);
      expect(num(cell('合同总额'))).toBe(testCase.expect.contractTotalCents);
      expect(num(cell('首年金额'))).toBe(testCase.expect.firstYearAmountCents);
      expect(num(cell('押金'))).toBe(testCase.expect.depositCents);
      expect(num(cell('让利率 bps'))).toBe(testCase.expect.concessionBps);
      expect(cell('低于底价')).toBe(testCase.expect.belowFloor ? '是' : '否');
    }
  });
});
