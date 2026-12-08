import { useState } from 'react';
import type { ReactNode } from 'react';
import { Alert, Button, Card, Divider, InputNumber, Select, Space, Tag } from 'tdesign-react';
import 'tdesign-react/es/style/index.css';
import { computeQuote, DEFAULT_RULE_SET } from '../quote';
import type { QuoteCalc } from '../quote';
import { formatBps, formatCents } from './format';
import { buildInput, INITIAL_FORM, PAYMENT_OPTIONS } from './quoteForm';
import type { QuoteForm } from './quoteForm';

function Kpi(props: { label: string; cents: number; testId: string; hint?: string }) {
  return (
    <div className="kpi">
      <span className="kpi__label">{props.label}</span>
      <span className="kpi__value" data-testid={props.testId} data-cents={props.cents}>
        {formatCents(props.cents)}
      </span>
      {props.hint ? <span className="kpi__hint">{props.hint}</span> : null}
    </div>
  );
}

function Field(props: { label: string; testId: string; hint?: string; children: ReactNode }) {
  return (
    <label className="field" data-testid={props.testId}>
      <span className="field__label">{props.label}</span>
      {props.children}
      {props.hint ? <span className="field__hint">{props.hint}</span> : null}
    </label>
  );
}

export default function App() {
  const [form, setForm] = useState<QuoteForm>(INITIAL_FORM);
  const [quote, setQuote] = useState<QuoteCalc>(() => computeQuote(DEFAULT_RULE_SET, buildInput(INITIAL_FORM)));
  const [error, setError] = useState('');

  function patch(next: Partial<QuoteForm>) {
    setForm((prev) => ({ ...prev, ...next }));
  }

  function recalc() {
    try {
      setQuote(computeQuote(DEFAULT_RULE_SET, buildInput(form)));
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  return (
    <div className="page">
      <header className="page__header">
        <h1>会员空间 · 报价测算工作台</h1>
        <p className="page__sub">
          规则版本 {DEFAULT_RULE_SET.ruleVersionId}（生效日 {DEFAULT_RULE_SET.effectiveFrom}）· 金额单位为分，展示换算为元 · 本地纯函数计算，不访问网络
        </p>
      </header>

      {error ? <Alert theme="error" message={error} data-testid="error-alert" /> : null}

      <div className="layout">
        <Card title="报价输入" bordered className="panel">
          <div className="form-grid">
            <Field label="租期（月）" testId="term-field" hint="范围 1-120 个月">
              <InputNumber
                value={form.termMonths}
                min={1}
                max={120}
                theme="normal"
                onChange={(value) => patch({ termMonths: Number(value ?? 0) })}
              />
            </Field>
            <Field label="付款周期" testId="payment-field">
              <Select
                value={form.paymentCycle}
                options={PAYMENT_OPTIONS}
                onChange={(value) => patch({ paymentCycle: value as QuoteForm['paymentCycle'] })}
              />
            </Field>
            <Field label="咨询顾问折扣（bps）" testId="manual-field" hint="范围 0-5000，作用于规则月租">
              <InputNumber
                value={form.manualDiscountBps}
                min={0}
                max={5000}
                step={50}
                onChange={(value) => patch({ manualDiscountBps: Number(value ?? 0) })}
              />
            </Field>
            <Field label="额外免租（天）" testId="extra-field" hint="范围 0-60，叠加在规则赠送之上">
              <InputNumber
                value={form.extraFreeDays}
                min={0}
                max={60}
                onChange={(value) => patch({ extraFreeDays: Number(value ?? 0) })}
              />
            </Field>
            <Field label="开放工位数量" testId="open-desk-field">
              <InputNumber
                value={form.openDeskQty}
                min={0}
                max={1000}
                onChange={(value) => patch({ openDeskQty: Number(value ?? 0) })}
              />
            </Field>
            <Field label="四人办公室数量" testId="office-field">
              <InputNumber
                value={form.officeQty}
                min={0}
                max={1000}
                onChange={(value) => patch({ officeQty: Number(value ?? 0) })}
              />
            </Field>
          </div>
          <Divider />
          <Space>
            <Button theme="primary" data-testid="calc-button" onClick={recalc}>
              重新计算
            </Button>
            <span className="muted">输入变化后点击按钮，按规则表重新计算</span>
          </Space>
        </Card>

        <Card title="计算结果" bordered className="panel">
          <div className="kpi-grid">
            <Kpi label="标准月租" cents={quote.standardMonthlyCents} testId="standard-monthly" />
            <Kpi label="规则月租" cents={quote.ruleMonthlyCents} testId="rule-monthly" hint={'规则折扣 ' + quote.discount.totalBps + ' bps'} />
            <Kpi label="成交月租" cents={quote.dealMonthlyCents} testId="deal-monthly" hint={'顾问折扣 ' + quote.manualDiscountBps + ' bps'} />
            <Kpi label="合同总额" cents={quote.contractTotalCents} testId="contract-total" hint={quote.termMonths + ' 个月'} />
          </div>

          <table className="data-table" data-testid="summary-table">
            <thead>
              <tr>
                <th>口径</th>
                <th>数值</th>
                <th>说明</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>租期折扣 / 付款调整 / 数量折扣</td>
                <td>{quote.discount.termBps} / {quote.discount.paymentBps} / {quote.discount.quantityBps} bps</td>
                <td>合计 {quote.discount.totalBps} bps，共 {quote.totalUnits} 个工位</td>
              </tr>
              <tr>
                <td>免租天数</td>
                <td data-testid="free-days" data-days={quote.freeDays.effectiveFreeDays}>
                  {quote.freeDays.effectiveFreeDays} 天
                </td>
                <td>规则赠送 {quote.freeDays.ruleGiftDays} 天 + 额外 {quote.freeDays.extraFreeDays} 天，按租期与 365 天封顶</td>
              </tr>
              <tr>
                <td>日租</td>
                <td>{formatCents(quote.dailyRentCents)}</td>
                <td>成交月租 × 12 ÷ 365，四舍五入到分</td>
              </tr>
              <tr>
                <td>首年金额</td>
                <td data-testid="first-year" data-cents={quote.firstYearAmountCents}>{formatCents(quote.firstYearAmountCents)}</td>
                <td>起租后前 {quote.firstYearMonths} 个月应收租金，不含押金</td>
              </tr>
              <tr>
                <td>押金</td>
                <td>{formatCents(quote.depositCents)}</td>
                <td>成交月租 × {DEFAULT_RULE_SET.depositMonths} 个月</td>
              </tr>
              <tr>
                <td>让利率</td>
                <td data-testid="concession" data-bps={quote.concessionBps}>{quote.concessionBps} bps（{formatBps(quote.concessionBps)}）</td>
                <td>1 − 合同总额 ÷ 规则合同总额，向上取整</td>
              </tr>
              <tr>
                <td>底价校验</td>
                <td data-testid="below-floor" data-below={quote.belowFloor ? 'yes' : 'no'}>
                  {quote.belowFloor ? <Tag theme="danger">低于底价，需审批</Tag> : <Tag theme="success">未突破底价</Tag>}
                </td>
                <td>逐行比较成交单价与 floor_price_cents</td>
              </tr>
            </tbody>
          </table>

          <h3 className="section-title">行明细</h3>
          <table className="data-table" data-testid="line-table">
            <thead>
              <tr>
                <th>产品</th>
                <th>数量</th>
                <th>标准月租</th>
                <th>规则月租</th>
                <th>成交月租</th>
                <th>成交单价</th>
                <th>底价</th>
                <th>状态</th>
              </tr>
            </thead>
            <tbody>
              {quote.lines.map((line) => (
                <tr key={line.lineId}>
                  <td>{line.displayName}</td>
                  <td>{line.quantity}</td>
                  <td>{formatCents(line.standardMonthlyCents)}</td>
                  <td>{formatCents(line.ruleMonthlyCents)}</td>
                  <td>{formatCents(line.dealMonthlyCents)}</td>
                  <td>{formatCents(line.dealUnitPriceCents)}</td>
                  <td>{formatCents(line.floorPriceCents)}</td>
                  <td>{line.belowFloor ? '低于底价' : '正常'}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <h3 className="section-title">输入快照（随报价结果一起落库，便于复算）</h3>
          <pre className="snapshot" data-testid="snapshot">{JSON.stringify(quote.inputSnapshot, null, 2)}</pre>
        </Card>
      </div>
    </div>
  );
}
