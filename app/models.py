"""报价引擎的入参与出参模型（pydantic v2）。

金额一律整数分（int），不接受浮点；extra="forbid" 让拼错的字段名尽早暴露。
"""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

PaymentCycle = Literal["monthly", "quarterly", "semiannual", "annual"]
FreeDaysCapSource = Literal["none", "lease_days", "max_365_days"]


class _StrictModel(BaseModel):
    model_config = ConfigDict(extra="forbid")


class ProductRule(_StrictModel):
    product_type: str
    display_name: str
    list_price_cents: int
    floor_price_cents: int
    unit_label: str = "个"


class TermTier(_StrictModel):
    min_term_months: int
    discount_bps: int


class QuantityTier(_StrictModel):
    min_units: int
    discount_bps: int


class PaymentCycleRule(_StrictModel):
    cycle: PaymentCycle
    label: str
    adjustment_bps: int


class FreeDaysRule(_StrictModel):
    per_term_months: int
    free_days: int
    max_free_days: int


class RuleSet(_StrictModel):
    rule_version_id: str
    effective_from: str
    currency: str
    products: list[ProductRule]
    term_tiers: list[TermTier]
    quantity_tiers: list[QuantityTier]
    payment_cycles: list[PaymentCycleRule]
    free_days: FreeDaysRule
    deposit_months: int


class QuoteLineInput(_StrictModel):
    product_type: str
    quantity: int
    line_id: str | None = None
    unit_ids: list[str] = Field(default_factory=list)


class QuoteInput(_StrictModel):
    """compute_quote 的入参。字段口径与需求原文一一对应。"""

    term_months: int
    payment_cycle: PaymentCycle
    start_date: str
    manual_discount_bps: int = 0
    extra_free_days: int = 0
    lines: list[QuoteLineInput]


class QuoteFreePeriod(_StrictModel):
    start_date: str
    end_date_exclusive: str


class QuoteFreeDays(_StrictModel):
    rule_gift_raw_days: int
    rule_gift_days: int
    extra_free_days: int
    requested_free_days: int
    effective_free_days: int
    capped_by: FreeDaysCapSource
    lease_days: int
    free_period: QuoteFreePeriod


class QuoteDiscountBreakdown(_StrictModel):
    term_bps: int
    payment_bps: int
    quantity_bps: int
    total_bps: int
    term_tier_min_months: int
    quantity_tier_min_units: int


class QuoteLineResult(_StrictModel):
    line_id: str
    product_type: str
    display_name: str
    quantity: int
    unit_ids: list[str]
    list_price_cents: int
    standard_monthly_cents: int
    rule_monthly_cents: int
    deal_monthly_cents: int
    deal_unit_price_cents: int
    floor_price_cents: int
    below_floor: bool


class QuoteCalc(_StrictModel):
    """单一报价的完整计算结果：中间值全部外露，便于复核与审计。"""

    rule_version_id: str
    rule_effective_from: str
    currency: str
    lines: list[QuoteLineResult]
    total_units: int
    standard_monthly_cents: int
    discount: QuoteDiscountBreakdown
    rule_monthly_cents: int
    manual_discount_bps: int
    deal_monthly_cents: int
    free_days: QuoteFreeDays
    daily_rent_cents: int
    term_months: int
    contract_total_cents: int
    rule_contract_total_cents: int
    first_year_amount_cents: int
    first_year_months: int
    deposit_cents: int
    concession_bps: int
    below_floor: bool
    input_snapshot: QuoteInput
