import { QuoteInputError } from './errors';

/** 只做 UTC 纯日期加减，不依赖运行环境时区，保证同一输入永远得到同一结果。 */

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export function parseIsoDate(value: string, path: string): number {
  if (typeof value !== 'string' || !ISO_DATE.test(value)) {
    throw new QuoteInputError('invalid_input', path, '必须是 YYYY-MM-DD');
  }
  const [y, m, d] = value.split('-').map(Number) as [number, number, number];
  const ms = Date.UTC(y, m - 1, d);
  const probe = new Date(ms);
  if (probe.getUTCFullYear() !== y || probe.getUTCMonth() !== m - 1 || probe.getUTCDate() !== d) {
    throw new QuoteInputError('invalid_input', path, '不是有效日期');
  }
  return ms;
}

export function addDays(isoDate: string, days: number, path: string): string {
  const ms = parseIsoDate(isoDate, path);
  return new Date(ms + days * 86400000).toISOString().slice(0, 10);
}
