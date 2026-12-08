"""默认价格规则表（虚构数据，仅用于演示与测试）。

生产环境由规则表工单落库后按 rule_version_id 读取，本引擎只接收传入的 RuleSet，
不自己读库、不自己取配置。
"""

from __future__ import annotations

from .models import FreeDaysRule, PaymentCycleRule, ProductRule, QuantityTier, RuleSet, TermTier

DEFAULT_RULE_SET = RuleSet(
    rule_version_id="QR-2026-07-A",
    effective_from="2026-07-01",
    currency="CNY",
    products=[
        ProductRule(product_type="open_desk", display_name="开放工位", list_price_cents=120000, floor_price_cents=84000, unit_label="工位"),
        ProductRule(product_type="private_office_4", display_name="四人独立办公室", list_price_cents=480000, floor_price_cents=336000, unit_label="间"),
        ProductRule(product_type="private_office_8", display_name="八人独立办公室", list_price_cents=880000, floor_price_cents=616000, unit_label="间"),
        ProductRule(product_type="suite_12", display_name="十二人套间", list_price_cents=1333333, floor_price_cents=933331, unit_label="间"),
        ProductRule(product_type="meeting_room_pack", display_name="会议室包月", list_price_cents=60000, floor_price_cents=42000, unit_label="包"),
    ],
    term_tiers=[
        TermTier(min_term_months=1, discount_bps=0),
        TermTier(min_term_months=6, discount_bps=100),
        TermTier(min_term_months=12, discount_bps=200),
        TermTier(min_term_months=24, discount_bps=300),
        TermTier(min_term_months=36, discount_bps=400),
    ],
    quantity_tiers=[
        QuantityTier(min_units=1, discount_bps=0),
        QuantityTier(min_units=10, discount_bps=50),
        QuantityTier(min_units=25, discount_bps=100),
        QuantityTier(min_units=50, discount_bps=200),
    ],
    payment_cycles=[
        PaymentCycleRule(cycle="monthly", label="月付", adjustment_bps=0),
        PaymentCycleRule(cycle="quarterly", label="季付", adjustment_bps=50),
        PaymentCycleRule(cycle="semiannual", label="半年付", adjustment_bps=100),
        PaymentCycleRule(cycle="annual", label="年付", adjustment_bps=200),
    ],
    free_days=FreeDaysRule(per_term_months=12, free_days=15, max_free_days=45),
    deposit_months=2,
)
