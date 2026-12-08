"""纯日期运算：按日历日加减，不依赖运行环境时区，同一输入永远同一结果。"""

from __future__ import annotations

import datetime as dt

_ISO = r"^\d{4}-\d{2}-\d{2}$"


def parse_iso_date(value: str, path: str) -> dt.date:
    if not isinstance(value, str):
        raise ValueError(f"必须是 YYYY-MM-DD: {path}")
    import re

    if not re.match(_ISO, value):
        raise ValueError(f"必须是 YYYY-MM-DD: {path}")
    try:
        return dt.date.fromisoformat(value)
    except ValueError as exc:
        raise ValueError(f"不是有效日期: {path}") from exc


def add_days(value: str, days: int, path: str) -> str:
    start = parse_iso_date(value, path)
    return (start + dt.timedelta(days=days)).isoformat()
