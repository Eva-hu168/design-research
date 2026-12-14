# Web crawl

Consumer research from public discussions and reviews: Reddit posts and comments, and Amazon product ratings and reviews. This folder holds the collection script and the rules each run follows. The collected data is not in this repository (it contains usernames and review text); it lives on the team's shared drive, see [Where the data goes](#where-the-data-goes).

## Rules

These come from what went wrong on 2026-12-14; follow them on every run.

- **No automated traffic from a personal account.** A signed-in Amazon session that opened about 170 product and review pages in 45 minutes had its review access restricted for "unusual activity". A later signed-in pass, one page every 30–60 s, hit an "I am human" check after four products.
- **No direct Reddit requests from this machine.** A fresh, signed-out browser was blocked by Reddit's network security on its second search page. Reddit data comes from the Arctic Shift archive instead (below), which involves no Reddit account and no Reddit request.
- **Stop at the first challenge.** A captcha, a "verify you are human" page, a sign-in redirect, an "unusual activity" notice, or a product page without a title ends the run for that site. Do not retry, solve or work around it.
- **No evasion.** No fingerprint spoofing, proxy rotation, CAPTCHA solving or forged locations. A tool that needs those is not used (this ruled out several open-source Amazon scrapers).
- **Amazon is read by hand.** At normal browsing speed, signed out where possible: the product page shows the star distribution and the "Customers say" themes; review text needs a signed-in account and shows only about eight top reviews per product.

## Reddit via Arctic Shift

`crawl.py` reads [Arctic Shift](https://arctic-shift.photon-reddit.com), a public archive of Reddit posts and comments with a free API. It uses only the Python standard library.

```bash
cd web_crawl
# posts that mention the keywords in the given subreddits
uv run crawl.py search --subreddit Costco Zepbound ibs --query "fiber gummies" "sour gummies" --after 2024-01-01
# the full comment tree of each post with at least 10 comments
uv run crawl.py thread --file out/reddit-search.jsonl --min-comments 10
# or specific posts
uv run crawl.py thread 1of2tea https://www.reddit.com/r/Costco/comments/1fu0jpy/
```

Output goes to `web_crawl/out/` wherever the command is run from; that folder is git-ignored. Pass `--out` only with a folder outside this repository (the repository is public). After a run, copy the files to the shared drive (see below). Re-running a command skips what is already saved and fetches only what is missing or incomplete.

| File | One line per |
|---|---|
| `reddit-search.jsonl` | subreddit × keyword × date window [after, before) in UTC: the matching posts. `complete: false` with `missing` lists sub-windows that kept timing out, or a single second holding more than 100 posts |
| `reddit-thread.jsonl` | post with its full comment tree (id, parent, depth, author, score, time, body); `collapsed_comments` counts comments the archive left collapsed |
| `*.failures.jsonl` | item that could not be fetched, with the reason |

How it treats the service:

- 1.5–3 s between requests. Every timeout or 429 doubles the spacing for all later requests (up to 16×); every success halves it.
- On 429 it waits for `X-RateLimit-Reset`. On "Timeout. Maybe slow down a bit" it waits 30 s, doubling per retry. A keyword search that times out twice is split into two date windows, down to 14 days; a window that still fails is recorded as missing.
- Both `after` and `before` are exclusive in the API. The script asks for `after = start − 1 s`, so adjacent windows neither overlap nor leave a gap, and re-reads the last second of each page, de-duplicating by id.

Limits of the archive:

- Keyword search needs a subreddit, and busy subreddits often time out. On 2026-12-14 only r/Zepbound answered; the archive's monthly dumps are the alternative for whole subreddits.
- Scores and comment counts are filled in about 36 hours after posting.
- Deleted comments can remain, so a thread may have more comments than Reddit shows.

Reddit's own Data API stopped accepting new applications on 2026-10-31 and closes in March 2027 ([announcement](https://www.reddit.com/r/redditdev/comments/1wubcvf/moving_data_api_apps_to_the_developer_platform/)), so it is not an option for new collection.

## Where the data goes

Each crawl day gets a folder `consumer-interview/<YYYYMMDD>_web_crawl/` on the team's shared drive, with one numbered subfolder per run named `<NN>_<source>_<scope>`. Every folder has a README with the method, time, scope, counts and why the run stopped.

| Date | Run | Scope | Result |
|---|---|---|---|
| 2026-12-14 | `01_amazon_top-reviews_35-products` | 35 fiber gummies and sour high-fiber candies, signed-in browser | about 8 top reviews each (260 unique) and star distributions; afterwards the account's review access was restricted |
| 2026-12-14 | `02_reddit_48-threads_signed-in-browser` | 51 thread ids from 21 subreddits | top 60 comments per thread, 1,419 comments |
| 2026-12-14 | `03_amazon_customers-say_9-products` | "Customers say" themes, positive/negative counts and excerpts | 9 of 34 planned products; stopped at an "I am human" check |
| 2026-12-14 | `04_reddit_arctic-shift_r-zepbound` | 20 subreddits × "fiber gummies", "fiber gummy", "sour gummies", "sour gummy" planned | only r/Zepbound: 61 posts, 27 full comment trees (1,671 comments) |
