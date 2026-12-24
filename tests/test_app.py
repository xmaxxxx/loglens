from types import SimpleNamespace

import openai
import pytest

import app as web
from loglens.explain import Explanation
from loglens.limits import LimitUnavailable, RedisCounter, make_counter, visitor_key

LOG = "ERROR disk full"
ANSWER = Explanation(explanation="Full.", likely_cause="Logs.", suggested_fix="Clean.")


class MemoryCounter:
    def __init__(self):
        self.counts = {}

    def add(self, key, amount):
        self.counts[key] = self.counts.get(key, 0) + amount
        return self.counts[key]


@pytest.fixture
def calls(monkeypatch):
    """Replace the OpenAI call and record each use."""
    made = []

    def fake(client, group, model):
        made.append(group.title)
        return ANSWER

    monkeypatch.setenv("OPENAI_API_KEY", "test")
    monkeypatch.delenv("VERCEL", raising=False)
    monkeypatch.setattr("loglens.explain.explain_group", fake)
    monkeypatch.setattr(web, "counter", MemoryCounter())
    return made


def post(log, **kwargs):
    return web.app.test_client().post("/api/analyze", json={"log": log}, **kwargs)


def test_page_loads():
    page = web.app.test_client().get("/")
    assert page.status_code == 200 and b"LogLens" in page.data


def test_fourth_analysis_is_refused(calls):
    assert [post(LOG).get_json().get("remaining") for _ in range(3)] == [2, 1, 0]
    refused = post(LOG)
    assert refused.status_code == 429
    assert refused.get_json()["error"] == (
        "Demo limit reached. Clone it on GitHub to run your own with your API key."
    )
    assert len(calls) == 3


def test_visitors_are_counted_apart_on_vercel(calls, monkeypatch):
    monkeypatch.setenv("VERCEL", "1")
    for _ in range(4):
        last = post(LOG, headers={"x-vercel-forwarded-for": "1.1.1.1"})
    assert last.status_code == 429
    assert post(LOG, headers={"x-vercel-forwarded-for": "2.2.2.2"}).status_code == 200


def test_log_size_limits(calls):
    assert post("\n".join([LOG] * 200) + "\n").status_code == 200
    assert post("\n".join([LOG] * 201)).status_code == 413
    assert post("ERROR " + "x" * 40_000).status_code == 413
    assert post("x" * 1_100_000).status_code == 413
    assert len(calls) == 1


def test_bad_or_clean_input_is_free(calls):
    assert post("  ").status_code == 400
    assert web.app.test_client().post("/api/analyze", data="no").status_code == 400
    assert web.app.test_client().post("/api/analyze", json=[1]).status_code == 400
    assert post("INFO fine").get_json()["groups"] == []
    assert not calls and not web.counter.counts


def test_at_most_ten_calls_per_analysis(calls):
    log = "\n".join(f"ERROR problem {chr(97 + i) * 3}" for i in range(15))
    groups = post(log).get_json()["groups"]
    assert len(groups) == 15 and len(calls) == 10
    assert groups[9]["ai"] and groups[10]["ai"] is None


def test_failed_ai_call_is_not_counted(calls, monkeypatch):
    def broken(*_):
        raise openai.APIConnectionError(request=SimpleNamespace(headers={}))

    monkeypatch.setattr("loglens.explain.explain_group", broken)
    assert post(LOG).status_code == 502
    assert list(web.counter.counts.values()) == [0]


def test_no_ai_calls_when_limit_cannot_be_enforced(calls, monkeypatch):
    monkeypatch.setenv("VERCEL", "1")

    class Down:
        def add(self, *_):
            raise LimitUnavailable("down")

    for counter in (None, Down()):
        monkeypatch.setattr(web, "counter", counter)
        assert post(LOG).status_code == 503
    assert not calls


def test_own_copy_has_no_daily_limit(calls, monkeypatch):
    monkeypatch.setattr(web, "counter", None)
    assert [post(LOG).status_code for _ in range(5)] == [200] * 5


def test_counter_choice(monkeypatch):
    for name in ("KV_REST_API_URL", "KV_REST_API_TOKEN", "UPSTASH_REDIS_REST_URL",
                 "UPSTASH_REDIS_REST_TOKEN"):
        monkeypatch.delenv(name, raising=False)
    assert make_counter() is None
    monkeypatch.setenv("KV_REST_API_URL", "https://redis.test")
    monkeypatch.setenv("KV_REST_API_TOKEN", "t")
    assert isinstance(make_counter(), RedisCounter)


def test_visitor_key_hides_address_and_groups_ipv6():
    assert "1.2.3.4" not in visitor_key("1.2.3.4")
    assert visitor_key("2001:db8::1") == visitor_key("2001:db8::2")
    assert visitor_key("2001:db8::1") != visitor_key("2001:db8:0:1::1")
