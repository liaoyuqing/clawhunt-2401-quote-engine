"""输入校验与边界：错误码、路径、免租封顶来源。"""

from __future__ import annotations

import pytest

from app.errors import QuoteInputError
from app.models import QuoteInput, QuoteLineInput
from app.quote_engine import compute_quote
from app.rules import DEFAULT_RULE_SET


def _input(**updates) -> QuoteInput:
    base = QuoteInput(
        term_months=12,
        payment_cycle="annual",
        start_date="2026-03-01",
        manual_discount_bps=0,
        extra_free_days=0,
        lines=[QuoteLineInput(product_type="open_desk", quantity=4)],
    )
    return base.model_copy(update=updates)


def _assert_error(code: str, path_prefix: str, rule_set, quote_input) -> QuoteInputError:
    with pytest.raises(QuoteInputError) as caught:
        compute_quote(rule_set, quote_input)
    error = caught.value
    assert error.code == code
    assert str(error.path).startswith(path_prefix), error.path
    assert error.detail
    return error


def test_unknown_product_is_reported_with_path() -> None:
    bad = _input(lines=[QuoteLineInput(product_type="hot_desk", quantity=1)])
    _assert_error("unknown_product", "input.lines[0].product_type", DEFAULT_RULE_SET, bad)


@pytest.mark.parametrize(
    ("field", "value", "path"),
    [
        ("quantity", 0, "input.lines[0].quantity"),
        ("quantity", 1001, "input.lines[0].quantity"),
    ],
)
def test_line_quantity_bounds(field: str, value: int, path: str) -> None:
    bad = _input(lines=[QuoteLineInput(product_type="open_desk", quantity=value)])
    _assert_error("invalid_input", path, DEFAULT_RULE_SET, bad)


@pytest.mark.parametrize("term", [0, 121])
def test_term_months_bounds(term: int) -> None:
    _assert_error("invalid_input", "input.term_months", DEFAULT_RULE_SET, _input(term_months=term))


@pytest.mark.parametrize("bps", [-1, 5001])
def test_manual_discount_bounds(bps: int) -> None:
    _assert_error("invalid_input", "input.manual_discount_bps", DEFAULT_RULE_SET, _input(manual_discount_bps=bps))


@pytest.mark.parametrize("extra", [-1, 61])
def test_extra_free_days_bounds(extra: int) -> None:
    _assert_error("invalid_input", "input.extra_free_days", DEFAULT_RULE_SET, _input(extra_free_days=extra))


def test_invalid_calendar_date_is_rejected() -> None:
    _assert_error("invalid_input", "input.start_date", DEFAULT_RULE_SET, _input(start_date="2026-02-30"))


def test_empty_lines_are_rejected() -> None:
    _assert_error("invalid_input", "input.lines", DEFAULT_RULE_SET, _input(lines=[]))


def test_too_many_lines_are_rejected() -> None:
    lines = [
        QuoteLineInput(product_type="open_desk", quantity=1, line_id="line-" + str(index))
        for index in range(51)
    ]
    _assert_error("invalid_input", "input.lines", DEFAULT_RULE_SET, _input(lines=lines))


def test_unit_ids_must_match_quantity_and_be_unique() -> None:
    short = _input(lines=[QuoteLineInput(product_type="open_desk", quantity=2, unit_ids=["A"])])
    _assert_error("invalid_input", "input.lines[0].unit_ids", DEFAULT_RULE_SET, short)
    duplicated = _input(lines=[QuoteLineInput(product_type="open_desk", quantity=2, unit_ids=["A", "A"])])
    _assert_error("invalid_input", "input.lines[0].unit_ids", DEFAULT_RULE_SET, duplicated)


def test_payment_cycle_missing_from_rule_set() -> None:
    reduced = DEFAULT_RULE_SET.model_copy(
        update={"payment_cycles": [item for item in DEFAULT_RULE_SET.payment_cycles if item.cycle != "annual"]}
    )
    _assert_error("unsupported_payment_cycle", "input.payment_cycle", reduced, _input())


def test_rule_set_without_term_coverage_is_invalid_rule_set() -> None:
    narrow = DEFAULT_RULE_SET.model_copy(
        update={"term_tiers": [item for item in DEFAULT_RULE_SET.term_tiers if item.min_term_months >= 24]}
    )
    _assert_error("invalid_rule_set", "ruleSet.term_tiers", narrow, _input(term_months=1))


def test_total_free_days_cap_uses_365_boundary() -> None:
    generous = DEFAULT_RULE_SET.model_copy(
        update={"free_days": DEFAULT_RULE_SET.free_days.model_copy(update={"free_days": 400, "max_free_days": 400})}
    )
    calc = compute_quote(generous, _input(term_months=12, payment_cycle="monthly"))
    assert calc.free_days.requested_free_days == 400
    assert calc.free_days.effective_free_days == 365
    assert calc.free_days.capped_by == "max_365_days"
    assert calc.free_days.lease_days == 365


def test_short_lease_caps_free_days_by_lease_length() -> None:
    calc = compute_quote(DEFAULT_RULE_SET, _input(term_months=1, payment_cycle="monthly", extra_free_days=60))
    assert calc.free_days.requested_free_days == 60
    assert calc.free_days.effective_free_days == calc.free_days.lease_days
    assert calc.free_days.effective_free_days == 30
    assert calc.free_days.capped_by == "lease_days"
    assert calc.free_days.free_period.start_date == "2026-03-01"
    assert calc.free_days.free_period.end_date_exclusive == "2026-03-31"


def test_free_days_larger_than_contract_drive_total_to_zero() -> None:
    cheap = DEFAULT_RULE_SET.model_copy(
        update={
            "products": [
                DEFAULT_RULE_SET.products[0].model_copy(
                    update={"product_type": "desk_trial", "list_price_cents": 60, "floor_price_cents": 0}
                )
            ],
            "free_days": DEFAULT_RULE_SET.free_days.model_copy(update={"free_days": 365, "max_free_days": 365}),
        }
    )
    calc = compute_quote(cheap, _input(lines=[QuoteLineInput(product_type="desk_trial", quantity=1)]))
    assert calc.standard_monthly_cents == 60
    assert calc.deal_monthly_cents == 58  # 年付 200 + 12 个月档 200 = 400 bps 规则折扣
    assert calc.contract_total_cents == 0
    assert calc.first_year_amount_cents == 0
    assert calc.concession_bps == 0


def test_dict_input_is_coerced_and_validated() -> None:
    payload = {
        "term_months": 6,
        "payment_cycle": "quarterly",
        "start_date": "2026-04-01",
        "manual_discount_bps": 0,
        "extra_free_days": 0,
        "lines": [{"product_type": "open_desk", "quantity": 8}],
    }
    calc = compute_quote(DEFAULT_RULE_SET, payload)
    assert calc.contract_total_cents == 5673600

    with pytest.raises(QuoteInputError) as caught:
        compute_quote(DEFAULT_RULE_SET, {**payload, "mystery_field": 1})
    assert caught.value.code == "invalid_input"


def test_non_integer_amounts_are_rejected() -> None:
    bad = DEFAULT_RULE_SET.model_copy(
        update={"products": [DEFAULT_RULE_SET.products[0].model_copy(update={"list_price_cents": 120000.5})]}
    )
    with pytest.raises(QuoteInputError) as caught:
        compute_quote(bad, _input())
    assert caught.value.code == "invalid_rule_set"
