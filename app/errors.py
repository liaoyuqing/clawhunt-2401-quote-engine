"""错误类型：脏数据一律显式报错，不返回半成品金额。"""

from __future__ import annotations

from typing import Literal

QuoteErrorCode = Literal[
    "invalid_rule_set",
    "invalid_input",
    "unknown_product",
    "unsupported_payment_cycle",
]


class QuoteInputError(ValueError):
    """报价入参或规则表不合法。

    code   —— 稳定错误码，调用方按码分派，不解析文案；
    path   —— 出错的字段路径，便于前端定位；
    detail —— 人类可读说明，仅用于日志与提示。
    """

    def __init__(self, code: QuoteErrorCode, path: str, detail: str) -> None:
        super().__init__(f"{code} at {path}: {detail}")
        self.code = code
        self.path = path
        self.detail = detail
