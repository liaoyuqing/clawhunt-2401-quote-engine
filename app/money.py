"""金额与万分比运算：全部整数分，中间量用 Python 大整数，不经过浮点。"""

from __future__ import annotations


def require_non_negative_int(value: object, path: str, max_value: int | None = None) -> int:
    """校验非负整数；bool 不算整数（避免 True 被当成 1）。"""
    if isinstance(value, bool) or not isinstance(value, int):
        raise ValueError(f"必须是整数: {path}")
    if value < 0:
        raise ValueError(f"不能为负: {path}")
    if max_value is not None and value > max_value:
        raise ValueError(f"超出上限 {max_value}: {path}")
    return value


def mul_div_half_up(value: int, numerator: int, denominator: int) -> int:
    """value × numerator / denominator，按 ROUND_HALF_UP 取整到分。

    等价于 round_half_up(value * numerator / denominator)，但全程整数运算：
    (2 * n + d) // (2 * d)，非负数上无浮点误差。
    """
    if denominator <= 0:
        raise ValueError("分母必须为正")
    if value < 0 or numerator < 0:
        raise ValueError("金额运算只接受非负数")
    n = value * numerator
    d = denominator
    return (2 * n + d) // (2 * d)


def apply_bps(amount: int, bps: int) -> int:
    """按万分比打折：amount × (10000 − bps) / 10000，半入到分。"""
    if bps < 0 or bps > 10000:
        raise ValueError("折扣 bps 必须在 0..10000")
    return mul_div_half_up(amount, 10000 - bps, 10000)


def ratio_ceil_bps(numerator: int, denominator: int) -> int:
    """ceil(numerator × 10000 / denominator)，用于让利率向上取整。"""
    if denominator <= 0:
        raise ValueError("分母必须为正")
    if numerator < 0:
        raise ValueError("让利率分子不能为负")
    return (numerator * 10000 + denominator - 1) // denominator


def sum_cents(values: list[int]) -> int:
    total = 0
    for value in values:
        total += value
    return total
