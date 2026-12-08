import type { PaymentCycle, QuoteInput } from '../quote';

export interface QuoteForm {
  termMonths: number;
  paymentCycle: PaymentCycle;
  manualDiscountBps: number;
  extraFreeDays: number;
  openDeskQty: number;
  officeQty: number;
  startDate: string;
}

export const INITIAL_FORM: QuoteForm = {
  termMonths: 12,
  paymentCycle: 'annual',
  manualDiscountBps: 300,
  extraFreeDays: 0,
  openDeskQty: 24,
  officeQty: 2,
  startDate: '2026-03-01'
};

export const PAYMENT_OPTIONS: Array<{ label: string; value: PaymentCycle }> = [
  { label: '月付', value: 'monthly' },
  { label: '季付', value: 'quarterly' },
  { label: '半年付', value: 'semiannual' },
  { label: '年付', value: 'annual' }
];

export function buildInput(form: QuoteForm): QuoteInput {
  const lines = [];
  if (form.openDeskQty > 0) {
    lines.push({ lineId: 'line-open-desk', productType: 'open_desk', quantity: form.openDeskQty });
  }
  if (form.officeQty > 0) {
    lines.push({ lineId: 'line-office-4', productType: 'private_office_4', quantity: form.officeQty });
  }
  return {
    orgId: 'org-demo-001',
    siteId: 'site-demo-001',
    lines,
    termMonths: form.termMonths,
    paymentCycle: form.paymentCycle,
    startDate: form.startDate,
    manualDiscountBps: form.manualDiscountBps,
    extraFreeDays: form.extraFreeDays
  };
}
