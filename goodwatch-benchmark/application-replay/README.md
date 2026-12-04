# Isolated full application replay

This runs the real Remix build, loaders, SSR, authentication and request gates
behind the checked-in Traefik routing configuration. It creates two application
containers, CrateDB, a standalone snapshot Redis and a Redis Cluster on a new
**internal local Docker network**. It publishes no ports. Database data is disposable.

The build starts with a minimal environment and an empty Vite `envDir`. Runtime
containers mount only the generated build and installed dependencies, never the
application directory or its production `.env`. Seven unrelated scheduled startup
jobs are disabled by a build plugin; route loaders and request gates are retained
and tested. No external database, Cloudflare or Coolify connection is used.

## Inputs and requirements

Install root/webapp dependencies using the repository workflow. Use Python 3.10+
with PyYAML 6.0.4, Node 24 and a local Unix Docker endpoint. The harness pins the
selected local Docker endpoint for its run and rejects a remote engine.
Images: `crate:6.4.6`, `redis:7.2`, `node:24.23.0-bookworm-slim` and
`traefik:v2.10.7`. Allow approximately 12 GiB of available host memory.

Provide two **private** JSON files prepared independently from public catalog
records and schema definitions. The harness does not export production data.
Each file is an object keyed by table name:

```json
{
  "movie": {
    "ddl": "CREATE TABLE IF NOT EXISTS \"doc\".\"movie\" (...) ...",
    "cols": ["tmdb_id", "title"],
    "rows": [[157336, "Interstellar"]]
  }
}
```

Use the application's complete catalog schema, rather than the abbreviated DDL
above. The bounded seed needs movie/show/person records, including Interstellar,
and the catalog metadata/join tables used by their loaders. The measured fixture
used 100 public movies, 100 public shows and bounded public metadata. The second
file contains **empty schema definitions only** for member preference tables.
Nonempty member records, auth-table imports, unrelated tables and more than 1,000
rows per catalog table are rejected. A table allowlist is in `fixture.py`.
Treat even catalog exports as private review inputs; do not commit them.

The harness creates 240,000 additional synthetic catalog cards and encodes a
240,200-row snapshot through the application's real snapshot encoder. It creates
two disposable accounts through the actual auth adapter and sign-in handler,
then writes different scores through the real local application API. These are
fixture users, never copies of production members.

## Run

Set `CATALOG_FIXTURE`, `SCHEMA_FIXTURE` and `REPLAY_OUTPUT` to private absolute
paths. Use a fresh output directory outside the repository. Output includes fake
session cookies and a fixture-only random proxy proof; keep it private.

```sh
uv run --with pyyaml==6.0.4 python goodwatch-benchmark/application-replay/run.py \
  --catalog-fixture "$CATALOG_FIXTURE" \
  --schema-fixture "$SCHEMA_FIXTURE" \
  --output "$REPLAY_OUTPUT" \
  --cache-outage
```

Default phases are 30 seconds of healthy HTTP navigation, 130 seconds of flood
and 840 seconds of recovery. Eight separately paced clients offer 12,000 requests
per minute. Cases include query rotation, hits/misses, genuine copied member
cookies, forged cookies, cookie-free documents, HTML/data requests, malformed
queries, abandoned fetches and attested search-crawler fixtures. A cache outage
pauses only the isolated Redis Cluster for seconds 60–90 of the flood. Use
`--pressure-mode-off --recovery-seconds 0` for a separate kill-switch run; static
work caps still apply.

Contracts run on the fresh fixture before the flood. They check actual HTML,
robots and sitemap reachability, filter noindex, canonical indexability, 308 and
Remix redirect protocols, malformed query errors, different member scores,
16 private result-cache bypasses, and four anonymous country/language identities
with independent cache fills on both application instances. Do not rerun their
exact cold-miss assertion against an already warmed fixture.

The driver requires actual proxy ingress and hostile ingress above 10,000/minute,
all crawler fixtures 200 on the reserved router, healthy baseline navigation,
zero canonical/readiness/privacy failures, available authentication outside the
outage-injection flood phase, sampled cache/concurrency caps, no OOM and RSS below each
container's 2 GiB ceiling. Long normal runs must enter and leave pressure mode on
both instances. Missing required metrics fail the run. DB active jobs and monitor
errors are reported separately: two-second sampling cannot prove SQL cancellation
or a maximum instantaneous query count. Short filter refusals during hostile
pressure are reported rather than classified as canonical outages.

Cleanup attempts every owned container and network, checks ownership labels,
removes associated anonymous volumes and reports incomplete cleanup. On failure,
inspect the private output and the matching `goodwatch.application-replay` labels;
never prune unrelated Docker resources. If the shell is forcibly killed, cleanup
cannot run automatically.

## Browser evidence and limits

`run.py` drives HTTP navigation. `navigation.mjs` is a separate Chromium driver;
it must also run during a flood for browser evidence. Run it in a browser image
on the fixture's internal network, mounting the script/config read-only and a
private screenshot directory at `/screenshots`. Its JSON configuration contains
`origin` (the fixture HTTPS endpoint), `resolveAddress` (owned proxy address),
`phase` (a unique screenshot prefix) and `paths` (navigation sequence). Chromium
uses 1650×962 viewports, blocks external origins and non-GET/HEAD requests,
saves every navigation state and accepts the fixture's local certificate only.
The measured run navigated home, browse, Top, a genre filter, a title and a person
both before and during the flood. The browser image was
`gw-bench-lighthouse:13.5.0-6dd25f05` from the existing benchmark tooling.

See the [measured report](../../docs/research/discovery-search/scraper-protection-application-replay.md).
This fixture measures actual application behavior with synthetic scale, not
production storage latency, real availability distributions, every language or
external services. Sampling can miss brief computations. Fixture crawler proof
is generated locally: real Google/Bing access requires separate live evidence.
The live challenge remains enabled, and the performance budget is unchanged.

Offline harness checks:

```sh
node --test goodwatch-benchmark/application-replay/startup-plugin.test.mjs
python3 -m unittest discover -s goodwatch-benchmark/application-replay -p 'test_*.py'
```
