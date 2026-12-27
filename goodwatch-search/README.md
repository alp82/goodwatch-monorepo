# GoodWatch search roles

The compose file and the deploy scripts for the two search roles: search-a on gw-vector1 and search-b on gw-worker5. A search role is the webapp image
started with `WEBAPP_ROLE=search`: it holds the query models and the indexes, and the proxy sends it
`POST /api/combined-search`, `GET /api/command-palette`, and `/mcp`.

- What a role is and loads: [docs/search-role.md](../docs/search-role.md).
- Which role runs where, the failover test, and the way back:
  [Two hosts](../docs/search-role-deploy.md#two-hosts).
- The first setup, step by step, with a check and an undo each:
  [docs/search-role-deploy.md](../docs/search-role-deploy.md).
- The decision: [ADR 0011](../docs/adr/0011-search-runs-as-a-role-of-the-webapp-image.md).

## Files

| File | What it is |
| --- | --- |
| `docker-compose.yml` | The services `search-a` and `search-b`: the containers `goodwatch-search-a` and `goodwatch-search-b` 4 CPUs each, 6 GB and 5 GB, a port on the host's private address. `COMPOSE_PROFILES` in `.env` picks the host's role. |
| `.env.example` | The names of the settings. Copy it to `.env` on the host, or let `./deploy.sh copy-env` write `.env`. `.env` is never committed. |
| `deploy.sh` | Deploy, status, stop, and start. Run it as root on the role's host, in this directory. It refuses a role that `COMPOSE_PROFILES` doesn't name. |
| `follow-page.sh`, `goodwatch-follow-page.*` | Deploys the host's role after a release of the webapp. |
| `test-deploy.sh` | Tests `deploy.sh` against a stand-in for the `docker` command. It starts and contacts nothing. |

## The database user

The roles connect to Crate as `goodwatch_search` (`CRATE_USER` in `.env`). The user was created by hand, so these
are its grants, as `sys.privileges` lists them on 2026-10-16:

| Grant | On | Why |
| --- | --- | --- |
| DQL | schema `doc` | The roles read titles, indexes, and settings. |
| DML | `doc.search_control` | Search control state. |
| DML | `doc.search_history` | One row per search. Added on 2026-10-16: without it every history insert failed with `MissingPrivilegeException` (4011), and searches still answered. |
| DML | `doc.search_interpretations` | Cached query interpretations. |
| DML | `doc.search_spending` | Model spending per day. |
| DML | `doc.user_badge_activity` | The badge journal of MCP writes. Added on 2026-12-13 (`docs/implementation/community-badges-grants.sql`): without it every journal insert failed with `MissingPrivilegeException` (4011), and the writes still answered. |
| DML | `doc.user_episode_score` | Episode and season scores from MCP. Added on 2026-12-13 (`docs/implementation/mcp-episode-taste-grants.sql`): refused with 4011 before. |
| DML | `doc.profile_tropes_snapshot` | The profile tropes snapshot the taste rebuild writes after an MCP score. Added on 2026-12-13, same file. |
| DML | `doc.member_event` | Community activity: a share card made public through MCP records a List event. Added on 2026-12-13 (`docs/implementation/community-activity-grants.sql`). |

When the roles write to a new table, grant it before the deploy, as `admin`. `app/server/mcp/search-grants.test.ts`
fails when MCP code writes a table that isn't granted or explained there.

```sql
GRANT DML ON TABLE doc.<table> TO goodwatch_search;
```

Check with `SELECT class, ident, type FROM sys.privileges WHERE grantee = 'goodwatch_search';`.

## The image

Nothing is built here. Coolify builds the webapp image on abio for every deploy of the webapp and pushes it to the
registry with the commit as its tag. `SEARCH_IMAGE` in `.env` is that image's name, and `SEARCH_COMMIT` is the tag
that the roles run.

- Only a commit that Coolify deployed has an image.
- The host must be logged in to the registry.
- `follow-page.sh` deploys the commit of each webapp release. `touch .pause-rollout` on gw-vector1 holds both roles.

### The allocator settings

`.env` also sets `MALLOC_ARENA_MAX=2` and `MALLOC_MMAP_THRESHOLD_=131072` for glibc's allocator, so that freed
memory goes back to the system and a role's RSS stays lower. The page instances don't have them, so `copy-env`
doesn't write them: add the two lines from `.env.example` by hand. `docker exec goodwatch-search-a env | grep MALLOC`
shows them.

## Commands

```sh
./deploy.sh <commit>          # Deploy the image of that commit to this host's role.
./deploy.sh status            # Commit, health, uptime, and memory per role.
./deploy.sh stop a            # Stop this host's role: a or b.
./deploy.sh start a           # Start one role with the commit in .env, and wait until it's ready.
./deploy.sh copy-env          # Write .env from the page instance's container on this host.
```

### Deploy a commit

```sh
./deploy.sh 0123456789abcdef0123456789abcdef01234567
```

The commit is the full 40 characters. The script does the following, in this order:

1. Pulls the image of the commit. When that fails, it stops and nothing has changed.
2. Writes the commit to `SEARCH_COMMIT` in `.env`.
3. Restarts the host's role and waits until it's ready: its health check passes (`GET /health/ready`), and its log says
   `Search ranking: query models ready`. Until the models have loaded, a search would end as basic results.

While the role restarts, the one on the other host answers every search. When it doesn't become ready within 300 seconds
(`SEARCH_READY_TIMEOUT`), or its container exits or restarts, the script stops with exit code 1 and prints the command
that goes back to the commit before.

A deploy of the commit that already runs restarts nothing, unless `.env` changed.

### Don't run `docker compose up -d` after a change

It doesn't wait for the other host's role, so search can lose both at once. `docker compose ps`, `docker compose logs`,
and `docker compose config` are fine.

### Write `.env` from the page instance

```sh
./deploy.sh copy-env
```

It reads the page instance's container on this host (`gk4owk8-*`, or the container that you name) and writes `.env`
with mode 600: the image name, the commit that the page instance runs, and each variable that `.env.example` names.
It prints the names and never a value, and it doesn't overwrite an existing `.env`. A value that contains `$`, `#`,
or a space is written in single quotes, so that Compose takes it as it is.

## After a change to search

Deploy the roles when a change touches code that they run. `./bench.sh smoke` in `goodwatch-benchmark/` says so: it
compares each role's commit with the page instances' commit and prints `WARN  deploy:search-code` with the files and
the command when a role is behind in one of the paths in
[`smoke/search-role-paths.json`](../goodwatch-benchmark/smoke/search-role-paths.json).

1. Wait until the page instances run the commit (`./bench.sh smoke --commit <sha>` passes).
2. On gw-vector1, then on gw-worker5: `./deploy.sh <commit>`, if the timers haven't done it.
3. `./bench.sh smoke` again: both `search-role:` lines pass without a warning.

A change to this directory needs the new files on both hosts before the deploy. Check this directory out by itself:

```sh
git fetch origin main
git checkout FETCH_HEAD -- goodwatch-search
```

## Remove the roles

Take the routes out of the proxies first (see the checklist), and set the page instances back to `WEBAPP_ROLE=both`
if they run as `page`. Then:

```sh
docker compose down
```

It stops and removes the host's container. The network is external and stays.

## Test

```sh
./test-deploy.sh
```

It covers one role per host, two roles on one host, a role that never turns healthy, a role whose query models never load, a role
that crashes, a pull that fails, `status`, `stop`, `start`, and `copy-env`.

To validate the compose file, run `docker compose config -q` in a directory that has the file and a `.env` with
`SEARCH_IMAGE`, `SEARCH_COMMIT`, and `SEARCH_BIND` set. It needs no Docker daemon. Without `.env`, or with one empty,
Compose refuses the file, so a role can't start without its settings:

```sh
dir=$(mktemp -d) && cp docker-compose.yml "$dir/" &&
  printf 'SEARCH_IMAGE=registry.example/webapp\nSEARCH_COMMIT=0123456789abcdef0123456789abcdef01234567\nSEARCH_BIND=127.0.0.1\n' > "$dir/.env" &&
  docker compose --project-directory "$dir" -f "$dir/docker-compose.yml" config -q && echo valid; rm -rf "$dir"
```
