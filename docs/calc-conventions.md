# 报价计算口径（compute_quote）

本文是报价引擎的计算口径说明书，与代码 `app/quote_engine.py` 一一对应，是核算表 docs/checks/calc-table.md 的公式来源。

## 1. 契约

- 唯一入口：`compute_quote(rule_set, quote_input) -> QuoteCalc`（app/quote_engine.py）。系统中其它任何模块都不得自行计算报价金额，只能调用它。
- 纯函数：不读数据库、不读文件、不读环境变量、不发起网络请求、不调用模型服务；同一 `(rule_set, quote_input)` 永远返回同一结果，且返回值是全新的 pydantic 模型。
- 金额单位统一为「分」（int）。对外展示再除以 100，绝不把浮点金额传进计算。
- 规则表由运营维护（版本号 + 生效日），引擎只读不改；换规则表即换版本，不需要改代码。

## 2. 数值与取整

- 所有金额都是非负整数分，Python int 无溢出。
- 每一步乘除都走整数运算，取整口径统一为四舍五入到分（ROUND_HALF_UP），实现见 `app/money.py` 的 `mul_div_half_up`：`(2·n + d) // (2·d)`。
- 折扣用万分比 bps（1 bps = 0.01%）：`apply_bps(amount, bps) = amount × (10000 − bps) / 10000`，半入到分。
- 让利率用 `ratio_ceil_bps = ceil(numerator × 10000 / denominator)`，向上取整。
- 逐行取整后再求和：每行的标准月租、规则月租、成交月租都各自半入到分，然后把各行的成交月租相加得到合同级月租。这样行明细之和恒等于合同级金额，对账不会出现 1 分钱偏差。

## 3. 计算顺序

### ① 标准月租

每行：`标准月租 = list_price_cents × quantity`；合同级：各行之和（整数，无取整问题）。

### ② 规则折扣 → 规则月租

三部分相加得到 `rule_discount_bps`：

| 组成 | 取值方式 |
| --- | --- |
| 租期折扣 | 在 `min_term_months <= term_months` 的档位中取门槛最高的一档 |
| 付款周期调整 | 按 `payment_cycle` 查规则表 |
| 数量折扣 | 按合同总工位数（各行 quantity 之和）取门槛最高的一档 |

`规则月租 = apply_bps(标准月租, rule_discount_bps)`，逐行半入后求和。

### ③ 手工折扣 → 成交月租

`成交月租 = apply_bps(规则月租, manual_discount_bps)`，逐行半入后求和；`manual_discount_bps` 由咨询顾问给出，范围 0..5000。

行成交单价：`成交单价 = 成交月租 / quantity`，半入到分，仅用于底价校验与展示。

### ④ 免租天数

```
规则赠送原始值 = floor(term_months / per_term_months) × free_days
规则赠送 = min(规则赠送原始值, max_free_days)
申请免租 = 规则赠送 + extra_free_days
租期天数 = floor(term_months × 365 / 12)
生效免租 = min(申请免租, 租期天数, 365)
```

免租从起租日开始连续计算，`free_period = [start_date, start_date + 生效免租天数)`。
截断来源 `capped_by`：未截断为 `none`；租期不足一年时被租期天数截断为 `lease_days`；两个上限同时触顶时以 365 天合同上限为准，记为 `max_365_days`。

### ⑤ 日租与合同总额

```
日租 = deal_monthly_cents × 12 / 365      （半入到分）
合同总额 = max(0, deal_monthly_cents × term_months − 日租 × 生效免租)
```

### ⑥ 首年金额

起租后前 12 个月应收租金（不含押金）：

```
term_months <= 12：首年金额 = 合同总额
term_months >  12：首年金额 = max(0, 成交月租 × 12 − 日租 × min(生效免租, 365))
```

因此首年金额恒不大于合同总额：租期不超过 12 个月时两者相等（含 6 个月），租期更长时差额为第 13 个月起的租金。

### ⑦ 押金

`押金 = 成交月租 × deposit_months`（规则表里为 2 个月），不含在合同总额与首年金额内。

### ⑧ 让利率

```
规则日租 = 规则月租 × 12 / 365
规则免租 = min(规则赠送, 租期天数, 365)
规则合同总额 = max(0, 规则月租 × term_months − 规则日租 × 规则免租)
让利率 bps = 规则合同总额 = 0 ? 0 : ceil((规则合同总额 − 合同总额) × 10000 / 规则合同总额)
```

分母刻意不含手工折扣与额外免租，用于衡量「规则本身给了多少优惠」；手工折扣与额外免租带来的让利体现在成交金额上。
由于分子分母都随 `manual_discount_bps` 单调变化，让利率对 `manual_discount_bps` 单调不减（属性测试覆盖）。

### ⑨ 底价校验

任一行 `成交单价 < floor_price_cents` 即 `below_floor = true`，需要审批；引擎只标记，不做自动拒绝。

## 4. 输入边界

| 限制 | 值 | 超出后的行为 |
| --- | --- | --- |
| 租期 | 1..120 个月 | `invalid_input` |
| 单行数量 | 1..1000 | `invalid_input` |
| 报价行数 | 1..50 | `invalid_input` |
| 手工折扣 | 0..5000 bps | `invalid_input` |
| 额外免租 | 0..60 天 | `invalid_input` |
| 单合同总免租 | ≤ 365 天 | 截断，记 `capped_by` |

错误码：`invalid_rule_set`（规则表自身不合法）、`invalid_input`（输入越界或格式错误）、`unknown_product`（规则表里没有该产品）、`unsupported_payment_cycle`（规则表未配置该付款周期）。错误一律抛 `QuoteInputError`（app/errors.py），不返回半成品结果。

## 5. 确定性

- 不读时钟：起租日由输入给出，日期运算只用 `datetime.date` 纯日期。
- 不读随机数：`input_snapshot` 用 pydantic 深拷贝固化输入。
- 返回值包含 `rule_version_id` 与 `input_snapshot`，落库后可用同一版本规则表复算。
