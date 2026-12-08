import type { RuleSet } from './types';

/**
 * 默认价格规则表（虚构数据，仅用于演示与本单测试）。
 * 生产环境由规则表工单落库后按 ruleVersionId 读取，本引擎只接收传入的 RuleSet。
 */
export const DEFAULT_RULE_SET: RuleSet = {
  ruleVersionId: 'QR-2026-07-A',
  effectiveFrom: '2026-07-01',
  currency: 'CNY',
  products: [
    { productType: 'open_desk', displayName: '开放工位', listPriceCents: 120000, floorPriceCents: 84000, unitLabel: '工位' },
    { productType: 'private_office_4', displayName: '四人独立办公室', listPriceCents: 480000, floorPriceCents: 336000, unitLabel: '间' },
    { productType: 'private_office_8', displayName: '八人独立办公室', listPriceCents: 880000, floorPriceCents: 616000, unitLabel: '间' },
    { productType: 'suite_12', displayName: '十二人套间', listPriceCents: 1333333, floorPriceCents: 933331, unitLabel: '间' },
    { productType: 'meeting_room_pack', displayName: '会议室包月', listPriceCents: 60000, floorPriceCents: 42000, unitLabel: '包' }
  ],
  termTiers: [
    { minTermMonths: 1, discountBps: 0 },
    { minTermMonths: 6, discountBps: 100 },
    { minTermMonths: 12, discountBps: 200 },
    { minTermMonths: 24, discountBps: 300 },
    { minTermMonths: 36, discountBps: 400 }
  ],
  quantityTiers: [
    { minUnits: 1, discountBps: 0 },
    { minUnits: 10, discountBps: 50 },
    { minUnits: 25, discountBps: 100 },
    { minUnits: 50, discountBps: 200 }
  ],
  paymentCycles: [
    { cycle: 'monthly', label: '月付', adjustmentBps: 0 },
    { cycle: 'quarterly', label: '季付', adjustmentBps: 50 },
    { cycle: 'semiannual', label: '半年付', adjustmentBps: 100 },
    { cycle: 'annual', label: '年付', adjustmentBps: 200 }
  ],
  freeDays: { perTermMonths: 12, freeDays: 15, maxFreeDays: 45 },
  depositMonths: 2
};
