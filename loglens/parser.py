"""Find errors in a raw log, then group the ones that are really the same error."""

import json
import re
from dataclasses import dataclass, field

ANSI = re.compile(r"\x1b\[[0-9;?]*[ -/]*[@-~]")
TIMESTAMP = re.compile(
    r"\[?\b\d{4}[-/]\d\d[-/]\d\d[T ]\d\d:\d\d:\d\d(?:[.,]\d+)?(?:\s?(?:Z|[+-]\d\d:?\d\d))?\]?"
    r"|\[?\b\d\d/[A-Z][a-z]{2}/\d{4}:\d\d:\d\d:\d\d(?: [+-]\d{4})?\]?"
    r"|\b[A-Z][a-z]{2} [ \d]\d \d\d:\d\d:\d\d\b"
    r"|\[?\b\d\d:\d\d:\d\d(?:[.,]\d+)?\b\]?"
)

ERROR_WORDS = "ERROR|FATAL|CRITICAL|SEVERE|PANIC|EMERG|ALERT"
OTHER_WORDS = "TRACE|DEBUG|INFO|NOTICE|WARN|WARNING"
# A level is an upper-case word, a bracketed word ([error]) or a level=error pair.
LEVEL = re.compile(
    rf"\b(?P<upper>{ERROR_WORDS}|{OTHER_WORDS})\b"
    rf"|\[(?:\w+:)?(?P<bracket>(?i:{ERROR_WORDS}|{OTHER_WORDS}))\]"
    rf"|\blevel=\"?(?P<pair>(?i:{ERROR_WORDS}|{OTHER_WORDS}))\b"
)
EXCEPTION = re.compile(
    r"^(?:Uncaught |Unhandled |Exception in thread \"[^\"]*\" )*"
    r"(?:[A-Za-z_][\w$]*\.)*[A-Z]\w*(?:Error|Exception|Interrupt|Exit)(?: \[\w+\])?(?::|$)"
)
PLAIN_ERROR = re.compile(
    r"^(?:error|fatal|panic)(?:\[\w+\])?:"
    r"|\berror(?: [A-Z]+\d+)?:"
    r"|^(?:uncaught|unhandled)\b"
    r"|command not found|segmentation fault|permission denied|no such file or directory"
    r"|\" 5\d\d (?:\d+|-)",
    re.IGNORECASE,
)
NPM = re.compile(r"^npm (?:ERR!|error)")
FRAME = re.compile(r'File "[^"]+", line \d+')
CHAINED = re.compile(
    r"^(?:During handling of the above exception|The above exception was the direct cause)"
)
CONTINUATION = re.compile(r"^(?:\s+\S|Caused by:|\.\.\. \d+ more|[}\])]+[;,]?$)")

SECRETS = [
    (re.compile(r"\b(?:sk|pk|rk)[-_][\w-]{16,}"), "[REDACTED]"),
    (re.compile(r"\b(?:gh[pousr]_\w{20,}|github_pat_\w{20,}|AKIA[0-9A-Z]{16})\b"), "[REDACTED]"),
    (re.compile(r"\beyJ[\w-]+\.[\w-]+\.[\w-]+"), "[REDACTED]"),
    (re.compile(r"(?i)(\bbearer\s+)[\w.~+/=-]{8,}"), r"\1[REDACTED]"),
    (re.compile(r"(://[^\s:/@]+:)[^\s/@]+(@)"), r"\1[REDACTED]\2"),
    (
        re.compile(
            r"(?i)((?:password|passwd|pwd|secret|api[_-]?key|access[_-]?token)"
            r"[\"']?\s*[=:]\s*[\"']?)[^\s\"',;&]+"
        ),
        r"\1[REDACTED]",
    ),
]


@dataclass
class ErrorGroup:
    title: str
    sample: str
    lines: list[int] = field(default_factory=list)  # 1-based line of each occurrence

    @property
    def count(self) -> int:
        return len(self.lines)


@dataclass
class _Event:
    line: int
    header: str
    text: list[str]
    has_level: bool = False
    exception: str = ""
    npm: bool = False


def redact(text: str) -> str:
    """Mask common credential formats. A safety net, not a guarantee."""
    for pattern, replacement in SECRETS:
        text = pattern.sub(replacement, text)
    return text


def _level(line: str) -> str:
    """Return 'error', 'other' or '' for the first log level near the line's start."""
    match = LEVEL.search(line[:120])
    if not match:
        return ""
    word = (match["upper"] or match["bracket"] or match["pair"]).upper()
    return "error" if word in ERROR_WORDS.split("|") else "other"


def _from_json(line: str) -> tuple[str, str] | None:
    """Read a structured log line as (level, message)."""
    if not line.lstrip().startswith("{"):
        return None
    try:
        data = json.loads(line)
    except ValueError:
        return None
    level = str(data.get("level") or data.get("severity") or "").upper()
    message = data.get("message") or data.get("msg") or data.get("error")
    if not level or not message:
        return None
    # pino and bunyan use numbers: 50 is error, 60 is fatal.
    is_error = level in ERROR_WORDS.split("|") or level in ("50", "60")
    return ("error" if is_error else "other", str(message))


def _clean(line: str) -> str:
    """Drop the timestamp and level so only the message is left."""
    line = TIMESTAMP.sub("", line, count=1)
    match = LEVEL.search(line[:120])
    if match and not line[: match.start()].strip(" -|:[]"):
        line = line[match.end() :]
    return re.sub(r"\s+", " ", line).strip(" -|:]") or "Unknown error"


def fingerprint(message: str) -> str:
    """Replace the parts that change between repeats: ids, addresses, numbers."""
    text = TIMESTAMP.sub("<time>", message)
    text = re.sub(r"\b[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\b", "<id>", text, flags=re.I)
    text = re.sub(r"\b0x[0-9a-f]+\b", "<hex>", text, flags=re.I)
    text = re.sub(r"\b(?=[0-9a-f]*\d)(?=[0-9a-f]*[a-f])[0-9a-f]{8,}\b", "<id>", text, flags=re.I)
    text = re.sub(r"\b\d{1,3}(?:\.\d{1,3}){3}\b", "<ip>", text)

    def number(match: re.Match) -> str:
        value, before = match[0], text[: match.start()]
        # The status code or service port is what makes these errors different.
        if re.fullmatch(r"[45]\d\d", value) and re.search(r"(?i)(?:http\S*|status|code)\W*$", before):
            return value
        if re.search(r"[\w>]:$", before) and value.isdigit() and 10 <= int(value) < 32768:
            if re.search(r"(?:<ip>|localhost|\.\w+|[a-z][\w-]*):$", before) and not re.search(
                r"\.(?:py|js|ts|tsx|jsx|java|go|rb|rs|c|cpp|php):$", before
            ):
                return value
        return "<n>"

    text = re.sub(r"\b\d+(?:\.\d+)?(?=(?:ms|s|m|h|kb|mb|gb|b|%)?\b)", number, text, flags=re.I)
    return re.sub(r"\s+", " ", text).strip().lower()


def _find_events(lines: list[str]) -> list[_Event]:
    events: list[_Event] = []
    current: _Event | None = None  # the event that following lines may belong to
    in_traceback = False
    after_frame = False
    chained = False

    for number, line in enumerate(lines, 1):
        stripped = line.strip()

        if in_traceback and TIMESTAMP.match(stripped):
            in_traceback = False  # the traceback was cut off and a new log line begins

        if in_traceback and current:
            current.text.append(line)
            # Pasting can strip the indentation, so also accept a bare frame and its code line.
            is_frame = bool(FRAME.match(stripped))
            is_code = after_frame and not EXCEPTION.match(stripped)
            if stripped and not line[0].isspace() and not is_frame and not is_code:
                current.exception = stripped
                in_traceback = False
            if stripped:
                after_frame = is_frame
            continue

        if not stripped:
            continue

        if current and CHAINED.match(stripped):
            current.text.append(line)
            chained = True
            continue

        if "Traceback (most recent call last)" in line:
            joins = current and (chained or (current.has_level and not current.exception))
            if _level(line) == "error":  # the log message and traceback share a line
                message = _clean(line.split("Traceback (most recent call last)")[0])
                current = _Event(number, message, [line], has_level=True)
                events.append(current)
            elif joins:
                current.text.append(line)
            else:
                current = _Event(number, "Python traceback", [line])
                events.append(current)
            in_traceback, chained, after_frame = True, False, False
            continue
        chained = False

        if NPM.match(stripped):
            if current and current.npm:
                current.text.append(line)
            else:
                current = _Event(number, stripped, [line], npm=True)
                events.append(current)
            continue

        structured = _from_json(line)
        level = structured[0] if structured else _level(line)
        is_exception = bool(EXCEPTION.match(stripped))

        # A stack frame, or the exception printed under the log line that reported it.
        if current and not current.npm and not level:
            if CONTINUATION.match(line):
                current.text.append(line)
                continue
            if is_exception and current.has_level and not current.exception:
                current.text.append(line)
                current.exception = stripped
                continue

        if level == "error" or (not level and (is_exception or PLAIN_ERROR.search(stripped))):
            message = structured[1] if structured else _clean(line)
            current = _Event(number, message, [line], has_level=level == "error")
            if is_exception:
                current.exception = stripped
            events.append(current)
        else:
            current = None

    return events


def group_errors(log: str) -> list[ErrorGroup]:
    """Return the distinct errors in a log, most common first."""
    lines = redact(ANSI.sub("", log)).splitlines()
    groups: dict[str, ErrorGroup] = {}
    for event in _find_events(lines):
        title = event.exception or event.header
        key = fingerprint(title)
        if key not in groups:
            groups[key] = ErrorGroup(title=title[:300], sample="\n".join(event.text))
        groups[key].lines.append(event.line)
    return sorted(groups.values(), key=lambda g: (-g.count, g.lines[0]))
