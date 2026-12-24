"""Command line: python -m loglens path/to/error.log"""

import argparse
import os
import sys
import textwrap
from pathlib import Path

from .explain import DEFAULT_MAX_GROUPS, Explanation, explain_groups
from .parser import ErrorGroup, group_errors
from .report import to_markdown


def decode(data: bytes) -> str:
    """Decode a log file. PowerShell's > writes UTF-16, so check for its marker."""
    if data[:2] in (b"\xff\xfe", b"\xfe\xff"):
        return data.decode("utf-16", errors="replace")
    return data.decode("utf-8-sig", errors="replace")


def format_text(groups: list[ErrorGroup], explanations: list[Explanation | None]) -> str:
    total = sum(group.count for group in groups)
    out = [f"Errors found: {total}   Distinct errors: {len(groups)}"]
    for group, explanation in zip(groups, explanations):
        out += ["", f"{group.count:>4}x  {group.title}", f"       first seen on line {group.lines[0]}"]
        if explanation:
            for label, text in (
                ("What happened", explanation.explanation),
                ("Likely cause", explanation.likely_cause),
                ("Suggested fix", explanation.suggested_fix),
            ):
                out.append(
                    textwrap.fill(
                        f"{label}: {text}", 88, initial_indent=" " * 7, subsequent_indent=" " * 9
                    )
                )
    return "\n".join(out)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="loglens", description="Explain the errors in a log file.")
    parser.add_argument("file", help="path to the log file, or - to read standard input")
    parser.add_argument("-o", "--output", help="also save the summary as a Markdown file")
    parser.add_argument("--no-ai", action="store_true", help="only group and count, no API calls")
    parser.add_argument("--model", help="OpenAI model to use")
    parser.add_argument(
        "--max-groups",
        type=int,
        default=DEFAULT_MAX_GROUPS,
        help="explain at most this many distinct errors (default: %(default)s)",
    )
    args = parser.parse_args(argv)
    if args.max_groups < 1:
        parser.error("--max-groups must be at least 1")

    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8", errors="replace")

    try:
        data = sys.stdin.buffer.read() if args.file == "-" else Path(args.file).read_bytes()
    except OSError as error:
        print(f"Cannot read {args.file}: {error.strerror}", file=sys.stderr)
        return 2

    groups = group_errors(decode(data))
    if not groups:
        print("No errors found in this log.")
        return 0

    explanations: list[Explanation | None] = [None] * len(groups)
    failure = None
    if not args.no_ai:
        if not os.environ.get("OPENAI_API_KEY"):
            print("Set OPENAI_API_KEY first, or use --no-ai to only group errors.", file=sys.stderr)
            return 2
        explanations, failure = explain_groups(groups, args.model, args.max_groups)

    print(format_text(groups, explanations))
    if not args.no_ai and len(groups) > args.max_groups:
        print(f"\nExplained the {args.max_groups} most common errors. Raise --max-groups for more.")
    if args.output:
        try:
            Path(args.output).write_text(to_markdown(groups, explanations), encoding="utf-8")
        except OSError as error:
            print(f"Cannot write {args.output}: {error.strerror}", file=sys.stderr)
            return 2
        print(f"\nReport saved to {args.output}")
    if failure:
        sys.stdout.flush()
        print(f"\nSome errors could not be explained: {failure}", file=sys.stderr)
        return 1
    return 0
