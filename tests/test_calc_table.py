"""AC1：20 个手算用例与核算表（docs/checks/calc-table.md / .json）逐分一致。"""

from __future__ import annotations

import pytest

from app.quote_engine import compute_quote
from app.rules import DEFAULT_RULE_SET
from tests.helpers import camel_to_snake, load_calc_table

TABLE = load_calc_table()
CASES = TABLE["cases"]


def test_table_has_twenty_cases_with_continuous_ids():
    assert len(CASES) == 20
    assert [case["id"] for case in CASES] == [f"C{i:02d}" for i in range(1, 21)]


@pytest.mark.parametrize("case", CASES, ids=[case["id"] for case in CASES])
def test_case_matches_calc_table(case: dict) -> None:
    """逐字段核对核算表的 18 列：输入侧 7 列 + 结果侧 11 列。"""
    raw_input = case["input"]
    expect = case["expect"]
    calc = compute_quote(DEFAULT_RULE_SET, camel_to_snake(raw_input))

    # 输入侧 7 列：用例、场景、工位数、租期月、付款、手工 bps、额外免租
    assert calc.rule_version_id == TABLE["ruleSet"]
    assert calc.total_units == sum(line["quantity"] for line in raw_input["lines"])
    assert calc.term_months == raw_input["termMonths"]
    assert calc.manual_discount_bps == raw_input["manualDiscountBps"]
    assert calc.free_days.extra_free_days == raw_input["extraFreeDays"]

    # 结果侧 11 列
    assert calc.standard_monthly_cents == expect["standardMonthlyCents"]
    discount = expect["discount"]
    assert (
        calc.discount.term_bps,
        calc.discount.payment_bps,
        calc.discount.quantity_bps,
        calc.discount.total_bps,
    ) == (discount["termBps"], discount["paymentBps"], discount["quantityBps"], discount["totalBps"])
    assert calc.rule_monthly_cents == expect["ruleMonthlyCents"]
    assert calc.deal_monthly_cents == expect["dealMonthlyCents"]
    free_days = expect["freeDays"]
    assert calc.free_days.rule_gift_raw_days == free_days["ruleGiftRawDays"]
    assert calc.free_days.rule_gift_days == free_days["ruleGiftDays"]
    assert calc.free_days.effective_free_days == free_days["effectiveFreeDays"]
    assert calc.free_days.capped_by == free_days["cappedBy"]
    assert calc.free_days.lease_days == free_days["leaseDays"]
    assert calc.daily_rent_cents == expect["dailyRentCents"]
    assert calc.contract_total_cents == expect["contractTotalCents"]
    assert calc.first_year_amount_cents == expect["firstYearAmountCents"]
    assert calc.deposit_cents == expect["depositCents"]
    assert calc.concession_bps == expect["concessionBps"]
    assert calc.below_floor == expect["belowFloor"]
    assert calc.rule_contract_total_cents == expect["ruleContractTotalCents"]

    # 行明细：行号、成交单价、是否破底价
    assert len(calc.lines) == len(expect["lines"])
    for got, want in zip(calc.lines, expect["lines"]):
        assert got.line_id == want["lineId"]
        assert got.deal_unit_price_cents == want["dealUnitPriceCents"]
        assert got.below_floor == want["belowFloor"]


def test_input_snapshot_is_frozen_json_copy() -> None:
    case = CASES[0]
    calc = compute_quote(DEFAULT_RULE_SET, camel_to_snake(case["input"]))
    snapshot = calc.input_snapshot.model_dump()
    assert snapshot["term_months"] == 12
    assert snapshot["lines"][0]["product_type"] == "open_desk"
    assert snapshot["lines"][0]["quantity"] == 24
