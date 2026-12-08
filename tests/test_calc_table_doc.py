"""AC1 交叉核对：逐格解析 docs/checks/calc-table.md 的汇总表，与 calc-table.json 比对。"""

from __future__ import annotations

from app.quote_engine import compute_quote
from app.rules import DEFAULT_RULE_SET
from tests.helpers import CALC_TABLE_MD, camel_to_snake, load_calc_table

PAYMENT_LABELS = {"monthly": "月付", "quarterly": "季付", "semiannual": "半年付", "annual": "年付"}
HEADER = [
    "用例", "场景", "工位数", "租期月", "付款", "手工 bps", "额外免租", "标准月租",
    "租期/付款/数量 bps", "规则月租", "成交月租", "免租天数", "日租", "合同总额",
    "首年金额", "押金", "让利率 bps", "低于底价",
]


def _rows() -> tuple[list[str], list[list[str]]]:
    lines = CALC_TABLE_MD.read_text(encoding="utf-8").splitlines()
    header: list[str] = []
    rows: list[list[str]] = []
    for line in lines:
        if not line.startswith("|"):
            continue
        cells = [cell.strip() for cell in line.strip().strip("|").split("|")]
        if cells[0] == "用例":
            header = cells
        elif cells[0].startswith("C") and cells[0][1:].isdigit():
            rows.append(cells)
    return header, rows


def _int(cell: str) -> int:
    return int(cell.replace(",", ""))


def test_summary_table_header_is_the_eighteen_agreed_columns() -> None:
    header, rows = _rows()
    assert header == HEADER
    assert len(rows) == 20


def test_every_markdown_cell_matches_the_engine() -> None:
    table = load_calc_table()
    _, rows = _rows()
    for case, row in zip(table["cases"], rows):
        raw_input, expect, free_days = case["input"], case["expect"], case["expect"]["freeDays"]
        calc = compute_quote(DEFAULT_RULE_SET, camel_to_snake(raw_input))
        discount = expect["discount"]
        expected_row = [
            case["id"],
            case["title"],
            str(calc.total_units),
            str(calc.term_months),
            PAYMENT_LABELS[raw_input["paymentCycle"]],
            str(raw_input["manualDiscountBps"]),
            str(raw_input["extraFreeDays"]),
            f"{calc.standard_monthly_cents:,}",
            f'{discount["termBps"]}/{discount["paymentBps"]}/{discount["quantityBps"]}',
            f"{calc.rule_monthly_cents:,}",
            f"{calc.deal_monthly_cents:,}",
            str(free_days["effectiveFreeDays"]),
            f"{calc.daily_rent_cents:,}",
            f"{calc.contract_total_cents:,}",
            f"{calc.first_year_amount_cents:,}",
            f"{calc.deposit_cents:,}",
            str(calc.concession_bps),
            "是" if calc.below_floor else "否",
        ]
        assert row == expected_row, f"{case['id']} 汇总表与引擎不一致"


def test_doc_numbers_equal_json_numbers() -> None:
    """表格里的数字逐列等于 calc-table.json，避免"文档与数据源"两份真相。"""
    table = load_calc_table()
    _, rows = _rows()
    for case, row in zip(table["cases"], rows):
        expect = case["expect"]
        assert _int(row[7]) == expect["standardMonthlyCents"], case["id"]
        assert _int(row[9]) == expect["ruleMonthlyCents"], case["id"]
        assert _int(row[10]) == expect["dealMonthlyCents"], case["id"]
        assert _int(row[12]) == expect["dailyRentCents"], case["id"]
        assert _int(row[13]) == expect["contractTotalCents"], case["id"]
        assert _int(row[14]) == expect["firstYearAmountCents"], case["id"]
        assert _int(row[15]) == expect["depositCents"], case["id"]
        assert _int(row[16]) == expect["concessionBps"], case["id"]
