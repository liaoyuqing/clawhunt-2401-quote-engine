import { QuoteInputError } from './errors';

/**
 * 金额与万分比运算。全部用整数分 + BigInt 中间量，避免浮点误差。
 * 取整口径：ROUND_HALF_UP（四舍五入到分，远离零方向），仅处理非负数。
 */

export function requireNonNegativeInt(value: number, path: string, max?: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || !Number.isInteger(value)) {
    throw new QuoteInputError('invalid_input', path, '必须是整数');
  }
  if (value < 0) throw new QuoteInputError('invalid_input', path, '不能为负');
  if (max !== undefined && value > max) throw new QuoteInputError('invalid_input', path, '超出上限 ' + max);
  if (!Number.isSafeInteger(value)) throw new QuoteInputError('invalid_input', path, '超出安全整数范围');
  return value;
}

/**
 * floor 之外的四舍五入：value × numerator / denominator，结果按 ROUND_HALF_UP 取整到分。
 * 三个入参都必须是非负整数；乘法在 BigInt 中完成。
 */
export function mulDivHalfUp(value: number, numerator: number, denominator: number): number {
  if (denominator <= 0) throw new RangeError('分母必须为正');
  if (value < 0 || numerator < 0) throw new RangeError('金额运算只接受非负数');
  const n = BigInt(value) * BigInt(numerator);
  const d = BigInt(denominator);
  const half = (n * 2n + d) / (2n * d);
  return Number(half);
}

/** 按万分比打折：amount × (10000 − bps) / 10000，半入到分。 */
export function applyBps(amount: number, bps: number): number {
  if (bps < 0 || bps > 10000) throw new RangeError('折扣 bps 必须在 0..10000');
  return mulDivHalfUp(amount, 10000 - bps, 10000);
}

/** ceil(numerator × 10000 / denominator)，用于让利率向上取整。 */
export function ratioCeilBps(numerator: number, denominator: number): number {
  if (denominator <= 0) throw new RangeError('分母必须为正');
  if (numerator < 0) throw new RangeError('让利率分子不能为负');
  const n = BigInt(numerator) * 10000n;
  const d = BigInt(denominator);
  return Number((n + d - 1n) / d);
}

export function sumCents(values: number[]): number {
  let total = 0;
  for (const v of values) total += v;
  if (!Number.isSafeInteger(total)) throw new RangeError('金额合计超出安全整数范围');
  return total;
}
