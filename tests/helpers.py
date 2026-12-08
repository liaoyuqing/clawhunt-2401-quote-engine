"""测试公共工具：camelCase 台账 → pydantic 模型所需的 snake_case。"""

from __future__ import annotations

import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CALC_TABLE_JSON = ROOT / "docs" / "checks" / "calc-table.json"
CALC_TABLE_MD = ROOT / "docs" / "checks" / "calc-table.md"

_CAMEL = re.compile(r"(?<!^)(?=[A-Z])")


def camel_to_snake(value: object) -> object:
    if isinstance(value, dict):
        return {_CAMEL.sub("_", key).lower(): camel_to_snake(item) for key, item in value.items()}
    if isinstance(value, list):
        return [camel_to_snake(item) for item in value]
    return value


def load_calc_table() -> dict:
    return json.loads(CALC_TABLE_JSON.read_text(encoding="utf-8"))


def cases() -> list[dict]:
    return load_calc_table()["cases"]
