#!/usr/bin/env python3
"""AC4 证据工具：扫描纯函数层是否出现网络 / AI 调用痕迹。

用法：
    python scripts/scan_no_http.py                # 扫描 app/，无命中退出码 0
    python scripts/scan_no_http.py --path tests/fixtures/reverse_control_network_sample.py
                                                # 反向对照，预期退出码 1

任何命中都会打印 文件:行号: 模式 与原始代码行，并以退出码 1 结束，便于 CI 拦截。
"""

from __future__ import annotations

import argparse
import re
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[1]
DEFAULT_TARGET = REPO_ROOT / "app"

PATTERNS: list[tuple[str, str]] = [
    ("http-client", r"\b(fetch|axios)\s*\("),
    ("requests", r"\b(import|from)\s+requests\b|\brequests\.(get|post|put|patch|delete|request)\b"),
    ("httpx", r"\b(import|from)\s+httpx\b|\bhttpx\.(get|post|put|patch|delete|Client|AsyncClient)\b"),
    ("urllib", r"\b(import|from)\s+urllib\b|\burllib\.(request|parse)\.(urlopen|urlencode)\b"),
    ("aiohttp", r"\b(import|from)\s+aiohttp\b"),
    ("websocket", r"\b(import|from)\s+websockets?\b"),
    ("http-server", r"\b(fastapi|flask|starlette|uvicorn|django)\b"),
    ("url-literal", r"https?://"),
    ("ai-sdk", r"\b(openai|anthropic|langchain|llama_index|transformers|vertexai)\b"),
    ("ai-call", r"\b(chat_completion|completions\.create|generate_content)\b"),
]


def scan_source(text: str) -> list[tuple[int, str, str]]:
    hits: list[tuple[int, str, str]] = []
    for number, line in enumerate(text.splitlines(), start=1):
        stripped = line.strip()
        if stripped.startswith("#"):
            continue
        for name, pattern in PATTERNS:
            if re.search(pattern, line, flags=re.IGNORECASE):
                hits.append((number, name, line.rstrip()))
                break
    return hits


def collect_files(target: Path) -> list[Path]:
    if target.is_file():
        return [target]
    return sorted(path for path in target.rglob("*.py") if "__pycache__" not in path.parts)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="扫描纯函数层中的网络与 AI 调用痕迹")
    parser.add_argument("--path", default=str(DEFAULT_TARGET), help="要扫描的文件或目录")
    parser.add_argument("--quiet", action="store_true", help="只输出汇总行")
    args = parser.parse_args(argv)

    target = Path(args.path)
    if not target.is_absolute():
        target = (Path.cwd() / target).resolve()
    if not target.exists():
        print(f"目标不存在：{args.path}", file=sys.stderr)
        return 2

    files = collect_files(target)
    total_hits = 0
    for path in files:
        hits = scan_source(path.read_text(encoding="utf-8"))
        total_hits += len(hits)
        if not hits or args.quiet:
            continue
        relative = path.relative_to(REPO_ROOT) if path.is_relative_to(REPO_ROOT) else path
        for number, name, line in hits:
            print(f"{relative}:{number}: [{name}] {line}")

    relative_target = target.relative_to(REPO_ROOT) if target.is_relative_to(REPO_ROOT) else target
    print(f"扫描目录：{relative_target}")
    print(f"扫描文件：{len(files)}")
    print(f"命中：{total_hits}")
    print(f"模式数：{len(PATTERNS)}")
    return 1 if total_hits else 0


if __name__ == "__main__":
    raise SystemExit(main())
