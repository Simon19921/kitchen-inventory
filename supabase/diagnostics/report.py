#!/usr/bin/env python3
"""Turns a data-only dump of the diagnostics schema into a short Markdown report.

Used by the "Error log" workflow (.github/workflows/errors.yml):
    python3 supabase/diagnostics/report.py errors.sql [days]
Prints a count per error over the last <days> days (default 7), then the latest 100 lines.
The lines hold only codes, screens, versions and code positions (migration 20261219030000).
"""
import sys
from collections import Counter
from datetime import datetime, timedelta, timezone

COLUMNS = ["id", "at", "kind", "code", "screen", "version", "detail", "platform"]


def unescape(value: str) -> str:
    if value == "\\N":
        return ""
    return value.replace("\\t", " ").replace("\\n", " ").replace("\\\\", "\\")


def read_rows(path: str) -> list[dict]:
    rows, inside, columns = [], False, COLUMNS
    with open(path, encoding="utf-8") as f:
        for line in f:
            line = line.rstrip("\n")
            if line.startswith('COPY "diagnostics"."app_errors"'):
                inside = True
                columns = [c.strip().strip('"') for c in line[line.index("(") + 1 : line.index(")")].split(",")]
                continue
            if inside:
                if line == "\\.":
                    break
                rows.append(dict(zip(columns, (unescape(v) for v in line.split("\t")))))
    return rows


def when(row: dict) -> datetime:
    text = row["at"].replace(" ", "T")
    if text.endswith("+00"):
        text += ":00"
    return datetime.fromisoformat(text)


def cell(value: str) -> str:
    return (value or "–").replace("|", "/")


def main() -> None:
    path = sys.argv[1]
    days = int(sys.argv[2]) if len(sys.argv) > 2 else 7
    rows = sorted(read_rows(path), key=when, reverse=True)
    since = datetime.now(timezone.utc) - timedelta(days=days)
    recent = [r for r in rows if when(r) >= since]
    print(f"## Error log: {len(recent)} lines in the last {days} days ({len(rows)} kept, 30 days at most)\n")
    if not rows:
        print("No errors recorded.")
        return
    counts = Counter((r["kind"], r["code"], r["screen"]) for r in recent)
    if counts:
        print("| Times | Kind | Code | Screen | Last seen (UTC) | Versions | Platforms |\n|---:|---|---|---|---|---|---|")
        for (kind, code, screen), n in counts.most_common(30):
            same = [r for r in recent if (r["kind"], r["code"], r["screen"]) == (kind, code, screen)]
            versions = ", ".join(sorted({r["version"] for r in same}))
            platforms = ", ".join(sorted({r.get("platform", "") for r in same} - {""}))
            print(f"| {n} | {kind} | {cell(code)} | {cell(screen)} | {when(same[0]):%Y-%m-%d %H:%M} | {cell(versions)} | {cell(platforms)} |")
    print("\n### Latest 100\n\n| When (UTC) | Kind | Code | Screen | Version | Platform | Detail |\n|---|---|---|---|---|---|---|")
    for r in rows[:100]:
        print(f"| {when(r):%Y-%m-%d %H:%M} | {r['kind']} | {cell(r['code'])} | {cell(r['screen'])} | {cell(r['version'])} | {cell(r.get('platform', ''))} | {cell(r.get('detail', ''))} |")


if __name__ == "__main__":
    main()
