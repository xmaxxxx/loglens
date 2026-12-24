"""Daily per-visitor limit for the public demo, counted in Upstash Redis."""

import hashlib
import ipaddress
import json
import os
import urllib.request
from datetime import datetime, timezone

DAILY_LIMIT = 3
DAY_SECONDS = 86400


class LimitUnavailable(Exception):
    """The counter cannot be reached, so the limit cannot be enforced."""


class RedisCounter:
    def __init__(self, url: str, token: str):
        self.url, self.token = url.rstrip("/"), token

    def _run(self, *commands: list) -> list:
        request = urllib.request.Request(
            f"{self.url}/multi-exec",
            data=json.dumps(commands).encode(),
            headers={"Authorization": f"Bearer {self.token}", "Content-Type": "application/json"},
        )
        try:
            with urllib.request.urlopen(request, timeout=5) as response:
                return [item["result"] for item in json.load(response)]
        except (OSError, ValueError, KeyError, TypeError) as error:
            raise LimitUnavailable(str(error)) from error

    def add(self, key: str, amount: int) -> int:
        return int(self._run(["INCRBY", key, amount], ["EXPIRE", key, DAY_SECONDS])[0])


def make_counter() -> RedisCounter | None:
    env = os.environ
    url = env.get("KV_REST_API_URL") or env.get("UPSTASH_REDIS_REST_URL")
    token = env.get("KV_REST_API_TOKEN") or env.get("UPSTASH_REDIS_REST_TOKEN")
    return RedisCounter(url, token) if url and token else None


def visitor_key(address: str) -> str:
    """Build today's counter key. The address is hashed, so it is not stored as is."""
    try:
        ip = ipaddress.ip_address(address.strip())
        if ip.version == 6:  # one household usually controls a whole /64
            ip = ipaddress.ip_network(f"{ip}/64", strict=False).network_address
        address = str(ip)
    except ValueError:
        address = "unknown"
    day = datetime.now(timezone.utc).date().isoformat()
    salt = os.environ.get("OPENAI_API_KEY", "")
    return f"loglens:{day}:{hashlib.sha256(f'{salt}{address}'.encode()).hexdigest()[:32]}"
