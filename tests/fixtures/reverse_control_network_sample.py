"""反向对照样本：故意包含网络调用，用来证明 scripts/scan_no_http.py 真的会命中。

本文件不属于 app/，不会被 AC4 的扫描范围统计；仅由 tests/test_scan_no_http.py 引用。
"""

import requests


def fetch_remote_rule_set(url: str) -> dict:
    response = requests.get(url, timeout=5)
    return response.json()
