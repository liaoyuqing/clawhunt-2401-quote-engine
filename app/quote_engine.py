"""报价计算引擎：全系统唯一允许产生报价金额的纯函数。

确定性执行 —— 不读时钟、不读环境变量、不查库、不发起网络请求、不调用模型服务；
同一 (rule_set, input) 永远返回同一结果。金额全程整数分，每步 ROUND_HALF_UP 取整到分。
"""

from __future__ import annotations

from typing import Any, Iterable

from pydantic import ValidationError

from .dates import add_days, parse_iso_date
from .errors import QuoteInputError
from .models import (
    FreeDaysCapSource,
    QuoteCalc,
    QuoteDiscountBreakdown,
    QuoteFreeDays,
    QuoteFreePeriod,
    QuoteInput,
    QuoteLineInput,
    QuoteLineResult,
    RuleSet,
)
from .money import apply_bps, ratio_ceil_bps, sum_cents
from .money import mul_div_half_up as _mul_div_half_up


class _Limits:
    """输入边界：超出即视为脏数据，直接报错，不做静默兜底。"""

    max_term_months = 120
    max_quantity = 1000
    max_lines = 50
    max_manual_discount_bps = 5000
    max_extra_free_days = 60
    max_total_free_days = 365


LIMITS = _Limits()


def _fail(path: str, detail: str) -> None:
    raise QuoteInputError("invalid_input", path, detail)


def _first_error_path(exc: ValidationError) -> str:
    errors = exc.errors()
    if not errors:
        return "input"
    loc = errors[0].get("loc") or ()
    return "input." + ".".join(str(part) for part in loc) if loc else "input"


def _coerce_input(raw: Any) -> QuoteInput:
    # 即使传入的是已构造的模型也重新校验一遍：model_copy(update=...) 会绕过字段校验，
    # 不重校验的话 120000.5 这类值会一路算到出参模型才炸，错误码也拿不到 invalid_input。
    payload = raw.model_dump(warnings=False) if isinstance(raw, QuoteInput) else raw
    try:
        return QuoteInput.model_validate(payload)
    except ValidationError as exc:
        raise QuoteInputError("invalid_input", _first_error_path(exc), str(exc.errors()[0].get("msg", "非法输入"))) from exc


def _coerce_rule_set(raw: Any) -> RuleSet:
    payload = raw.model_dump(warnings=False) if isinstance(raw, RuleSet) else raw
    try:
        return RuleSet.model_validate(payload)
    except ValidationError as exc:
        raise QuoteInputError("invalid_rule_set", _first_error_path(exc).replace("input.", "ruleSet.", 1), str(exc.errors()[0].get("msg", "规则表非法"))) from exc


def _validate_rule_set(rule_set: RuleSet) -> None:
    if not rule_set.rule_version_id:
        raise QuoteInputError("invalid_rule_set", "ruleSet.rule_version_id", "缺少规则版本号")
    if not rule_set.products:
        raise QuoteInputError("invalid_rule_set", "ruleSet.products", "价格规则不能为空")
    seen: set[str] = set()
    for product in rule_set.products:
        if product.product_type in seen:
            raise QuoteInputError("invalid_rule_set", "ruleSet.products", "产品编码重复: " + product.product_type)
        seen.add(product.product_type)
        if product.list_price_cents <= 0:
            raise QuoteInputError("invalid_rule_set", "ruleSet.products." + product.product_type, "标准单价必须是正整数分")
        if product.floor_price_cents < 0:
            raise QuoteInputError("invalid_rule_set", "ruleSet.products." + product.product_type, "底价必须是非负整数分")
    if not rule_set.term_tiers:
        raise QuoteInputError("invalid_rule_set", "ruleSet.term_tiers", "租期折扣档不能为空")
    if not rule_set.quantity_tiers:
        raise QuoteInputError("invalid_rule_set", "ruleSet.quantity_tiers", "数量折扣档不能为空")
    if rule_set.deposit_months < 0:
        raise QuoteInputError("invalid_rule_set", "ruleSet.deposit_months", "押金月数必须是非负整数")
    free = rule_set.free_days
    if free.per_term_months <= 0:
        raise QuoteInputError("invalid_rule_set", "ruleSet.free_days.per_term_months", "免租计算周期必须是正整数月")
    if free.free_days < 0 or free.max_free_days < 0:
        raise QuoteInputError("invalid_rule_set", "ruleSet.free_days", "免租天数必须是非负整数")


def _prepare_lines(rule_set: RuleSet, lines: Iterable[QuoteLineInput]) -> list[tuple[str, Any, int, list[str]]]:
    items = list(lines)
    if not items:
        _fail("input.lines", "至少需要一行报价")
    if len(items) > LIMITS.max_lines:
        _fail("input.lines", "报价行超过上限 " + str(LIMITS.max_lines))
    by_type = {product.product_type: product for product in rule_set.products}
    prepared: list[tuple[str, Any, int, list[str]]] = []
    for index, line in enumerate(items):
        path = "input.lines[" + str(index) + "]"
        product = by_type.get(line.product_type)
        if product is None:
            raise QuoteInputError("unknown_product", path + ".product_type", "规则表里没有产品 " + str(line.product_type))
        if line.quantity < 1 or line.quantity > LIMITS.max_quantity:
            _fail(path + ".quantity", "数量必须是 1.." + str(LIMITS.max_quantity) + " 的整数")
        unit_ids = list(line.unit_ids or [])
        if unit_ids:
            if len(unit_ids) != line.quantity:
                _fail(path + ".unit_ids", "工位号数量必须等于数量")
            if len(set(unit_ids)) != len(unit_ids):
                _fail(path + ".unit_ids", "工位号不能重复")
        line_id = line.line_id if line.line_id else "line-" + str(index + 1)
        prepared.append((line_id, product, line.quantity, unit_ids))
    return prepared


def _pick_term_tier(rule_set: RuleSet, term_months: int):
    best = None
    for tier in rule_set.term_tiers:
        if tier.min_term_months > term_months:
            continue
        if best is None or tier.min_term_months > best.min_term_months:
            best = tier
    if best is None:
        raise QuoteInputError("invalid_rule_set", "ruleSet.term_tiers", "没有覆盖 " + str(term_months) + " 个月的租期档")
    return best


def _pick_quantity_tier(rule_set: RuleSet, total_units: int):
    best = None
    for tier in rule_set.quantity_tiers:
        if tier.min_units > total_units:
            continue
        if best is None or tier.min_units > best.min_units:
            best = tier
    if best is None:
        raise QuoteInputError("invalid_rule_set", "ruleSet.quantity_tiers", "没有覆盖 " + str(total_units) + " 个工位的数量档")
    return best


def _pick_payment(rule_set: RuleSet, cycle: str):
    for item in rule_set.payment_cycles:
        if item.cycle == cycle:
            return item
    raise QuoteInputError("unsupported_payment_cycle", "input.payment_cycle", "规则表未配置付款周期 " + str(cycle))


def _resolve_free_days(rule_set: RuleSet, term_months: int, extra_free_days: int, start_date: str) -> QuoteFreeDays:
    rule = rule_set.free_days
    gift_raw = (term_months // rule.per_term_months) * rule.free_days
    rule_gift_days = min(gift_raw, rule.max_free_days)
    requested = rule_gift_days + extra_free_days
    lease_days = term_months * 365 // 12
    effective = min(requested, lease_days, LIMITS.max_total_free_days)
    capped_by: FreeDaysCapSource = "none"
    if effective < requested:
        # 两个上限同时触顶时，以 365 天合同上限为准（租期不足一年时以租期天数为准）
        capped_by = (
            "max_365_days"
            if requested > LIMITS.max_total_free_days and LIMITS.max_total_free_days <= lease_days
            else "lease_days"
        )
    return QuoteFreeDays(
        rule_gift_raw_days=gift_raw,
        rule_gift_days=rule_gift_days,
        extra_free_days=extra_free_days,
        requested_free_days=requested,
        effective_free_days=effective,
        capped_by=capped_by,
        lease_days=lease_days,
        free_period=QuoteFreePeriod(start_date=start_date, end_date_exclusive=add_days(start_date, effective, "input.start_date")),
    )


def _contract_total(monthly_cents: int, term_months: int, daily_rent_cents: int, free_days: int) -> int:
    raw = monthly_cents * term_months - daily_rent_cents * free_days
    return raw if raw > 0 else 0


def compute_quote(rule_set: RuleSet | dict, quote_input: QuoteInput | dict) -> QuoteCalc:
    """按需求 ①..⑨ 计算一份报价。rule_set 与 quote_input 都可以直接传 dict（内部用 pydantic 校验）。"""
    rules = _coerce_rule_set(rule_set)
    data = _coerce_input(quote_input)
    _validate_rule_set(rules)

    prepared = _prepare_lines(rules, data.lines)

    term_months = data.term_months
    if term_months < 1 or term_months > LIMITS.max_term_months:
        _fail("input.term_months", "租期必须是 1.." + str(LIMITS.max_term_months) + " 个月")
    manual_discount_bps = data.manual_discount_bps
    if manual_discount_bps < 0:
        _fail("input.manual_discount_bps", "不能为负")
    if manual_discount_bps > LIMITS.max_manual_discount_bps:
        _fail("input.manual_discount_bps", "手工折扣超过上限 " + str(LIMITS.max_manual_discount_bps))
    extra_free_days = data.extra_free_days
    if extra_free_days < 0:
        _fail("input.extra_free_days", "不能为负")
    if extra_free_days > LIMITS.max_extra_free_days:
        _fail("input.extra_free_days", "额外免租超过上限 " + str(LIMITS.max_extra_free_days))
    try:
        parse_iso_date(data.start_date, "input.start_date")
    except ValueError as exc:
        _fail("input.start_date", str(exc))

    payment = _pick_payment(rules, data.payment_cycle)
    term_tier = _pick_term_tier(rules, term_months)
    total_units = sum(line[2] for line in prepared)
    quantity_tier = _pick_quantity_tier(rules, total_units)
    rule_discount_bps = term_tier.discount_bps + payment.adjustment_bps + quantity_tier.discount_bps

    # ① ② ③：逐行标准月租 → 规则月租 → 成交月租，每步半入到分
    line_results: list[QuoteLineResult] = []
    for line_id, product, quantity, unit_ids in prepared:
        standard_monthly_cents = product.list_price_cents * quantity
        rule_monthly_cents = apply_bps(standard_monthly_cents, rule_discount_bps)
        deal_monthly_cents = apply_bps(rule_monthly_cents, manual_discount_bps)
        deal_unit_price_cents = _mul_div_half_up(deal_monthly_cents, 1, quantity)
        line_results.append(
            QuoteLineResult(
                line_id=line_id,
                product_type=product.product_type,
                display_name=product.display_name,
                quantity=quantity,
                unit_ids=unit_ids,
                list_price_cents=product.list_price_cents,
                standard_monthly_cents=standard_monthly_cents,
                rule_monthly_cents=rule_monthly_cents,
                deal_monthly_cents=deal_monthly_cents,
                deal_unit_price_cents=deal_unit_price_cents,
                floor_price_cents=product.floor_price_cents,
                below_floor=deal_unit_price_cents < product.floor_price_cents,
            )
        )

    standard_monthly_cents = sum_cents([line.standard_monthly_cents for line in line_results])
    rule_monthly_cents = sum_cents([line.rule_monthly_cents for line in line_results])
    deal_monthly_cents = sum_cents([line.deal_monthly_cents for line in line_results])

    # ④ ⑤ ⑥ ⑦：免租天数 → 日租 → 合同总额 → 首年金额
    free_days = _resolve_free_days(rules, term_months, extra_free_days, data.start_date)
    daily_rent_cents = _mul_div_half_up(deal_monthly_cents, 12, 365)
    contract_total_cents = _contract_total(deal_monthly_cents, term_months, daily_rent_cents, free_days.effective_free_days)

    first_year_months = min(term_months, 12)
    if term_months <= 12:
        first_year_amount_cents = contract_total_cents
    else:
        first_year_amount_cents = max(0, deal_monthly_cents * 12 - daily_rent_cents * min(free_days.effective_free_days, LIMITS.max_total_free_days))

    # ⑧ 押金
    deposit_cents = deal_monthly_cents * rules.deposit_months

    # ⑨ 让利率：分母为不含手工折扣与额外免租的规则合同总额
    rule_daily_rent_cents = _mul_div_half_up(rule_monthly_cents, 12, 365)
    rule_free_days = min(free_days.rule_gift_days, free_days.lease_days, LIMITS.max_total_free_days)
    rule_contract_total_cents = _contract_total(rule_monthly_cents, term_months, rule_daily_rent_cents, rule_free_days)
    if rule_contract_total_cents == 0:
        concession_bps = 0
    else:
        concession_bps = ratio_ceil_bps(max(0, rule_contract_total_cents - contract_total_cents), rule_contract_total_cents)

    return QuoteCalc(
        rule_version_id=rules.rule_version_id,
        rule_effective_from=rules.effective_from,
        currency=rules.currency,
        lines=line_results,
        total_units=total_units,
        standard_monthly_cents=standard_monthly_cents,
        discount=QuoteDiscountBreakdown(
            term_bps=term_tier.discount_bps,
            payment_bps=payment.adjustment_bps,
            quantity_bps=quantity_tier.discount_bps,
            total_bps=rule_discount_bps,
            term_tier_min_months=term_tier.min_term_months,
            quantity_tier_min_units=quantity_tier.min_units,
        ),
        rule_monthly_cents=rule_monthly_cents,
        manual_discount_bps=manual_discount_bps,
        deal_monthly_cents=deal_monthly_cents,
        free_days=free_days,
        daily_rent_cents=daily_rent_cents,
        term_months=term_months,
        contract_total_cents=contract_total_cents,
        rule_contract_total_cents=rule_contract_total_cents,
        first_year_amount_cents=first_year_amount_cents,
        first_year_months=first_year_months,
        deposit_cents=deposit_cents,
        concession_bps=concession_bps,
        below_floor=any(line.below_floor for line in line_results),
        input_snapshot=data,
    )
