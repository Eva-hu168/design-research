# /// script
# requires-python = ">=3.10"
# dependencies = []
# ///
"""Reddit research data from the Arctic Shift archive API (https://arctic-shift.photon-reddit.com).

No Reddit account, browser or cookies are involved: Arctic Shift is a public archive of Reddit
posts and comments. Requests are paced, and rate-limit / timeout answers are waited out using
the headers the service sends. There is no Amazon command: automated Amazon access got an
account's review access revoked, so Amazon data is collected by hand (see README.md).

Usage (from this folder):
    uv run crawl.py search --subreddit Costco Zepbound ibs --query "fiber gummies" "sour gummies" --after 2024-01-01
    uv run crawl.py thread 1of2tea https://www.reddit.com/r/Costco/comments/1fu0jpy/
    uv run crawl.py thread --file out/reddit-search.jsonl --min-comments 10
"""

from __future__ import annotations

import argparse
import json
import random
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from dataclasses import dataclass, field
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

BASE = "https://arctic-shift.photon-reddit.com"
USER_AGENT = "herfect-consumer-research/2.0 (small-scale market research)"
DELAY_RANGE = (1.5, 3.0)  # base seconds between requests; the service asks for "a couple per second" at most
MAX_SLOWDOWN = 16  # the base delay is multiplied up to this after timeouts / 429s
MAX_ATTEMPTS = 4
SEARCH_ATTEMPTS = 2  # a keyword search that times out twice is retried on a narrower window instead
TIMEOUT_WAIT = 30.0  # first wait after a server timeout; doubles per consecutive timeout
MIN_WINDOW_DAYS = 14  # keyword searches that keep timing out are split down to this window


def log(msg: str) -> None:
    print(f"{datetime.now():%H:%M:%S} {msg}", file=sys.stderr, flush=True)


def now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


class QueryTimeout(Exception):
    """The server gave up on the query; a narrower date window usually works."""


@dataclass
class Client:
    """Paced HTTP client. Every timeout or 429 doubles the pause between all later requests;
    each success halves it again, so a loaded server sees the whole run slow down."""

    last: float = 0.0
    slowdown: float = 1.0

    def _pause(self) -> None:
        wait = random.uniform(*DELAY_RANGE) * self.slowdown - (time.monotonic() - self.last)
        if wait > 0:
            time.sleep(wait)
        self.last = time.monotonic()

    def _back_off(self, seconds: float, why: str, attempt: int, attempts: int) -> None:
        self.slowdown = min(self.slowdown * 2, MAX_SLOWDOWN)
        log(f"{why}; waiting {seconds:.0f}s, request spacing x{self.slowdown:g} (attempt {attempt}/{attempts})")
        time.sleep(seconds + random.uniform(1, 5))

    def get(self, path: str, params: dict, attempts: int = MAX_ATTEMPTS) -> list | dict:
        url = f"{BASE}{path}?{urllib.parse.urlencode({k: v for k, v in params.items() if v is not None})}"
        for attempt in range(1, attempts + 1):
            self._pause()
            req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
            try:
                with urllib.request.urlopen(req, timeout=90) as resp:
                    body = json.loads(resp.read())
            except urllib.error.HTTPError as e:
                if e.code == 429:
                    self._back_off(float(e.headers.get("X-RateLimit-Reset") or 60), "rate limited", attempt, attempts)
                    continue
                try:
                    body = json.loads(e.read())
                except ValueError:
                    raise RuntimeError(f"HTTP {e.code} for {url}") from e
            except (urllib.error.URLError, TimeoutError) as e:
                self._back_off(TIMEOUT_WAIT * 2 ** (attempt - 1), f"network error {e}", attempt, attempts)
                continue
            err = body.get("error") if isinstance(body, dict) else None
            if err and any(m in err.lower() for m in ("timed out", "timeout", "slow down")):
                if attempt == attempts:
                    raise QueryTimeout(err)
                self._back_off(TIMEOUT_WAIT * 2 ** (attempt - 1), f"server timeout ({err})", attempt, attempts)
                continue
            if err:
                raise RuntimeError(f"{err} for {url}")
            self.slowdown = max(1.0, self.slowdown / 2)
            return body["data"]
        raise QueryTimeout(f"gave up after {attempts} attempts: {url}")


@dataclass
class Store:
    """Append-only JSONL with resume: keys saved as complete are skipped on the next run."""

    out: Path
    job: str
    done: set[str] = field(default_factory=set)

    def __post_init__(self) -> None:
        self.out.mkdir(parents=True, exist_ok=True)
        self.path = self.out / f"{self.job}.jsonl"
        self.fail_path = self.out / f"{self.job}.failures.jsonl"
        if self.path.exists():
            recs = [json.loads(l) for l in self.path.read_text(encoding="utf-8").splitlines() if l.strip()]
            # Incomplete search windows are fetched again; the later line supersedes the earlier one.
            self.done = {r["key"] for r in recs if r.get("complete", True)}

    def _append(self, path: Path, rec: dict) -> None:
        with path.open("a", encoding="utf-8") as f:
            f.write(json.dumps(rec, ensure_ascii=False) + "\n")

    def save(self, key: str, rec: dict) -> None:
        self._append(self.path, {"key": key, "fetched_at": now(), **rec})
        self.done.add(key)

    def fail(self, key: str, reason: str) -> None:
        self._append(self.fail_path, {"key": key, "at": now(), "reason": reason})


POST_FIELDS = "id,subreddit,title,selftext,author,created_utc,score,num_comments,link_flair_text"


def post_url(p: dict) -> str:
    return f"https://www.reddit.com/r/{p['subreddit']}/comments/{p['id']}/"


def iso(ts: float) -> str:
    return datetime.fromtimestamp(ts, timezone.utc).isoformat(timespec="seconds")


def windows(start: date, end: date, days: int):
    while start < end:
        stop = min(start + timedelta(days=days), end)
        yield start, stop
        start = stop


def epoch(d: date) -> int:
    return int(datetime(d.year, d.month, d.day, tzinfo=timezone.utc).timestamp())


def search_window(client: Client, sub: str, query: str, field_name: str, start: date, end: date) -> tuple[list[dict], list[str]]:
    """Posts matching one keyword in one subreddit for [start, end) UTC; halves the window on timeouts.

    Returns (posts, missing). `missing` lists the parts that could not be read: sub-windows that
    kept timing out at MIN_WINDOW_DAYS, or a second holding more than one page of posts.
    """
    # INVARIANT: the API's `after` and `before` are both exclusive (checked against live data), so
    # after = start - 1 s and before = end make adjacent windows disjoint and gap-free.
    seen: dict[str, dict] = {}
    cursor, end_ts = epoch(start) - 1, epoch(end)
    while True:
        try:
            batch = client.get(
                "/api/posts/search",
                {"subreddit": sub, field_name: query, "after": cursor, "before": end_ts, "sort": "asc", "limit": 100, "fields": POST_FIELDS},
                attempts=SEARCH_ATTEMPTS,
            )
        except QueryTimeout:
            span = (end - start).days
            if span <= MIN_WINDOW_DAYS:
                log(f"r/{sub} '{query}' {start}..{end} keeps timing out; recorded as missing")
                return list(seen.values()), [f"{start}..{end}"]
            mid = start + timedelta(days=span // 2)
            log(f"r/{sub} '{query}' {start}..{end} timed out; splitting at {mid}")
            # Restart both halves from scratch; posts fetched before the timeout are re-fetched there.
            a, a_miss = search_window(client, sub, query, field_name, start, mid)
            b, b_miss = search_window(client, sub, query, field_name, mid, end)
            return a + b, a_miss + b_miss
        for p in batch:
            seen.setdefault(p["id"], p)
        if len(batch) < 100:
            return list(seen.values()), []
        # Re-read the last second: other posts may share its timestamp beyond this page.
        nxt = int(batch[-1]["created_utc"]) - 1
        if nxt <= cursor:
            log(f"r/{sub} '{query}': over 100 posts in one second at {batch[-1]['created_utc']}; window incomplete")
            return list(seen.values()), [f"second {batch[-1]['created_utc']}"]
        cursor = nxt


def cmd_search(client: Client, store: Store, subs: list[str], queries: list[str], field_name: str, start: date, end: date, window_days: int) -> None:
    for sub in subs:
        for q in queries:
            for ws, we in windows(start, end, window_days):
                key = f"{sub}|{field_name}:{q}|{ws}|{we}"
                if key in store.done:
                    continue
                try:
                    posts, missing = search_window(client, sub, q, field_name, ws, we)
                except RuntimeError as e:
                    store.fail(key, str(e))
                    log(f"r/{sub} '{q}' {ws}..{we}: failed ({e})")
                    continue
                for p in posts:
                    p["created"] = iso(p.pop("created_utc"))
                    p["url"] = post_url(p)
                rec = {"subreddit": sub, "query": q, "field": field_name, "after": str(ws), "before": str(we),
                       "complete": not missing, "missing": missing, "posts": posts}
                store.save(key, rec)
                log(f"r/{sub} '{q}' {ws}..{we}: {len(posts)} posts" + (f" (missing {', '.join(missing)})" if missing else ""))


def flatten(children: list, depth: int, out: list[dict]) -> int:
    """Flatten an Arctic Shift comment tree; returns the number of collapsed ("more") comments."""
    hidden = 0
    for c in children:
        if c.get("kind") == "more":
            hidden += len(c["data"].get("children", []))
            continue
        d = c["data"]
        out.append({"id": d["id"], "parent_id": d.get("parent_id"), "depth": depth, "author": d.get("author"),
                    "score": d.get("score"), "created": iso(d["created_utc"]), "body": d.get("body", "")})
        replies = d.get("replies")
        if isinstance(replies, dict):
            hidden += flatten(replies["data"]["children"], depth + 1, out)
    return hidden


def thread_id(s: str) -> str:
    m = re.search(r"/comments/([a-z0-9]+)", s)
    return m.group(1) if m else s.strip().removeprefix("t3_")


def cmd_thread(client: Client, store: Store, ids: list[str]) -> None:
    for tid in ids:
        if tid in store.done:
            continue
        try:
            post = client.get("/api/posts/ids", {"ids": tid, "fields": POST_FIELDS})
            tree = client.get("/api/comments/tree", {"link_id": f"t3_{tid}", "limit": 9999, "start_breadth": 9999, "start_depth": 9999})
        except (QueryTimeout, RuntimeError) as e:
            store.fail(tid, str(e))
            log(f"{tid}: failed ({e})")
            continue
        if not post:
            store.fail(tid, "post not in archive")
            continue
        p = post[0]
        comments: list[dict] = []
        hidden = flatten(tree, 0, comments)
        p["created"] = iso(p.pop("created_utc"))
        p["url"] = post_url(p)
        store.save(tid, {**p, "comments": comments, "collapsed_comments": hidden})
        log(f"{tid}: r/{p['subreddit']} {len(comments)} comments (post says {p.get('num_comments')})")


def ids_from_file(path: Path, min_comments: int) -> list[str]:
    """Thread ids from a search output file (posts with enough comments) or a plain list of ids/URLs."""
    ids: list[str] = []
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#"):
            continue
        if line.startswith("{"):
            ids += [p["id"] for p in json.loads(line).get("posts", []) if (p.get("num_comments") or 0) >= min_comments]
        else:
            ids.append(thread_id(line))
    return ids


def main() -> None:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    # INVARIANT: the default sits next to this script, where web_crawl/.gitignore excludes it; the repo is public.
    p.add_argument("--out", type=Path, default=Path(__file__).resolve().parent / "out", help="output folder (default: web_crawl/out, git-ignored)")
    sub = p.add_subparsers(dest="cmd", required=True)
    s = sub.add_parser("search", help="posts matching keywords in given subreddits")
    s.add_argument("--subreddit", nargs="+", required=True, help="keyword search needs a subreddit; very large ones need short windows")
    s.add_argument("--query", nargs="+", required=True, help='keywords; "a b" means both words, "a OR b" either')
    s.add_argument("--in", dest="field", default="query", choices=["query", "title", "selftext"], help="query = title or body")
    s.add_argument("--after", type=date.fromisoformat, default=date(2023, 1, 1))
    s.add_argument("--before", type=date.fromisoformat, default=date.today() + timedelta(days=1))
    s.add_argument("--window-days", type=int, default=90, help="date slice per request; slices that time out are halved")
    t = sub.add_parser("thread", help="post plus its full comment tree")
    t.add_argument("threads", nargs="*", help="ids or URLs")
    t.add_argument("--file", type=Path, help="reddit-search.jsonl from `search`, or one id/URL per line")
    t.add_argument("--min-comments", type=int, default=5, help="with --file from search: skip posts with fewer comments")
    args = p.parse_args()

    client = Client()
    if args.cmd == "search":
        cmd_search(client, Store(args.out, "reddit-search"), args.subreddit, args.query, args.field, args.after, args.before, args.window_days)
        store = Store(args.out, "reddit-search")
    else:
        ids = [thread_id(x) for x in args.threads] + (ids_from_file(args.file, args.min_comments) if args.file else [])
        store = Store(args.out, "reddit-thread")
        cmd_thread(client, store, list(dict.fromkeys(ids)))
    failed = sum(1 for _ in store.fail_path.open()) if store.fail_path.exists() else 0
    log(f"done: {len(store.done)} items in {store.path}; failure lines: {failed}")


if __name__ == "__main__":
    main()
