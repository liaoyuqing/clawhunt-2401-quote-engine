import { addDays, parseIsoDate } from './dates';
import { QuoteInputError } from './errors';
import { applyBps, mulDivHalfUp, ratioCeilBps, requireNonNegativeInt, sumCents } from './money';
import type {
  FreeDaysCapSource,
  PaymentCycleRule,
  ProductRule,
  QuoteCalc,
  QuoteFreeDays,
  QuoteInput,
  QuoteLineInput,
  QuoteLineResult,
  RuleSet
} from './types';

/** 输入边界：超出即视为脏数据，直接报错，不做静默兜底。 */
export const LIMITS = {
  maxTermMonths: 120,
  maxQuantity: 1000,
  maxLines: 50,
  maxManualDiscountBps: 5000,
  maxExtraFreeDays: 60,
  /** 单份合同总免租天数上限 */
  maxTotalFreeDays: 365
} as const;

interface PreparedLine {
  lineId: string;
  product: ProductRule;
  quantity: number;
  unitIds: string[];
}

function fail(path: string, message: string): never {
  throw new QuoteInputError('invalid_input', path, message);
}

function validateRuleSet(ruleSet: RuleSet): void {
  if (!ruleSet || typeof ruleSet !== 'object') {
    throw new QuoteInputError('invalid_rule_set', 'ruleSet', '规则表不能为空');
  }
  if (!ruleSet.ruleVersionId) {
    throw new QuoteInputError('invalid_rule_set', 'ruleSet.ruleVersionId', '缺少规则版本号');
  }
  if (!Array.isArray(ruleSet.products) || ruleSet.products.length === 0) {
    throw new QuoteInputError('invalid_rule_set', 'ruleSet.products', '价格规则不能为空');
  }
  const seen = new Set<string>();
  for (const product of ruleSet.products) {
    if (seen.has(product.productType)) {
      throw new QuoteInputError('invalid_rule_set', 'ruleSet.products', '产品编码重复: ' + product.productType);
    }
    seen.add(product.productType);
    if (!Number.isSafeInteger(product.listPriceCents) || product.listPriceCents <= 0) {
      throw new QuoteInputError('invalid_rule_set', 'ruleSet.products.' + product.productType, '标准单价必须是正整数分');
    }
    if (!Number.isSafeInteger(product.floorPriceCents) || product.floorPriceCents < 0) {
      throw new QuoteInputError('invalid_rule_set', 'ruleSet.products.' + product.productType, '底价必须是非负整数分');
    }
  }
  if (!Array.isArray(ruleSet.termTiers) || ruleSet.termTiers.length === 0) {
    throw new QuoteInputError('invalid_rule_set', 'ruleSet.termTiers', '租期折扣档不能为空');
  }
  if (!Array.isArray(ruleSet.quantityTiers) || ruleSet.quantityTiers.length === 0) {
    throw new QuoteInputError('invalid_rule_set', 'ruleSet.quantityTiers', '数量折扣档不能为空');
  }
  if (!Number.isInteger(ruleSet.depositMonths) || ruleSet.depositMonths < 0) {
    throw new QuoteInputError('invalid_rule_set', 'ruleSet.depositMonths', '押金月数必须是非负整数');
  }
  const free = ruleSet.freeDays;
  if (!free || !Number.isInteger(free.perTermMonths) || free.perTermMonths <= 0) {
    throw new QuoteInputError('invalid_rule_set', 'ruleSet.freeDays.perTermMonths', '免租计算周期必须是正整数月');
  }
  if (!Number.isInteger(free.freeDays) || free.freeDays < 0 || !Number.isInteger(free.maxFreeDays) || free.maxFreeDays < 0) {
    throw new QuoteInputError('invalid_rule_set', 'ruleSet.freeDays', '免租天数必须是非负整数');
  }
}

function prepareLines(ruleSet: RuleSet, lines: QuoteLineInput[]): PreparedLine[] {
  if (!Array.isArray(lines) || lines.length === 0) fail('input.lines', '至少需要一行报价');
  if (lines.length > LIMITS.maxLines) fail('input.lines', '报价行超过上限 ' + LIMITS.maxLines);
  const byType = new Map<string, ProductRule>();
  for (const product of ruleSet.products) byType.set(product.productType, product);

  return lines.map((line, index) => {
    const path = 'input.lines[' + index + ']';
    if (!line || typeof line !== 'object') fail(path, '报价行不能为空');
    const product = byType.get(line.productType);
    if (!product) {
      throw new QuoteInputError('unknown_product', path + '.productType', '规则表里没有产品 ' + String(line.productType));
    }
    if (!Number.isInteger(line.quantity) || line.quantity < 1 || line.quantity > LIMITS.maxQuantity) {
      fail(path + '.quantity', '数量必须是 1..' + LIMITS.maxQuantity + ' 的整数');
    }
    const unitIds = line.unitIds === undefined ? [] : line.unitIds;
    if (!Array.isArray(unitIds)) fail(path + '.unitIds', '工位号必须是数组');
    if (unitIds.length > 0) {
      if (unitIds.length !== line.quantity) {
        fail(path + '.unitIds', '工位号数量必须等于数量');
      }
      if (new Set(unitIds).size !== unitIds.length) fail(path + '.unitIds', '工位号不能重复');
    }
    return {
      lineId: line.lineId && line.lineId.length > 0 ? line.lineId : 'line-' + (index + 1),
      product,
      quantity: line.quantity,
      unitIds: [...unitIds]
    };
  });
}

function pickTermTier(ruleSet: RuleSet, termMonths: number) {
  let best: { minTermMonths: number; discountBps: number } | null = null;
  for (const tier of ruleSet.termTiers) {
    if (tier.minTermMonths > termMonths) continue;
    if (!best || tier.minTermMonths > best.minTermMonths) best = tier;
  }
  if (!best) {
    throw new QuoteInputError('invalid_rule_set', 'ruleSet.termTiers', '没有覆盖 ' + termMonths + ' 个月的租期档');
  }
  return best;
}

function pickQuantityTier(ruleSet: RuleSet, totalUnits: number) {
  let best: { minUnits: number; discountBps: number } | null = null;
  for (const tier of ruleSet.quantityTiers) {
    if (tier.minUnits > totalUnits) continue;
    if (!best || tier.minUnits > best.minUnits) best = tier;
  }
  if (!best) {
    throw new QuoteInputError('invalid_rule_set', 'ruleSet.quantityTiers', '没有覆盖 ' + totalUnits + ' 个工位的数量档');
  }
  return best;
}

function pickPayment(ruleSet: RuleSet, cycle: QuoteInput['paymentCycle']): PaymentCycleRule {
  const hit = ruleSet.paymentCycles.find((item) => item.cycle === cycle);
  if (!hit) {
    throw new QuoteInputError('unsupported_payment_cycle', 'input.paymentCycle', '规则表未配置付款周期 ' + String(cycle));
  }
  return hit;
}

function resolveFreeDays(ruleSet: RuleSet, termMonths: number, extraFreeDays: number, startDate: string): QuoteFreeDays {
  const rule = ruleSet.freeDays;
  const giftRaw = Math.floor(termMonths / rule.perTermMonths) * rule.freeDays;
  const ruleGiftDays = Math.min(giftRaw, rule.maxFreeDays);
  const requested = ruleGiftDays + extraFreeDays;
  const leaseDays = Math.floor((termMonths * 365) / 12);
  const effectiveFreeDays = Math.min(requested, leaseDays, LIMITS.maxTotalFreeDays);
  let cappedBy: FreeDaysCapSource = 'none';
  if (effectiveFreeDays < requested) {
    // 两个上限同时触顶时，以 365 天合同上限为准（租期不足一年时则以租期天数为准）
    cappedBy =
      requested > LIMITS.maxTotalFreeDays && LIMITS.maxTotalFreeDays <= leaseDays ? 'max_365_days' : 'lease_days';
  }
  return {
    ruleGiftRawDays: giftRaw,
    ruleGiftDays,
    extraFreeDays,
    requestedFreeDays: requested,
    effectiveFreeDays,
    cappedBy,
    leaseDays,
    freePeriod: { startDate, endDateExclusive: addDays(startDate, effectiveFreeDays, 'input.startDate') }
  };
}

function contractTotal(monthlyCents: number, termMonths: number, dailyRentCents: number, freeDays: number): number {
  const raw = monthlyCents * termMonths - dailyRentCents * freeDays;
  return raw > 0 ? raw : 0;
}

/**
 * 报价计算引擎：全系统唯一允许产生报价金额的纯函数。
 * 不读写任何外部状态、不发起网络请求、不调用模型服务；同一 (ruleSet, input) 永远返回同一结果。
 */
export function computeQuote(ruleSet: RuleSet, input: QuoteInput): QuoteCalc {
  validateRuleSet(ruleSet);
  if (!input || typeof input !== 'object') fail('input', '输入不能为空');

  const prepared = prepareLines(ruleSet, input.lines);
  const termMonths = requireNonNegativeInt(input.termMonths, 'input.termMonths');
  if (termMonths < 1 || termMonths > LIMITS.maxTermMonths) {
    fail('input.termMonths', '租期必须是 1..' + LIMITS.maxTermMonths + ' 个月');
  }
  const manualDiscountBps = requireNonNegativeInt(input.manualDiscountBps, 'input.manualDiscountBps');
  if (manualDiscountBps > LIMITS.maxManualDiscountBps) {
    fail('input.manualDiscountBps', '手工折扣超过上限 ' + LIMITS.maxManualDiscountBps);
  }
  const extraFreeDays = requireNonNegativeInt(input.extraFreeDays, 'input.extraFreeDays');
  if (extraFreeDays > LIMITS.maxExtraFreeDays) {
    fail('input.extraFreeDays', '额外免租超过上限 ' + LIMITS.maxExtraFreeDays);
  }
  parseIsoDate(input.startDate, 'input.startDate');

  const payment = pickPayment(ruleSet, input.paymentCycle);
  const termTier = pickTermTier(ruleSet, termMonths);
  const totalUnits = prepared.reduce((sum, line) => sum + line.quantity, 0);
  const quantityTier = pickQuantityTier(ruleSet, totalUnits);
  const ruleDiscountBps = termTier.discountBps + payment.adjustmentBps + quantityTier.discountBps;

  // ① ② ③：逐行标准月租 → 规则月租 → 成交月租，每步半入到分
  const lineResults: QuoteLineResult[] = prepared.map((line) => {
    const standardMonthlyCents = line.product.listPriceCents * line.quantity;
    const ruleMonthlyCents = applyBps(standardMonthlyCents, ruleDiscountBps);
    const dealMonthlyCents = applyBps(ruleMonthlyCents, manualDiscountBps);
    const dealUnitPriceCents = mulDivHalfUp(dealMonthlyCents, 1, line.quantity);
    return {
      lineId: line.lineId,
      productType: line.product.productType,
      displayName: line.product.displayName,
      quantity: line.quantity,
      unitIds: [...line.unitIds],
      listPriceCents: line.product.listPriceCents,
      standardMonthlyCents,
      ruleMonthlyCents,
      dealMonthlyCents,
      dealUnitPriceCents,
      floorPriceCents: line.product.floorPriceCents,
      belowFloor: dealUnitPriceCents < line.product.floorPriceCents
    };
  });

  const standardMonthlyCents = sumCents(lineResults.map((line) => line.standardMonthlyCents));
  const ruleMonthlyCents = sumCents(lineResults.map((line) => line.ruleMonthlyCents));
  const dealMonthlyCents = sumCents(lineResults.map((line) => line.dealMonthlyCents));

  // ④ ⑤ ⑥ ⑦：免租天数 → 日租 → 合同总额 → 首年金额
  const freeDays = resolveFreeDays(ruleSet, termMonths, extraFreeDays, input.startDate);
  const dailyRentCents = mulDivHalfUp(dealMonthlyCents, 12, 365);
  const contractTotalCents = contractTotal(dealMonthlyCents, termMonths, dailyRentCents, freeDays.effectiveFreeDays);

  const firstYearMonths = Math.min(termMonths, 12);
  const firstYearAmountCents =
    termMonths <= 12
      ? contractTotalCents
      : Math.max(0, dealMonthlyCents * 12 - dailyRentCents * Math.min(freeDays.effectiveFreeDays, LIMITS.maxTotalFreeDays));

  // ⑧ 押金
  const depositCents = dealMonthlyCents * ruleSet.depositMonths;

  // ⑨ 让利率：分母为不含手工折扣与额外免租的规则合同总额
  const ruleDailyRentCents = mulDivHalfUp(ruleMonthlyCents, 12, 365);
  const ruleFreeDays = Math.min(freeDays.ruleGiftDays, freeDays.leaseDays, LIMITS.maxTotalFreeDays);
  const ruleContractTotalCents = contractTotal(ruleMonthlyCents, termMonths, ruleDailyRentCents, ruleFreeDays);
  const concessionBps =
    ruleContractTotalCents === 0 ? 0 : ratioCeilBps(Math.max(0, ruleContractTotalCents - contractTotalCents), ruleContractTotalCents);

  return {
    ruleVersionId: ruleSet.ruleVersionId,
    ruleEffectiveFrom: ruleSet.effectiveFrom,
    currency: ruleSet.currency,
    lines: lineResults,
    totalUnits,
    standardMonthlyCents,
    discount: {
      termBps: termTier.discountBps,
      paymentBps: payment.adjustmentBps,
      quantityBps: quantityTier.discountBps,
      totalBps: ruleDiscountBps,
      termTierMinMonths: termTier.minTermMonths,
      quantityTierMinUnits: quantityTier.minUnits
    },
    ruleMonthlyCents,
    manualDiscountBps,
    dealMonthlyCents,
    freeDays,
    dailyRentCents,
    termMonths,
    contractTotalCents,
    ruleContractTotalCents,
    firstYearAmountCents,
    firstYearMonths,
    depositCents,
    concessionBps,
    belowFloor: lineResults.some((line) => line.belowFloor),
    inputSnapshot: JSON.parse(JSON.stringify(input)) as QuoteInput
  };
}
