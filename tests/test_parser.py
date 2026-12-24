import pytest

from loglens.parser import fingerprint, group_errors


def titles(log):
    return [(g.title, g.count) for g in group_errors(log)]


def test_repeats_are_grouped_and_sorted_by_count():
    log = """2026-01-01 10:00:00 ERROR disk full
2026-01-01 10:00:01 INFO ok
2026-01-01 10:00:02 ERROR timeout after 30ms for user 17
2026-01-01 10:00:03 ERROR timeout after 45ms for user 99"""
    assert titles(log) == [("timeout after 30ms for user 17", 2), ("disk full", 1)]
    assert group_errors(log)[0].lines == [3, 4]


def test_log_line_and_its_traceback_are_one_error():
    log = """ERROR in app: Exception on /pay [POST]
Traceback (most recent call last):
  File "a.py", line 1, in f
    g()
KeyError: 'total'
INFO done"""
    (group,) = group_errors(log)
    assert group.title == "KeyError: 'total'"
    assert "a.py" in group.sample and "done" not in group.sample


def test_chained_traceback_is_one_error():
    log = """Traceback (most recent call last):
  File "a.py", line 1, in f
KeyError: 'x'

During handling of the above exception, another exception occurred:

Traceback (most recent call last):
  File "a.py", line 3, in f
ValueError: bad x"""
    assert titles(log) == [("ValueError: bad x", 1)]


def test_java_and_node_stacks():
    log = """2026-01-01 10:00:00 ERROR [main] Request failed
java.lang.IllegalStateException: no pool
\tat com.acme.Db.get(Db.java:10)
Caused by: java.net.ConnectException: refused
\t... 3 more
TypeError: x is not a function
    at run (/srv/a.js:1:2)
TypeError: x is not a function
    at run (/srv/a.js:1:2)"""
    assert titles(log) == [
        ("TypeError: x is not a function", 2),
        ("java.lang.IllegalStateException: no pool", 1),
    ]


def test_npm_block_is_one_error():
    assert titles("npm ERR! code ERESOLVE\nnpm ERR! could not resolve\nnpm ERR! see log") == [
        ("npm ERR! code ERESOLVE", 1)
    ]


def test_json_logs():
    log = """{"level":"error","msg":"queue 12 stalled"}
{"level":"info","msg":"error count: 0"}
{"level":50,"msg":"queue 13 stalled"}"""
    assert titles(log) == [("queue 12 stalled", 2)]


@pytest.mark.parametrize(
    "line",
    ["INFO finished, error: none", "2026-01-01 10:00:00 WARN slow", "all tests passed", ""],
)
def test_lines_that_are_not_errors(line):
    assert group_errors(line) == []


@pytest.mark.parametrize(
    "line",
    [
        "src/a.ts(3,5): error TS2322: Type 'string' is not assignable",
        "error[E0382]: borrow of moved value",
        "fatal: not a git repository",
        "bash: foo: command not found",
        "Segmentation fault (core dumped)",
        '1.2.3.4 - - [01/Jan/2026:10:00:00 +0000] "GET / HTTP/1.1" 502 157',
        "[error] 31#31: upstream timed out",
        "\x1b[31mERROR\x1b[0m something broke",
    ],
)
def test_common_error_lines(line):
    assert len(group_errors(line)) == 1


@pytest.mark.parametrize(
    "a, b",
    [
        ("HTTP 404 from api", "HTTP 500 from api"),
        ("refused 10.0.0.1:5432", "refused 10.0.0.1:6379"),
        ("KeyError: 'name'", "KeyError: 'email'"),
        ("error TS2322: bad", "error TS2345: bad"),
    ],
)
def test_different_errors_stay_apart(a, b):
    assert fingerprint(a) != fingerprint(b)


@pytest.mark.parametrize(
    "a, b",
    [
        ("job 9b2f6c1e-1111-4222-8333-abcdefabcdef died", "job 0a1b2c3d-1111-4222-8333-abcdefabcdef died"),
        ("refused 10.0.0.1:5432", "refused 10.0.0.2:5432"),
        ("bad pointer 0xdeadbeef", "bad pointer 0x1234"),
        ("a.py:12: oops", "a.py:40: oops"),
        ("took 1.5s", "took 22s"),
    ],
)
def test_same_error_with_new_values_matches(a, b):
    assert fingerprint(a) == fingerprint(b)


def test_secrets_are_masked():
    log = (
        "ERROR login password=hunter2 failed\n"
        "ERROR db postgres://app:s3cret@db/x refused\n"
        "ERROR key sk-proj-abcdefghijklmnop1234 rejected\n"
        "ERROR header Authorization: Bearer abcdef123456 rejected"
    )
    text = "\n".join(g.title + g.sample for g in group_errors(log))
    for secret in ("hunter2", "s3cret", "abcdefghijklmnop", "abcdef123456"):
        assert secret not in text


def test_traceback_that_lost_its_line_breaks_and_indentation():
    # What a phone keyboard can make of a pasted log.
    log = """2026-12-23 18:02:19 ERROR payment.client charge failed: HTTP 401

2026-12-23 18:02:21 ERROR checkout Could not read cart for user 1042 Traceback (most recent call last):

File "/app/checkout.py", line 57, in get_cart

items = session["cart"]

KeyError: 'cart'"""
    payment, cart = group_errors(log)
    assert payment.title.endswith("HTTP 401") and "cart" not in payment.sample
    assert cart.title == "KeyError: 'cart'" and cart.lines == [3]
    assert "checkout.py" in cart.sample and "payment" not in cart.sample


def test_cut_off_traceback_does_not_swallow_the_next_error():
    log = """Traceback (most recent call last):
  File "a.py", line 1, in f
2026-01-01 10:00:00 ERROR disk full"""
    assert titles(log) == [("Python traceback", 1), ("disk full", 1)]
