"""Write the summary as Markdown."""

import re

from .explain import Explanation
from .parser import ErrorGroup


def _times(count: int) -> str:
    return "once" if count == 1 else f"{count} times"


def _fence(text: str) -> str:
    """Fence a sample, using more backticks than the sample itself contains."""
    longest = max((len(run) for run in re.findall(r"`+", text)), default=0)
    ticks = "`" * max(3, longest + 1)
    return f"{ticks}text\n{text}\n{ticks}"


def _inline(text: str) -> str:
    """Stop log or model text from being read as Markdown or HTML."""
    return re.sub(r"([\\`*_\[\]<>#|])", r"\\\1", " ".join(text.split()))


def to_markdown(groups: list[ErrorGroup], explanations: list[Explanation | None]) -> str:
    total = sum(group.count for group in groups)
    out = [
        "# LogLens report",
        "",
        f"Errors found: {total}. Distinct errors: {len(groups)}. Most common first.",
    ]
    for index, (group, explanation) in enumerate(zip(groups, explanations), 1):
        where = ", ".join(map(str, group.lines[:10])) + (", ..." if group.count > 10 else "")
        out += [
            "",
            f"## {index}. {_inline(group.title)}",
            "",
            f"Seen {_times(group.count)} (log line {where}).",
            "",
        ]
        if explanation:
            out += [
                f"**What happened:** {_inline(explanation.explanation)}",
                "",
                f"**Likely cause:** {_inline(explanation.likely_cause)}",
                "",
                f"**Suggested fix:** {_inline(explanation.suggested_fix)}",
                "",
            ]
        else:
            out += ["No AI explanation for this error.", ""]
        out.append(_fence(group.sample))
    return "\n".join(out) + "\n"
