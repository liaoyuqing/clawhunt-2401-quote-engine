"""AC3：租期 6 个月时首年金额等于合同总额。"""

from __future__ import annotations

import pytest

from app.models import QuoteInput, QuoteLineInput
from app.quote_engine import compute_quote
from app.rules import DEFAULT_RULE_SET


def _six_months(cycle: str, manual_bps: int = 0, extra_free_days: int = 0) -> QuoteInput:
    return QuoteInput(
        term_months=6,
        payment_cycle=cycle,  # type: ignore[arg-type]
        start_date="2026-04-01",
        manual_discount_bps=manual_bps,
        extra_free_days=extra_free_days,
        lines=[QuoteLineInput(product_type="open_desk", quantity=8)],
    )


@pytest.mark.parametrize(
    ("cycle", "manual_bps", "extra_free_days"),
    [
        ("monthly", 0, 0),
        ("quarterly", 300, 0),
        ("semiannual", 1000, 10),
        ("annual", 5000, 0),
        ("monthly", 0, 60),
    ],
    ids=["月付", "季付-手工300", "半年付-手工1000-额外10", "年付-手工5000顶格", "月付-额外免租60"],
)
def test_six_month_term_has_first_year_equal_to_contract(cycle: str, manual_bps: int, extra_free_days: int) -> None:
    calc = compute_quote(DEFAULT_RULE_SET, _six_months(cycle, manual_bps, extra_free_days))
    assert calc.term_months == 6
    assert calc.first_year_months == 6
    assert calc.first_year_amount_cents == calc.contract_total_cents


def test_calc_table_c02_is_six_months() -> None:
    """核算表 C02：6 个月 · 季付 · 8 个开放工位，首年与合同同为 5,673,600 分。"""
    calc = compute_quote(DEFAULT_RULE_SET, _six_months("quarterly"))
    assert calc.deal_monthly_cents == 945600
    assert calc.contract_total_cents == 5673600
    assert calc.first_year_amount_cents == 5673600


def test_twelve_month_term_also_equals_but_thirteen_month_does_not() -> None:
    twelve = QuoteInput(
        term_months=12,
        payment_cycle="annual",
        start_date="2026-01-15",
        manual_discount_bps=0,
        extra_free_days=0,
        lines=[QuoteLineInput(product_type="open_desk", quantity=100)],
    )
    assert compute_quote(DEFAULT_RULE_SET, twelve).first_year_amount_cents == compute_quote(DEFAULT_RULE_SET, twelve).contract_total_cents

    thirteen = twelve.model_copy(update={"term_months": 13})
    calc13 = compute_quote(DEFAULT_RULE_SET, thirteen)
    assert calc13.first_year_months == 12
    assert calc13.first_year_amount_cents < calc13.contract_total_cents
    assert calc13.first_year_amount_cents == 129797265
    assert calc13.contract_total_cents == 141077265
