/**
 * 报价计算引擎的公共类型。
 * 约定：所有金额字段单位为「分」，一律非负整数；比率单位为万分比（bps，10000 = 100%）。
 */

export type PaymentCycle = 'monthly' | 'quarterly' | 'semiannual' | 'annual';

export interface ProductRule {
  /** 产品编码，报价行用它引用价格规则 */
  productType: string;
  /** 展示名称，仅用于工作台与报表 */
  displayName: string;
  /** 标准月租单价（分 / 工位 / 月） */
  listPriceCents: number;
  /** 成交单价下限（分 / 工位 / 月），低于即触发审批标记 */
  floorPriceCents: number;
  /** 计价单位说明 */
  unitLabel: string;
}

export interface TermTier {
  /** 达到该租期（月）才适用本档 */
  minTermMonths: number;
  /** 租期折扣（bps） */
  discountBps: number;
}

export interface QuantityTier {
  /** 达到该工位总数才适用本档 */
  minUnits: number;
  discountBps: number;
}

export interface PaymentCycleRule {
  cycle: PaymentCycle;
  label: string;
  /** 付款周期调整（bps），按周期一次性付清带来的折让 */
  adjustmentBps: number;
}

export interface FreeDaysRule {
  /** 每满多少个月 */
  perTermMonths: number;
  /** 赠送多少天免租 */
  freeDays: number;
  /** 规则赠送免租的封顶天数 */
  maxFreeDays: number;
}

export interface RuleSet {
  ruleVersionId: string;
  effectiveFrom: string;
  currency: 'CNY';
  products: ProductRule[];
  termTiers: TermTier[];
  quantityTiers: QuantityTier[];
  paymentCycles: PaymentCycleRule[];
  freeDays: FreeDaysRule;
  /** 押金月数，押金 = 成交月租 × 该月数 */
  depositMonths: number;
}

export interface QuoteLineInput {
  /** 行标识，缺省按 line-1、line-2 生成 */
  lineId?: string;
  productType: string;
  /** 工位数 */
  quantity: number;
  /** 具体工位号，可为空；非空时长度必须等于 quantity */
  unitIds?: string[];
}

export interface QuoteInput {
  orgId?: string;
  siteId?: string;
  lines: QuoteLineInput[];
  termMonths: number;
  paymentCycle: PaymentCycle;
  /** 起租日，YYYY-MM-DD */
  startDate: string;
  /** 顾问申请的额外折扣（bps） */
  manualDiscountBps: number;
  /** 超出规则的额外免租天数 */
  extraFreeDays: number;
}

export interface QuoteLineResult {
  lineId: string;
  productType: string;
  displayName: string;
  quantity: number;
  unitIds: string[];
  listPriceCents: number;
  standardMonthlyCents: number;
  ruleMonthlyCents: number;
  dealMonthlyCents: number;
  /** 成交单价（分 / 工位 / 月），半入取整 */
  dealUnitPriceCents: number;
  floorPriceCents: number;
  belowFloor: boolean;
}

export type FreeDaysCapSource = 'none' | 'lease_days' | 'max_365_days';

export interface QuoteFreeDays {
  /** 规则赠送原始天数（未封顶） */
  ruleGiftRawDays: number;
  /** 规则赠送天数（已按 maxFreeDays 封顶） */
  ruleGiftDays: number;
  extraFreeDays: number;
  /** 规则 + 额外，封顶前合计 */
  requestedFreeDays: number;
  /** 实际生效免租天数，同时受租期天数与 365 天约束 */
  effectiveFreeDays: number;
  /** 生效值被哪条约束截断 */
  cappedBy: FreeDaysCapSource;
  /** 租期折算天数 floor(月数 × 365 / 12) */
  leaseDays: number;
  /** 免租期区间：[startDate, endDateExclusive) */
  freePeriod: { startDate: string; endDateExclusive: string };
}

export interface QuoteDiscountBreakdown {
  termBps: number;
  paymentBps: number;
  quantityBps: number;
  totalBps: number;
  termTierMinMonths: number;
  quantityTierMinUnits: number;
}

export interface QuoteCalc {
  ruleVersionId: string;
  ruleEffectiveFrom: string;
  currency: 'CNY';
  lines: QuoteLineResult[];
  totalUnits: number;
  standardMonthlyCents: number;
  discount: QuoteDiscountBreakdown;
  ruleMonthlyCents: number;
  manualDiscountBps: number;
  dealMonthlyCents: number;
  freeDays: QuoteFreeDays;
  dailyRentCents: number;
  termMonths: number;
  /** 合同期应收月数（= termMonths） */
  contractTotalCents: number;
  /** 不含手工折扣与额外免租时的合同总额，让利率分母 */
  ruleContractTotalCents: number;
  /** 首年应收租金（租期不足 12 个月时等于合同总额），不含押金 */
  firstYearAmountCents: number;
  firstYearMonths: number;
  depositCents: number;
  /** 让利率（bps），向上取整 */
  concessionBps: number;
  belowFloor: boolean;
  /** 输入快照（深拷贝），用于审计复算 */
  inputSnapshot: QuoteInput;
}
