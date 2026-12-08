"""AC4 自检：扫描器在 app/ 下 0 命中，在反向对照样本上必须命中。"""

from __future__ import annotations

import os
import subprocess
import sys
from pathlib import Path

from scripts.scan_no_http import PATTERNS, scan_source

ROOT = Path(__file__).resolve().parents[1]


def test_pattern_set_covers_the_required_network_markers() -> None:
    names = {name for name, _ in PATTERNS}
    assert {"http-client", "requests", "httpx", "urllib", "aiohttp", "websocket", "url-literal"} <= names
    assert len(PATTERNS) >= 10


def test_app_directory_has_zero_hits() -> None:
    completed = subprocess.run(
        [sys.executable, "scripts/scan_no_http.py"],
        cwd=ROOT,
        capture_output=True,
        text=True,
        encoding="utf-8",
        env={**os.environ, "PYTHONIOENCODING": "utf-8"},
    )
    assert completed.returncode == 0, completed.stdout + completed.stderr
    assert "命中：0" in completed.stdout


def test_reverse_control_sample_is_flagged() -> None:
    completed = subprocess.run(
        [sys.executable, "scripts/scan_no_http.py", "--path", "tests/fixtures/reverse_control_network_sample.py"],
        cwd=ROOT,
        capture_output=True,
        text=True,
        encoding="utf-8",
        env={**os.environ, "PYTHONIOENCODING": "utf-8"},
    )
    assert completed.returncode == 1
    assert "requests" in completed.stdout


def test_inline_snippets_are_detected() -> None:
    assert scan_source("value = requests.get(url)")
    assert scan_source("import httpx")
    assert scan_source("BASE = \"http://example.test\"")
    assert not scan_source("from app.money import apply_bps")
