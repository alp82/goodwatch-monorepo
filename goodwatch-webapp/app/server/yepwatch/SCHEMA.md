# YepWatch first-release database schema

The release stores interactions in **19 explicit typed tables**, not three opaque containers. There are no `payload`, dynamic-object or arbitrary JSON columns. [schema.sql](schema.sql) contains the complete generated DDL. [proposal-storage-schema.ts](proposal-storage-schema.ts) is the shared SQL/runtime-validation definition; regenerate with `node app/server/yepwatch/write-storage-schema.mjs` from `goodwatch-webapp`.

## Tables

All names below are in the `doc` schema. Every immutable domain record has `record_id TEXT PRIMARY KEY`, `room_id TEXT`, `generation BIGINT` and `expires_at BIGINT`. The remaining columns describe that entity explicitly.

| Table                      | Main fields / purpose                                                                                                                                                                                                                                                                   |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `yepwatch_invitation`      | `code_hash` primary key, `room_id`, `expires_at`; short invitation lookup with no plaintext key                                                                                                                                                                                         |
| `yepwatch_room`            | `id`, `revision`, `phase`, `expires_at`, `host_id`, roster/context/generation counters; shared country/service IDs/confirmation, typed prompt interpretation, constraints, stream and final-check state; exact references to current domain records; pending notification/check markers |
| `yepwatch_participant`     | Participant ID, optional GoodWatch account ID, nickname, joined/archive/leave metadata, independent device sessions with credential hashes and command sequences/receipts; references to shared private votes, agreement and grant                                                      |
| `yepwatch_vote`            | Participant ID, candidate ID, `choice` (`watch`, `pass`, NULL), vote revision, active exposure milliseconds and timing source                                                                                                                                                           |
| `yepwatch_proposal`        | Candidate ID, proposal version, proposer ID, previous candidate ID, participant IDs present when proposed                                                                                                                                                                               |
| `yepwatch_agreement`       | Participant ID, approved proposal version (nullable), agreement revision                                                                                                                                                                                                                |
| `yepwatch_decision`        | Candidate ID, agreement-check version, decision time, strictly typed availability evidence                                                                                                                                                                                              |
| `yepwatch_candidate`       | Candidate ID, typed movie/show/episode identity, title/year, summary, poster/backdrop/trailer URLs, score/genres/runtime, typed availability and viewing duration                                                                                                                       |
| `yepwatch_command_receipt` | Participant ID, command ID, sequence, request digest and accepted room revision                                                                                                                                                                                                         |
| `yepwatch_ticket`          | Ticket hash, participant ID, optional login session ID, participant epoch and ticket expiry. Only rooms written before 2026-11-13 reference any: realtime tickets now live in Valkey (`proposal-tickets.ts`), outside the room                                                          |
| `yepwatch_member_grant`    | Participant ID, encrypted access token and grant expiry                                                                                                                                                                                                                                 |
| `yepwatch_member_intent`   | State hash, participant ID, epoch, client/return URI, PKCE challenge and encrypted verifier, connection status, code hash and intent expiry                                                                                                                                             |
| `yepwatch_idea`            | Authored room idea, enabled state and immutable interpretation                                                                                                                                                                                                                          |
| `yepwatch_history`         | Immutable decision snapshot, account and participant entitlements; referenced by the committed room head before projection                                                                                                                                                              |
| `yepwatch_account_rooms`   | Hashed account locator with live room IDs and expiries; membership always checked against the room head                                                                                                                                                                                 |
| `yepwatch_account_history` | Durable confirmed decision snapshots and account entitlements, independent of room expiry                                                                                                                                                                                               |
| `yepwatch_revoked_session` | Hashed login session ID and revocation time horizon; prevents signed-out credentials from minting new access                                                                                                                                                                            |
| `yepwatch_runtime`         | Compatibility marker, key ID/check (not the key), fixed room TTL                                                                                                                                                                                                                        |
| `yepwatch_control`         | Explicit configuration fingerprint/window, typed room reservations, admission digests and typed command grants; bounded capacity/rate bookkeeping                                                                                                                                       |

**Time-column detail:** common record `expires_at` is the room lifetime. Ticket/grant/intent deadlines use their own `ticket_expires_at`, `grant_expires_at`, `intent_expires_at` columns. These are separate so cleanup cannot delete a currently referenced record merely because a credential expires.

Typed objects such as episode identity, constraints, provider offers and control reservations use `OBJECT(STRICT)` with declared fields. They remain SQL-queryable, not JSON strings. SQL rejects undeclared fields; runtime validation also rejects malformed stored records and inconsistent relationships. Votes/agreements/decisions do not contain encrypted JSON documents.

## Concurrency and current state

A row's `record_id` identifies an immutable version, distinct from a domain `participant_id` or `candidate_id`. Only changed records are inserted. One small room-head compare-and-swap publishes their references together. Readers follow full primary keys and never infer committed state from the newest timestamp or search refresh. A failed publication leaves unpublished records that are not current votes or agreements.

**Commands still contend on publication within one room**, with bounded retries and exact-command recovery. They no longer rewrite everybody's votes or the deck. See [the storage ADR](../../../../docs/adr/yepwatch-typed-room-storage.md) for the crash/consistency protocol and CrateDB constraints.

This reporting query follows the current published vote references (verified against disposable Crate). SQL search/join results can lag index refresh; they are not the authoritative realtime read path. For a complete operator snapshot, stop writers and refresh the referenced tables first. The API uses full-primary-key reads instead:

```sql
SELECT p.participant_id, v.candidate_id, v.choice,
       v.active_exposure_ms, v.revision
FROM doc.yepwatch_room r
JOIN doc.yepwatch_participant p ON p.record_id = ANY(r.participant_records)
JOIN doc.yepwatch_vote v ON v.record_id = ANY(p.vote_records)
WHERE r.id = ?;
```

Likewise, join `r.proposal_record` to `yepwatch_proposal.record_id`, `r.decision_record` to `yepwatch_decision.record_id`, or `p.agreement_record` to `yepwatch_agreement.record_id`. A raw scan includes superseded and unpublished records; it is **not an action history**. Do not use these private SQL queries as public room projections.

## Installation, privacy and lifecycle

New installations use the generated DDL. This account-identity release requires runtime marker 3 and a fresh store; the existing room envelope format remains 2 and the wire contract remains 3. Existing test data may be removed with the explicit [account-identity reset procedure](../../../../yepwatch-app/docs/account-identity-deployment.md). Startup checks every table and refuses incompatible schemas; it performs no reset or migration. Table names have no version suffix. Production uses two replicas; tests use zero only on disposable loopback Crate. Soft reset of a room starts a new round without deleting account history.

Only access tokens and pending PKCE verifiers are encrypted fields. Guest credentials remain hashed. No passwords or duplicated GoodWatch accounts are stored. Votes and private relationships are now queryable application data: restrict database roles, SQL logs and backups accordingly. Never expose catalog readers to room tables.

The API role needs DQL/DML on room/domain/control tables and DQL on runtime metadata. The gateway still receives no database credentials. Provisioning and cleanup use separate operator credentials.

Room access expires after six hours. Before deleting any expired room records, cleanup projects every history snapshot reachable from the committed room head. Account history and session revocations are retained independently and are excluded from expired-room deletion. Each domain record carries the same room lifetime, including unreferenced preparations. `purge-expired --apply --writers-stopped` deletes expired records and heads using the database clock; it does not reset capacity or change active rooms. Stop writers and back up first. This operator command is implemented and tested locally; it is the only cleanup that needs stopped writers. Separately, live retention runs inside every API instance once a minute without stopping writers (`proposal-room-retention.ts`). It deletes rooms that expired at least `YEPWATCH_PROPOSAL_ROOM_RETENTION_DAYS` ago (default 30, minimum 1): the room's decisions are published to account history, then its invitation goes by primary key and its head by primary-key CAS, then its records by primary key. A room where anyone has an open account or guest deletion request is left for that request's purge; its participant records are checked 64 per run across as many runs as a room needs (the head's people again in the run that removes it, and a check older than a day starts over). Heads and each record table are walked with a rotating primary-key cursor, so rooms that must stay never block the rest; the first record table scanned rotates every run, so every table gets a share of the row budget; a failing room is retried after a backoff of up to 60 runs. Records of a head that is already gone are found by their own expiry and checked against the head by primary key, so an interrupted run leaves nothing a reader can reach and nothing behind. Per run and instance (defaults): at most 24 bounded scans (heads, one per record table, one 64-record participant page per examined head), 10 heads, 100 rows per scan and per DELETE, 1320 primary-key head reads, 152 primary-key deletion-request reads per head (1520 per run), 1000 deleted rows. Never reclaim unreferenced versions of a live room without a separate safe reclamation protocol.

`backup FILE --writers-stopped` exports all typed records, runtime metadata and controls into a new mode-0600 file. It contains private interaction data; credential fields remain encrypted. Keep the file and matching secret private. Restore only to an empty compatible store with writers stopped, inserting domain rows before room heads.

## Short invitation upgrade

New rooms use six-character opaque room keys derived from the room secret and an attempt counter. Keys omit ambiguous 0/O/1/I/L characters; lookup accepts lowercase, spaces and dashes. Existing 16-character and signed invitations remain valid and retain their format. New keys are atomically reserved by hash before room creation; collisions try another candidate without overwriting the prior mapping. Reservation expiry is preserved through retries. Room IDs and participant credentials are unchanged.

The invitation table stores only the key hash and a room reference with the same six-hour expiry. Full-primary-key reads avoid search-refresh delays. The mapping is published/proven before returning an admission; exact retries repair a missing mapping after an interrupted response. Resolution still checks the live room and its stored invitation hash. A mapping collision fails closed. Backup and expired-record cleanup include the table.

For an already provisioned typed store, apply only [migrations/20261023-short-invitations.sql](migrations/20261023-short-invitations.sql) using the established trusted operator connection before deploying this source. It adds the table and its runtime grant without modifying existing room rows, keys, quotas or metadata. New empty-store provisioning includes it automatically.

## Room descriptions and departures

`yepwatch_room.intent` declares prompt text, interpretation chips (text/kind/key), ranked numeric catalog keys and interpretation time as a strict typed object. Country and providers are direct room columns. The old screen table and selection/evidence screen-ID columns are removed by the explicit migration. A singleton context is derived for old wire/catalog adapters only. `yepwatch_participant.left_at` records departure; departed people are excluded from the active group but their credentials/receipts remain bounded records for retry recovery.

## Account identity and history

One room-head CAS publishes account membership uniqueness. Account indexes are registered first and may contain harmless references to failed admissions; a primary-key room read must confirm the account participant before exposing any state. Device sessions share the participant's votes/approval but have separate credentials and ordered command receipts. Every account HTTP operation also requires a current sealed GoodWatch login; a room credential alone cannot recover account access after logout. Logout on the account's last device in a room turns that participant into a guest (link, grant and sessions removed; the session's token hash, sequence and receipts become the guest's), so the device keeps its seat without account access. Session expiry follows the room lifetime, while the GoodWatch login is renewed independently, so access-token rotation does not lose pending-command receipts.

A final decision adds a typed snapshot and its participant/account entitlements to the same room publication. The existing pending marker remains set until these committed snapshots have been copied idempotently to account history. Repair also projects expired rooms. Restart projects retained history before clearing the round; expired-room cleanup does likewise before removing the head. Unpublished history preparations are never copied. Guest upgrades may add account entitlement to a retained decision without changing its title or participants. Decision history never records GoodWatch watches, Seen or taste.

Account history listing explicitly refreshes the archive index before the account-filtered query, making a just-confirmed choice visible to another device. Existing DQL privileges cover REFRESH ([CrateDB privileges](https://docs.cratedb.com/projects/crate-reference/en/latest/admin/privileges.html)); no runtime DDL privilege is needed.

## Picks quality additions (2026-11-15)

`migrations/20261115-picks-quality.sql` adds `yepwatch_candidate.reason` (strict code/text object), plus room
`started_at`, `first_match_at`, `outcome_emitted_at`, `dealt_keys`, `ranker_version`, `taste_sources` and `outcome`.
The dealt title-key ledger is private and preserves stable count positions across removal of untouched cards;
counts in `outcome` contain no person or title identifiers. Its raw base score supports tail reordering and is
excluded from analytics; logged components are bucketed to tenths. Neither the ledger nor outcomes/timing/source
counts are projected. The existing room roles own these columns. The profile table is in
`migrations/20261115-taste-profiles.sql` (below). Apply both before deploying the API: its startup check
(`checkRelationalRooms`) selects every column of both and refuses to start without them. The API deployed before
ignores them. CrateDB's `ADD COLUMN` has no `IF NOT EXISTS`; on a replay skip the statements that report an existing
column.

Deploy the strict realtime projection and capability gate before/with reasons. Legacy clients receive no reason;
HTTP opts in with `candidateReasons=1`, realtime authentication with `candidateReasons: true`. The immutable candidate
reader accepts record hashes predating the nullable column. Run the additive migration explicitly after a snapshot;
`schema.sql` remains an empty-store installer, never an upgrade script.

## Private device taste profiles

`doc.yepwatch_taste_profile` is a separate mutable CAS table, never part of a room projection or GoodWatch library.
`id` is HMAC-SHA256 of a canonical 32-byte base64url device secret, domain-separated with `yepwatch-profile` and the
room signing key. Requests use `x-yepwatch-profile`; the raw secret is never stored. The table has no names, avatars,
account ids or room ids. The participant record adds nullable `profile_id` and `taste_revision`, both server-only.

The additive nullable `nopes` array holds at most 300 `{key, at}` explicit Nopes, newest first, retained for 30 days. NULL reads as empty. Apply `migrations/20261115-profile-nopes.sql` before deploying; `dealt` is unchanged. Nope writes use CAS without consuming the answer budget or changing taste revision; unchanged Nope lists skip the save and refresh the held cache. Answer writes retry once after a Nope-only CAS conflict, preserving the fresh Nopes.

Repeat avoidance adds `-0.1 * nopers / peopleCount` to the score after the taste/least-misery combination. `peopleCount` counts all active participants with a linked profile, regardless of taste confidence; `nopers` counts their recent Nopes for that title. Everyone Noping subtracts exactly 0.1. `parts.repeat` reports this separate score term. Taste percentiles and vetoes are unchanged; zero-confidence participants do not enter group taste.

Each row has at most 500 latest answer events (including null undo tombstones), 20 follow-ups and 300 dealt keys.
Answer values are `loved`, `not_for_me`, `unseen` or null. Sources are `taste` or `followup`. A null event fences
older retries; the 500-event cap also bounds these tombstones. `created_at` prevents a replayed old decision from
repopulating a reset profile. `write_window` and `write_count` enforce 120 changed answer batches per UTC hour,
including across API processes. Every mutation uses primary-key `_seq_no` / `_primary_term` CAS. Deletes remove the
row immediately. Room joins touch expiry at most daily; answer/follow-up writes retain it for 180 days. The minute
cleanup removes expired rows (500 per run) and prunes follow-ups aged seven days (500 profiles per run).

Apply `migrations/20261115-taste-profiles.sql` explicitly after a snapshot; the API does not run DDL. The profile
table uses four shards and one replica in that migration. Existing profile role access is restricted to the YepWatch
API/operator; grant no table access to the realtime gateway or GoodWatch rating readers/writers. Backups contain
private answers and must remain under the same access restrictions as room interaction records.

### Matches I'm in (2026-11-15)

`yepwatch_room.in_version BIGINT` defaults to zero when absent/null. `tiebreak_record TEXT` stores a validated
JSON extension: `{ confirmed?: string[] | null, tiebreak, participants: [{ id, ins, stepOuts?, inRevision, insAgreementRevision, inOrder, favorite }] }`.
`stepOuts` (2026-11-28) lists the matches a seat stepped out of, so a match putting everyone in skips them; it is
written only when non-empty, so records without it stay readable by the release before it. No DDL. `tiebreak` holds version,
candidateIds, seed and outcome; favorite counts derive from active participants on projection. Missing/null
records upgrade existing proposal approvals to ins lazily, preserving installed clients' selections.

This checkout's `participant_records` references immutable typed participant rows; it does **not** contain
serialized participant objects as the handoff assumes. To preserve the requested two-column migration and
avoid participant DDL, the private per-person extension is serialized in the new room TEXT record alongside
the tiebreak. It is committed atomically with the room head and is never projected as shared data. The live
Valkey repository already seals/serializes the entire room, including the new participant and room properties;
no explicit field list needs changing there. This is the storage-location deviation from the handoff.

Apply `migrations/20261115-matches-in.sql` explicitly after a snapshot, before deploying:

```sql
ALTER TABLE doc.yepwatch_room ADD COLUMN in_version BIGINT;
ALTER TABLE doc.yepwatch_room ADD COLUMN tiebreak_record TEXT INDEX OFF STORAGE WITH (columnstore = false);
```

CrateDB 6.4.6 rejects `ADD COLUMN IF NOT EXISTS`. Replaying an already applied statement reports
"column already exists" and can be skipped. No startup DDL is added. Key read-after-write paths retain their
OR-of-key-equalities reads (never `id = ANY(?)`).

Ins carry the participant's agreement revision in `insAgreementRevision`; a mismatch on load discards the
extension's ins/favorite and upgrades the current legacy approval instead. Account merge updates the stamp
when it advances agreementRevision. `inOrder` persists the inVersion at each addition for legacy projection
ties (most ins, then most recent in); a settled tiebreak winner takes precedence. Restart advances an absent
inRevision from agreementRevision. Unavailable checks remove all ins on the checked title. Unrelated ins
do not restart the offer check.

`confirmed` stores the explicitly confirmed everyone-in set in match order; absent/null means unconfirmed.
`set_in` only changes selections. `confirm_in { generation, inVersion }` starts the single-title check or opens
a multi-title tiebreak. A changed everyone-in set clears confirmation. No additional SQL column is needed.
Every new tiebreak advances persisted inVersion, which never resets when it closes. Since 2026-11-28 the tiebreak
settles by the dice as it opens, so its seed is public from the start. Internal realtime responses omit ins/inVersion/tiebreak/favorite unless the gateway
sends `?matchesIn=1` on attach/view/views; the new gateway always sends it. Either API/gateway deployment
order works after the migration; **gateway first is preferred**. Installed gateways continue receiving their
strict legacy response shape when the API deploys first.

### Participant answered counts

Proposal HTTP responses include `shared.participants[].answered` only with
`?answeredCounts=1`. It counts non-null votes (Yep or Nope) on the current
`shared.candidates`, so Undo reduces it and retirement removes those cards from
both the count and the deck. Dropped places retain their own count. This is
count-only: no answered title IDs or answer values are shared.

The gateway requests `answeredCounts=1` on internal attach/view/views and forwards
`answered` only to clients declaring `answeredCounts: true` on authentication,
independently of `matchesIn` and `candidateReasons`. Either deploy order works:
old gateways receive legacy HTTP shapes and can fall back from an unrecognized
committed snapshot to the following revision hint; new gateways accept an absent
count from old APIs. Vote and Undo commits already publish room revisions, which
reach other attached clients as `room.updated`; no new polling is required.
