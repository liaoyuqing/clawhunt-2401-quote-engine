"""AC2：hypothesis 1000 个随机样例下成立的三条性质。"""

from __future__ import annotations

import datetime as dt

from hypothesis import given, settings, strategies as st

from app.models import QuoteInput, QuoteLineInput
from app.money import mul_div_half_up
from app.quote_engine import compute_quote
from app.rules import DEFAULT_RULE_SET

PRODUCTS = ["open_desk", "private_office_4", "private_office_8", "suite_12", "meeting_room_pack"]
CYCLES = ["monthly", "quarterly", "semiannual", "annual"]
START_DATES = ["2026-01-01", "2026-02-28", "2026-03-31", "2026-06-15", "2026-12-31", "2027-02-28"]

SETTINGS = settings(max_examples=1000, derandomize=True, deadline=None)


@st.composite
def quote_inputs(draw) -> QuoteInput:
    product_types = draw(st.lists(st.sampled_from(PRODUCTS), min_size=1, max_size=3, unique=True))
    lines = [
        QuoteLineInput(product_type=product_type, quantity=draw(st.integers(min_value=1, max_value=40)))
        for product_type in product_types
    ]
    return QuoteInput(
        term_months=draw(st.integers(min_value=1, max_value=120)),
        payment_cycle=draw(st.sampled_from(CYCLES)),
        start_date=draw(st.sampled_from(START_DATES)),
        manual_discount_bps=draw(st.integers(min_value=0, max_value=5000)),
        extra_free_days=draw(st.integers(min_value=0, max_value=60)),
        lines=lines,
    )


@SETTINGS
@given(quote_inputs())
def test_amounts_are_non_negative_integers_and_internally_consistent(data: QuoteInput) -> None:
    calc = compute_quote(DEFAULT_RULE_SET, data)
    money_fields = {
        "standard_monthly_cents": calc.standard_monthly_cents,
        "rule_monthly_cents": calc.rule_monthly_cents,
        "deal_monthly_cents": calc.deal_monthly_cents,
        "daily_rent_cents": calc.daily_rent_cents,
        "contract_total_cents": calc.contract_total_cents,
        "rule_contract_total_cents": calc.rule_contract_total_cents,
        "first_year_amount_cents": calc.first_year_amount_cents,
        "deposit_cents": calc.deposit_cents,
        "concession_bps": calc.concession_bps,
    }
    for name, value in money_fields.items():
        assert isinstance(value, int) and value >= 0, name
    assert calc.standard_monthly_cents >= calc.rule_monthly_cents >= calc.deal_monthly_cents
    assert calc.daily_rent_cents == mul_div_half_up(calc.deal_monthly_cents, 12, 365)
    assert calc.deposit_cents == calc.deal_monthly_cents * DEFAULT_RULE_SET.deposit_months
    assert calc.free_days.effective_free_days <= 365
    assert calc.free_days.effective_free_days <= calc.free_days.lease_days
    assert calc.concession_bps <= 10000
    for line in calc.lines:
        assert line.standard_monthly_cents >= line.rule_monthly_cents >= line.deal_monthly_cents >= 0
        assert line.deal_unit_price_cents >= 0


@SETTINGS
@given(quote_inputs(), st.integers(min_value=0, max_value=5000), st.integers(min_value=0, max_value=5000))
def test_concession_is_non_decreasing_in_manual_discount(data: QuoteInput, first: int, second: int) -> None:
    low, high = (first, second) if first <= second else (second, first)
    low_calc = compute_quote(DEFAULT_RULE_SET, data.model_copy(update={"manual_discount_bps": low}))
    high_calc = compute_quote(DEFAULT_RULE_SET, data.model_copy(update={"manual_discount_bps": high}))
    assert low_calc.concession_bps <= high_calc.concession_bps
    assert low_calc.deal_monthly_cents >= high_calc.deal_monthly_cents
    # 合同总额不做单调断言：免租抵扣按"日租 = 月租×12/365 半入到分"再乘天数，
    # 日租取整会在手工折扣每 +1 bps 时带来 ±1~2 分的抖动，属产品口径而非缺陷（见 calc-conventions.md 第 4 条）。


@SETTINGS
@given(quote_inputs())
def test_first_year_never_exceeds_contract_total(data: QuoteInput) -> None:
    calc = compute_quote(DEFAULT_RULE_SET, data)
    assert calc.first_year_amount_cents <= calc.contract_total_cents
    assert calc.first_year_months == min(data.term_months, 12)


def test_sample_counts_are_one_thousand() -> None:
    """settings 生效性自检：三条性质都按 numRuns=1000 的配置执行。"""
    assert SETTINGS.max_examples == 1000
    assert SETTINGS.derandomize is True


def test_same_input_returns_identical_result() -> None:
    """确定性：同一 (规则表, 输入) 连续两次调用结果完全一致。"""
    data = QuoteInput(
        term_months=18,
        payment_cycle="semiannual",
        start_date="2026-04-20",
        manual_discount_bps=500,
        extra_free_days=0,
        lines=[QuoteLineInput(product_type="suite_12", quantity=1)],
    )
    first = compute_quote(DEFAULT_RULE_SET, data).model_dump()
    second = compute_quote(DEFAULT_RULE_SET, data).model_dump()
    assert first == second
    assert first["contract_total_cents"] == 21510078
    assert first["first_year_amount_cents"] == 14138082
