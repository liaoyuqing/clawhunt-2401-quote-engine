# 会员空间平台 · 报价计算引擎（Python 3.11）

给定价格规则表与一份报价输入，一次算出标准月租、规则月租、成交月租、免租天数、日租、合同总额、首年金额、押金、让利率与底价标记。计算层是纯函数：无 HTTP、无数据库、无模型调用，可被上层 FastAPI 服务直接 import 复用。

## 目录结构

```
app/                    纯函数计算层
  models.py             pydantic v2 入参与出参模型（金额一律整数分，extra="forbid"）
  rules.py              默认规则表 QR-2026-07-A（产品、租期档、数量档、付款周期、免租、押金）
  quote_engine.py       compute_quote：唯一计算入口（含全部校验与错误码）
  money.py              整数取整：半入到分、bps 折扣、让利率向上取整
  dates.py              ISO 日期解析与免租区间
  errors.py             QuoteInputError（code / path / detail）
tests/                  61 个测试（核算表、属性测试、首年金额、校验、扫描器）
scripts/
  scan_no_http.py       AC4：扫描 app/ 中的网络与 AI 调用痕迹
  build_calc_xlsx.py    把 calc-table.json 排成 Excel（只排版，不做算术）
docs/
  calc-conventions.md   计算口径说明书（公式与代码一一对应）
  checks/               核算表（md / json / xlsx）与实测日志
```

## 一、依赖与运行环境

- Python 3.11+（实测 CPython 3.11.9，Windows 11；纯标准库 + pydantic，无平台相关代码）
- `fastapi==0.165.2`：供上层 HTTP 服务层挂载；`app/` 与 `tests/` 都不导入它（见 docs/checks/scan-no-http.log）
- `pydantic==2.14.4`、`pytest==8.4.2`、`hypothesis==6.170.27`
- 版本在 requirements.txt 中精确锁定；仓库不提交 lockfile，`pip install -r requirements.txt` 即可复现同一组版本（实测日志 docs/checks/install.log）

安装：

```
python -m venv .venv
.venv\Scripts\activate          # Windows PowerShell
# source .venv/bin/activate     # macOS / Linux
python -m pip install -r requirements.txt
```

## 二、运行

引擎没有命令行入口，也没有常驻进程，按需 import 调用：

```python
from app.rules import DEFAULT_RULE_SET
from app.quote_engine import compute_quote

calc = compute_quote(DEFAULT_RULE_SET, {
    "term_months": 12,
    "payment_cycle": "annual",
    "start_date": "2026-03-01",
    "manual_discount_bps": 300,
    "extra_free_days": 0,
    "lines": [{"product_type": "open_desk", "quantity": 24}],
})
print(calc.deal_monthly_cents, calc.contract_total_cents, calc.first_year_amount_cents)
# 2667888 30698991 30698991  ← 核算表 C01
```

`compute_quote` 同时接受 pydantic 模型与原始 dict；出参 `QuoteCalc` 把每个中间值都外露（折扣拆分、免租截断来源、行明细），便于对账与审计。

## 三、测试

```
python -m pytest -q              # 61 passed
python scripts/scan_no_http.py   # 扫描 app/：7 个文件、0 命中、退出码 0
python -m compileall app         # 语法与字节码检查，退出码 0
```

| 测试文件 | 用例数 | 覆盖内容 |
| --- | --- | --- |
| tests/test_calc_table.py | 22 | 20 个手算用例逐字段核对 18 列；用例编号连续；输入快照 |
| tests/test_calc_table_doc.py | 3 | 解析 docs/checks/calc-table.md 汇总表，逐格与引擎、JSON 比对 |
| tests/test_properties.py | 5 | hypothesis 1000 例：金额非负且自洽、让利率对 manual_discount_bps 单调不减、首年 ≤ 合同总额、确定性 |
| tests/test_first_year.py | 7 | 租期 6 个月时首年 = 合同总额（四种付款周期 + 5000 bps 顶格 + 额外免租 60 天）；12 个月相等、13 个月不等 |
| tests/test_validation.py | 20 | 错误码与路径、数量/租期/折扣/免租边界、365 天与租期截断、零合同金额、dict 入口 |
| tests/test_scan_no_http.py | 4 | 扫描器在 app/ 0 命中、在反向对照样本上必须命中 |

属性测试固定 `max_examples=1000`、`derandomize=True`，同一提交每次重跑得到同一组样例。

## 四、证据

| 文件 | 内容 |
| --- | --- |
| docs/checks/calc-table.md | 20 个用例的汇总表与逐条算式（手算过程） |
| docs/checks/calc-table.json | 同一份数据的机器可读版（测试直接读它逐字段比对） |
| docs/checks/calc-table.xlsx | 同一份数据的 Excel 版，供财务复核 |
| docs/checks/install.log | 干净虚拟环境安装 requirements.txt 的输出 |
| docs/checks/pytest.log | 全量测试输出 |
| docs/checks/scan-no-http.log | app/ 扫描结果（0 命中） |
| docs/checks/compileall.log | compileall 输出 |
| docs/checks/grep-no-http.log | `git grep -nE "requests|httpx|urllib|fetch|axios" -- app` 无命中的证据 |
| docs/checks/ac-evidence.log | 每条验收标准一行：判据命令、实测值、证据文件 |

## 五、设计要点

- 金额全程整数分：所有乘除都在整数上做「半入到分」（`(2·n + d) // (2·d)`），不出现浮点误差，也不依赖 Decimal 上下文。
- 逐行取整再求和：行明细之和恒等于合同级金额，对账不会差 1 分。
- 规则表与引擎分离：换价格只换规则表（带版本号与生效日），不改代码；出参回显 `rule_version_id` 与 `input_snapshot`，落库后可复算。
- 免租天数三重上限：规则赠送封顶、租期天数、合同 365 天；触顶时记录 `capped_by`，让「为什么只有 30 天」可解释。
- 校验前置、错误可定位：越界或拼错字段一律抛 `QuoteInputError`，带 `code` 与 `input.lines[0].quantity` 这类路径，不返回半成品。

## 六、已知边界

- 合同总额对 `manual_discount_bps` 不做严格单调保证：免租抵扣按「日租 = 成交月租 × 12 / 365 半入到分」再乘天数，日租取整会让合同总额在折扣每 +1 bps 时上下 1～2 分。让利率与成交月租本身单调不减/不增（属性测试覆盖）。
- 免租一律从起租日起连续计算，不支持把免租拆成多段或指定到某个中间月份。
- 规则表只支持「单一租期档 + 单一数量档」的线性叠加折扣，不支持阶梯累进或按行独立议价。
- 币种字段随规则表固定为 CNY，跨境多币种不在本单范围。
