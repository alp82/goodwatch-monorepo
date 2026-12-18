# Changing Windmill

The `goodwatch` Windmill workspace (http://10.0.0.10:9000) runs what is on `main` under
`goodwatch-flows/windmill/f/`. Git is the source of truth for scripts, flows, their locks and their schedules: a push
to `main` that touches `goodwatch-flows/**` runs `.github/workflows/push-windmill-workspace.yml`, which syncs them all
(`wmill sync push --include-schedules`). A change made only in the Windmill UI or API is overwritten by the next
such push, and an item under `f/` that has no file in git is deleted, so every change goes through a commit.

## A script or flow

1. Write `<path>.py` (or the flow folder) under `goodwatch-flows/windmill/f/`, with its `<path>.script.yaml` and
   `<path>.script.lock`. A Python script names its packages in an `# extra_requirements:` comment at the top; a
   script that imports `f.db.cratedb` needs `crate`, `pydantic` and `wmill`. Start the lock from a script with the
   same packages and keep it in line with that comment.
2. Test it offline in `goodwatch-flows/tests/` (from `goodwatch-flows/`: `.venv/bin/python -m unittest tests.<name>`).
3. Try it on the real workspace before shipping, when it reads or writes production data: a preview job
   (`POST /api/w/goodwatch/jobs/run/preview` with the file as `content`, `language: python3` and a `path` under
   `f/`) runs the code with the workspace's secrets. Its database writes are real.
4. Push to `main`, then confirm the sync run (`gh run list --workflow=push-windmill-workspace.yml`) and run the
   deployed script once (`POST /api/w/goodwatch/jobs/run/p/<path>`) to check its lock resolves.

Variables and secrets are not synced: set them in Windmill, and read them with `wmill.get_variable`.

## A schedule

A schedule is `<script or flow path>.schedule.yaml` next to its script (keys: `schedule`, a six-field cron with
seconds; `timezone`; `script_path`; `is_flow`; `args`; `enabled`; `no_flow_overlap`; `summary`). Add, change, pause
(`enabled: false`) or re-time it in the file and push. To delete one, remove its file and push.

## Deleting a script, flow or folder

Remove its files and push; the sync deletes it from Windmill. Check first that nothing else calls it
(`git grep` its path, and the flows and schedules that name it).

To check that the live schedules match git, read each with `GET /api/w/goodwatch/schedules/get/<path>`; the list
endpoint leaves out `args`.

## A Crate column

Columns are declared in `goodwatch-flows/windmill/f/sync/models/crate_schemas.py`, and the sync does not apply
them. After the push, run `f/sync/init/cratedb` with `dry_run: true`, check that it adds only your columns, then run
it without. Do this before a webapp deploy that reads the column. A script that upserts through a model in
`crate_models.py` writes only that model's fields, so a column written by another script survives its copies.

## Reaching the API

The `goodwatch` remote of the Windmill CLI (`make configure` in `goodwatch-flows/`) holds the token. Send it as
`Authorization: Bearer <token>` and keep it out of output, commits and logs. Leave `wmill sync push` to CI: run
locally, it deploys your checkout over the workspace.
