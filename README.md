# 会员空间报价计算引擎（compute_quote）

会员空间租赁平台的报价计算内核：输入价格规则表与报价要素，输出标准月租、规则月租、成交月租、免租天数、日租、合同总额、首年金额、押金、让利率与底价校验结果。引擎是**纯函数**，是系统里唯一允许产生报价金额的代码；界面是一层 TDesign 风格的工作台，用来验证同一份计算口径。

## 技术栈

| 角色 | 选型 |
| --- | --- |
| 引擎 | TypeScript 5.7，无运行时依赖，整数分 + BigInt |
| 工作台 | React 18 + TDesign React 1.19 + Vite 5.4 |
| 测试 | vitest 2.1 + @testing-library/react 16 + fast-check 4.11 |
| 辅助 | Playwright 1.65（截图取证）、openpyxl（Excel 核算表渲染） |

## 目录结构

```
src/quote/           报价引擎：types / errors / money / dates / rules / computeQuote / index
src/ui/              工作台：App、表单模型、金额格式化、样式
tests/               7 个测试文件，共 52 个测试
docs/calc-conventions.md   计算口径说明书
docs/checks/         核算表（json / md / xlsx）与各项实测日志
docs/screens/        工作台截图
scripts/             引擎纯度扫描、Excel 核算表生成
```

## 安装与运行

环境：Node 18 以上（本机实测 Node 26.13.1 / npm 11.20.0）。

```bash
npm install          # 依赖版本在 package.json 中精确锁定
npm run dev          # 本地开发服务器
npm run build        # 类型检查 + 生产构建到 dist/
npm run preview      # 预览生产构建
npm test             # vitest 全量测试（7 个文件 / 52 个测试）
npm run typecheck    # tsc --noEmit
npm run scan:no-http # 引擎纯度扫描：src/ 下不允许出现网络或模型调用
```

生成 Excel 核算表（需要 Python 3 与 openpyxl）：

```bash
python scripts/build_calc_xlsx.py
```

## 引擎用法

```ts
import { computeQuote, DEFAULT_RULE_SET } from './src/quote';

const quote = computeQuote(DEFAULT_RULE_SET, {
  lines: [{ productType: 'open_desk', quantity: 24 }],
  termMonths: 12,
  paymentCycle: 'annual',
  startDate: '2026-03-01',
  manualDiscountBps: 300,
  extraFreeDays: 0
});

quote.standardMonthlyCents;  // 2880000  = 28,800.00 元
quote.ruleMonthlyCents;      // 2750400  = 27,504.00 元
quote.dealMonthlyCents;      // 2667888  = 26,667.88 元
quote.contractTotalCents;    // 30698991 = 306,989.91 元
quote.firstYearAmountCents;  // 30698991（租期 12 个月，等于合同总额）
quote.depositCents;          // 5335776  = 53,357.76 元
quote.concessionBps;         // 300 bps
```

以上即核算表 C01，`tests/calc-table.test.ts` 对每个字段逐分断言。

返回结构（节选）：

- `lines[]`：每行 `lineId / productType / quantity / standardMonthlyCents / ruleMonthlyCents / dealMonthlyCents / dealUnitPriceCents / floorPriceCents / belowFloor`
- 合同级：`totalUnits / standardMonthlyCents / discount{termBps,paymentBps,quantityBps,totalBps,termTierMinMonths,quantityTierMinUnits} / ruleMonthlyCents / manualDiscountBps / dealMonthlyCents / freeDays / dailyRentCents / termMonths / contractTotalCents / ruleContractTotalCents / firstYearAmountCents / firstYearMonths / depositCents / concessionBps / belowFloor`
- 溯源：`ruleVersionId / ruleEffectiveFrom / currency / inputSnapshot`

## 规则表 QR-2026-07-A

| 维度 | 取值 |
| --- | --- |
| 产品 | 开放工位 1,200.00 / 四人办公室 4,800.00 / 八人办公室 8,800.00 / 十二人套间 13,333.33 / 会议室包 600.00（元/月） |
| 底价 | 840.00 / 3,360.00 / 6,160.00 / 9,333.31 / 420.00（元/月） |
| 租期折扣 | 1 个月 0 / 6 个月 100 / 12 个月 200 / 24 个月 300 / 36 个月 400 bps |
| 数量折扣 | 1 个 0 / 10 个 50 / 25 个 100 / 50 个 200 bps |
| 付款调整 | 月付 0 / 季付 50 / 半年付 100 / 年付 200 bps |
| 免租 | 每满 12 个月赠 15 天，规则赠送封顶 45 天 |
| 押金 | 2 个月成交月租 |

规则表是数据：换版本只需换 `RuleSet`，不需要改引擎代码。

## 计算口径

完整说明见 [docs/calc-conventions.md](docs/calc-conventions.md)，要点：

1. 金额一律整数分；每步乘除在 BigInt 中完成，ROUND_HALF_UP 到分。
2. 标准月租 → 规则月租（租期 + 付款 + 数量三档折扣）→ 成交月租（手工折扣），逐行取整后再求和，行明细之和恒等于合同级金额。
3. 免租天数 = 规则赠送（封顶）+ 额外免租，再按「租期天数」与「365 天」双重截断，记录截断来源 `cappedBy`。
4. 日租 = 成交月租 × 12 ÷ 365；合同总额 = 成交月租 × 租期 − 日租 × 生效免租，下限为 0。
5. 首年金额 = 起租后前 12 个月应收；租期不超过 12 个月时等于合同总额，因此恒不大于合同总额。
6. 让利率 = 1 − 合同总额 ÷ 规则合同总额，万分比向上取整；分母不含手工折扣与额外免租。
7. 任一行成交单价低于产品底价即 `belowFloor = true`，只标记不拒绝。

## 测试与实测证据

| 证据 | 位置 |
| --- | --- |
| 全量测试输出（7 文件 / 52 测试，EXIT=0） | [docs/checks/test-output.log](docs/checks/test-output.log) |
| 20 例核算表（机器可读） | [docs/checks/calc-table.json](docs/checks/calc-table.json) |
| 20 例核算表（逐条算式） | [docs/checks/calc-table.md](docs/checks/calc-table.md) |
| 20 例核算表（Excel） | [docs/checks/calc-table.xlsx](docs/checks/calc-table.xlsx) |
| 类型检查 EXIT=0 | [docs/checks/typecheck.log](docs/checks/typecheck.log) |
| 生产构建 EXIT=0 | [docs/checks/build.log](docs/checks/build.log) |
| 引擎纯度扫描 11 个文件 0 命中 | [docs/checks/scan-no-http.log](docs/checks/scan-no-http.log) |
| 干净副本 npm install EXIT=0 | [docs/checks/npm-install.log](docs/checks/npm-install.log) |
| 工作台截图 | [docs/screens](docs/screens) |

四类 AC 对应的测试：

| AC | 测试文件 | 覆盖点 |
| --- | --- | --- |
| 1. 20 个手算用例逐分一致 | `tests/calc-table.test.ts`（21 个）、`tests/calc-table-doc.test.ts`（3 个） | JSON 期望值逐字段断言；Markdown 汇总表逐格解析回读，防止表格与测试脱节 |
| 2. 1000 个随机样例属性 | `tests/property.test.ts`（3 个） | 金额非负且为整数、可重复复算、让利率随手工折扣单调不减、首年金额不超过合同总额 |
| 3. 租期 6 个月首年等于合同总额 | `tests/term6.test.ts`（6 个） | 4 种付款周期 + 顶格折扣 + 免租截断 + 核算表 C02 |
| 4. 引擎无网络与 AI 调用 | `tests/purity.test.ts`（3 个） | src/ 全量扫描 0 命中；反向对照样本必须被命中，证明扫描不是空跑 |

属性测试固定种子 20261208、`numRuns: 1000`，失败可复现；测试同时断言计数器确实跑满 1000 次。

## 工作台截图

![默认输入下的工作台](docs/screens/dashboard-default.png)

![租期改为 6 个月后首年金额等于合同总额](docs/screens/dashboard-term-6.png)

![成交单价跌破底价时的审批提示](docs/screens/dashboard-below-floor.png)

## 设计取舍与边界

- **先取整再求和**：每行独立半入到分，保证对账时行明细之和与合同级金额完全一致；代价是与「先用高精度小数求和再取整」可能相差几分钱，口径以本文为准。
- **免租截断优先级**：租期不足一年时以租期天数为准；两个上限同时触顶时以 365 天合同上限为准（`max_365_days`）。
- **让利率分母**：刻意不含手工折扣与额外免租，用来衡量规则本身的让利；因此额外免租也可能让让利率变高。
- **不做自动拒绝**：跌破底价只置位 `belowFloor`，审批流由上层决定。
- **不读时钟**：起租日由输入给出，日期运算只用 UTC 纯日期，保证同一输入在任何时区、任何机器上结果相同。
- **输入越界直接报错**：抛 `QuoteInputError`，不返回半成品金额。
- **不提交 lockfile**：`package.json` 里所有依赖都是精确版本（无范围符），安装结果可复现；lockfile 会把镜像侧的完整性哈希固化进公开仓库，故不提交。

## 数据声明

仓库内的产品、价格、机构编码（如 `org-demo-001`）与截图中的全部数值均为虚构演示数据，不含任何客户信息或真实个人信息。
