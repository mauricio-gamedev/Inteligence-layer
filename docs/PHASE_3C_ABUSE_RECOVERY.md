# Phase 3C — Abuse Controls, Backup, Recovery, and Rollback

Status: free-first controls and recovery runbook documented; isolated local D1 export/import drill is part of CI. No rate-limit binding, WAF rule, Durable Object, paid service, remote backup, or production restore is enabled by this document.

## 1. Rate-limiting options and decision

The service is currently a private, single-owner MCP Worker on the default `workers.dev` hostname. Bearer-token authentication remains mandatory. Do not add counters to Worker module memory: isolates are ephemeral and their counters are neither global nor durable.

| Option | Free-plan evidence | Fit for this deployment | Decision |
|---|---|---|---|
| Workers Rate Limiting API binding | Cloudflare documents the binding and its 10- or 60-second windows, but the binding documentation does not clearly state plan entitlement or a separate usage price | Runs inside Worker code and can apply a key after successful bearer authentication. Counts are approximate, per Cloudflare location, eventually consistent, and may be exceeded. It is not a strict global ceiling. | Best future in-Worker candidate, but defer until the Cloudflare account confirms it is available without upgrading or added charges. Do not claim a strict quota. |
| WAF rate-limiting rule | Free plan includes one rule. Free matching fields are limited to Path and Verified Bot; counting is by IP. | Edge protection only when traffic is covered by a proxied zone. It cannot key limits to the validated bearer identity and shared mobile/NAT IPs can group unrelated clients. The current public endpoint uses `workers.dev`, so do not assume a zone WAF rule covers it. | Optional edge mitigation only after routing through a proxied custom hostname and validating rule coverage. Not a substitute for authenticated per-owner limits. |
| Durable Objects | Separate storage/coordination component; not assumed free for this project | Supports a strict shared counter across locations when every request for a key uses the same object. Adds operational complexity and a cost/usage dependency. | Reject for now. Revisit only if a strict global limit becomes a real requirement and the plan/cost is explicitly accepted. |
| D1 or isolate-local counters | D1 has query/storage limits; isolate-local state is not shared or durable | Adds a write or contention to normal MCP traffic, or creates inconsistent limits across isolates. | Reject. Do not write a counter to D1 for every request. |

### Decision for the current release

- Keep the existing bearer-token gate, request-size guard, allowed methods, Origin/Host validation, and production governance unchanged.
- Do not configure a rate limiter in the current production release. This is an explicit deferment, not a claim that rate limiting exists.
- Before adding the Workers Rate Limiting binding, verify its entitlement and any metered usage in the actual Cloudflare account. If available at no additional cost, pilot a single owner-scoped key after successful authentication, use an observed traffic baseline to choose a limit, return HTTP 429 on a rejected decision, and document its per-location/approximate semantics.
- Do not use the raw bearer token as a metric, log field, or visible key. If a key must derive from the owner credential, derive a non-reversible digest inside the Worker and never log it.
- If edge WAF mitigation is later desired, first move to a custom hostname on a proxied zone and test that the specific `/mcp` traffic is covered. Review shared-IP false positives before enabling a low threshold.

## 2. D1 protection and backup policy

### Native recovery layer

Cloudflare D1 Time Travel is always on for databases using the production storage subsystem. The current Cloudflare Free-plan documentation states a seven-day recovery window; history and restore operations have no additional charge. Verify the database subsystem with `wrangler d1 info intelligence-layer-db` before relying on Time Travel. A legacy `alpha` database uses the older snapshot backup interface and is not covered by the Time Travel procedure below.

Time Travel is the first recovery option for accidental edits, deletions, or failed schema/data changes within the retention window. It is not an independent off-provider archive and does not replace an export.

### Independent SQL export

Create a SQL export before destructive data operations, before a planned schema change, and at least weekly while technical memory is in active use. Store exports outside the repository in an encrypted, access-controlled location. Never commit exports, attach them to public issues/PRs, or put them in GitHub Actions logs/artifacts.

Example (POSIX shell):

```bash
BACKUP_DIR="${XDG_STATE_HOME:-$HOME/.local/state}/intelligence-layer/backups"
mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"
umask 077
npx wrangler d1 export intelligence-layer-db --remote \
  --output "$BACKUP_DIR/intelligence-layer-$(date -u +%Y%m%dT%H%M%SZ).sql"
```

Recommended manual retention: keep the four most recent weekly exports and one month-end export for the previous three months, deleting older files only after checking that a newer export exists and can be read. Keep the Cloudflare Time Travel window as the short-term recovery layer. This policy is operational guidance; no scheduled export job is configured.

Exports contain the technical lesson contents. Treat them as private data, even though the service's best-effort credential filter is designed to block common secret patterns.

## 3. Recovery runbook

### Point-in-time recovery with D1 Time Travel

1. Stop or restrict writes through the MCP service and record the incident's UTC timestamp. Do not restore while writes continue.
2. Record the current database bookmark and inspect the target timestamp:
   `npx wrangler d1 time-travel info intelligence-layer-db`
   `npx wrangler d1 time-travel info intelligence-layer-db --timestamp="YYYY-MM-DDTHH:MM:SSZ"`
3. Export the current database to the protected backup directory before proceeding.
4. Review the target timestamp/bookmark and obtain explicit owner approval. A restore overwrites the live database in place and cancels in-flight queries.
5. Restore only the approved point:
   `npx wrangler d1 time-travel restore intelligence-layer-db --timestamp="YYYY-MM-DDTHH:MM:SSZ"`
6. Preserve the returned `previous_bookmark`. It is the undo point if the selected restore is wrong.
7. Verify the `technical_lessons` schema, indexes, representative row counts, and known lesson IDs. Then verify the live Worker `/ready` endpoint and an authenticated MCP search.
8. If verification shows the wrong database state, use the returned previous bookmark to undo the restore, then investigate before reopening writes.

Never run `time-travel restore` from CI, on a timer, or as an automatic response to a failed deployment. It is destructive and requires a separate explicit production decision.

### Restore an independent SQL export

Use an empty recovery D1 database, not the active production database, for a rehearsal. Import the export with:

```bash
npx wrangler d1 execute <recovery-database-name> --remote --file=/secure/path/intelligence-layer-backup.sql
```

Then verify the table and expected record IDs with read-only queries. Do not execute an old full export over a non-empty live database: duplicate primary keys, stale schema, or missing newer records can make the result unsafe. Promote a recovered database only after a separately reviewed binding/deployment plan.

## 4. Worker rollback and post-deploy verification

Cloudflare Worker code versions and D1 data are separate state. Rolling back Worker code does not roll back D1 contents or schema.

1. Record the active deployment and its Worker version ID before release:
   `npx wrangler deployments list --name intelligence-layer-mcp`
2. Keep the last known-good version ID and corresponding source commit in the release checkpoint.
3. If the new Worker fails health/readiness or authenticated MCP smoke tests, stop further changes and inspect logs/observability.
4. After explicit owner approval, roll back the Worker to the known-good version:
   `npx wrangler rollback <known-good-version-id> --name intelligence-layer-mcp --message "Rollback after failed release verification"`
5. Re-check `/health`, `/ready`, unauthenticated HTTP 401, authenticated initialize, exact eight-tool discovery, D1 search, and exact-ID deletion. A code rollback does not restore deleted rows.
6. If a D1 schema or data change is involved, follow the D1 recovery runbook separately. Verify the older Worker version is compatible with the current database schema before rollback.

Cloudflare retains the 100 most recent Worker versions; older versions may be removed after 30 days. Confirm the target version is still deployable before using it.

### Release checklist

- [ ] Required PR quality check passed.
- [ ] Main branch protection and production reviewer preflight passed.
- [ ] Production environment approval recorded.
- [ ] Wrangler bundle dry-run passed.
- [ ] Remote D1 migration reported the expected result; no unreviewed destructive SQL.
- [ ] Worker deployment returned a new version ID and it was recorded with the source commit.
- [ ] `/health` returned HTTP 200.
- [ ] `/ready` returned HTTP 200 with all three checks true.
- [ ] Unauthenticated `/mcp` returned HTTP 401.
- [ ] Authenticated initialize and exactly eight MCP tools passed discovery.
- [ ] Remote save/search/delete smoke tests passed and temporary records were removed.
- [ ] Temporary deployment secret/config files were cleaned.
- [ ] If any verification failed, do not announce success; stop and follow the rollback/recovery runbooks.

## 5. Validation boundaries

The CI recovery drill uses two isolated local D1 databases. It applies the actual `0001_technical_lessons.sql` migration to the source, inserts a synthetic record, exports SQL, imports it into a separate local D1 database, and verifies the restored row. It never selects `--remote` and never touches production.

This proves the SQL export/import path at a local level. It does not exercise the destructive remote Time Travel restore API, validate production bookmarks, create an off-provider archive, or prove that a backup is stored durably outside the runner. Those actions remain controlled operational tasks.
