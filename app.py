"""Web page and API for the public demo. Vercel serves the `app` object."""

import logging
import os

from flask import Flask, jsonify, render_template, request

from loglens.explain import explain_groups
from loglens.limits import DAILY_LIMIT, LimitUnavailable, make_counter, visitor_key
from loglens.parser import group_errors
from loglens.report import to_markdown

MAX_LINES = 200
MAX_CHARS = 40_000
MAX_GROUPS = 10
REPO_URL = os.environ.get("LOGLENS_REPO_URL", "https://github.com/xmaxxxx/loglens")
LIMIT_MESSAGE = "Demo limit reached. Clone it on GitHub to run your own with your API key."

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = 1_000_000
counter = make_counter()
log = logging.getLogger("loglens")


def fail(status: int, message: str, **extra):
    return jsonify(error=message, **extra), status


def client_address() -> str:
    # Vercel sets this header itself, so visitors cannot forge it there.
    if os.environ.get("VERCEL"):
        return request.headers.get("x-vercel-forwarded-for", "").split(",")[0]
    return request.remote_addr or ""


@app.get("/")
def index():
    return render_template(
        "index.html",
        max_lines=MAX_LINES,
        daily_limit=DAILY_LIMIT if counter else None,
        repo_url=REPO_URL,
    )


@app.errorhandler(413)
def too_large(_):
    return fail(413, f"That log is too big. The demo takes up to {MAX_LINES} lines.")


@app.post("/api/analyze")
def analyze():
    body = request.get_json(silent=True)
    text = body.get("log") if isinstance(body, dict) else None
    if not isinstance(text, str) or not text.strip():
        return fail(400, "Paste a log first.")
    text = text.strip("\r\n")
    line_count = len(text.splitlines())
    if line_count > MAX_LINES:
        return fail(
            413, f"This log has {line_count} lines. The demo takes up to {MAX_LINES}, so trim it."
        )
    if len(text) > MAX_CHARS:
        return fail(413, f"This log is too long. The demo takes up to {MAX_CHARS:,} characters.")

    groups = group_errors(text)
    if not groups:  # nothing is sent to OpenAI, so this does not use up an analysis
        return jsonify(groups=[], line_count=line_count)

    # A public deployment must have a counter. Your own copy at home needs no limit.
    if not os.environ.get("OPENAI_API_KEY") or (counter is None and os.environ.get("VERCEL")):
        log.error("Not configured: OPENAI_API_KEY or the Redis variables are missing")
        return fail(503, "LogLens is not set up yet: a server setting is missing.")

    remaining = None
    key = visitor_key(client_address())
    if counter:
        try:
            used = counter.add(key, 1)
        except LimitUnavailable as error:
            log.error("Rate limit store failed: %s", error)
            return fail(503, "The demo is unavailable right now. Please try again later.")
        if used > DAILY_LIMIT:
            return fail(429, LIMIT_MESSAGE, limit_reached=True)
        remaining = DAILY_LIMIT - used

    explanations, failure = explain_groups(groups, max_groups=MAX_GROUPS)
    if failure:
        log.error("OpenAI call failed: %s", failure)
    if not any(explanations):
        if counter:
            try:
                counter.add(key, -1)
            except LimitUnavailable as error:
                log.error("Could not give an analysis back: %s", error)
        return fail(502, "The AI service did not answer, so this try was not counted. Try again.")

    return jsonify(
        groups=[
            {
                "title": group.title,
                "count": group.count,
                "lines": group.lines,
                "sample": group.sample,
                "ai": explanation.model_dump() if explanation else None,
            }
            for group, explanation in zip(groups, explanations)
        ],
        line_count=line_count,
        remaining=remaining,
        markdown=to_markdown(groups, explanations),
    )


if __name__ == "__main__":
    app.run(port=int(os.environ.get("PORT", 5000)))
