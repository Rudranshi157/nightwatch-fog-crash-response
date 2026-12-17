# API contract changes since the first draft (send to B, C and the dashboard person)

## B: POST /cluster
Unchanged shape. Notes:
- `existingIncidents[].updatedAt` = time of the latest *report* in that incident. Only incidents active in the last 5 minutes are sent.
- `candidateReports` = reports received in the last 5 minutes (sliding window).
- Return `decision: "MERGE"` only with an `incidentId` taken from `existingIncidents`. Any other id is ignored and treated as a new incident.
- Every field in `docs/cluster-response.json` is required. Invalid output triggers the rule-based fallback.

## C: POST /plan
- **New required-in-practice field: `alertTexts.softWarning`** (one short slow-down message). It is sent when confidence is LOW.
- `ambulance` / `police` may be `null` when no unit is available.
- Every field in `docs/plan-response.json` is validated. Invalid output triggers the rule-based fallback.

## Dashboard person
- `GET /incidents` is now a lightweight list: `incidentId, status, severity, reportCount, confidenceLevel, location, safeSpeedKmph, upstreamWarningZone, flaggedReporterPresent, planReady, updatedAt`.
- `POST /reports` returns only `{ reportId }` (202). The incident appears 1 to 5 seconds later. Keep polling every 3 s.
- Show `flaggedReporterPresent` as a warning badge and `aiFallback` as a small "rules only" label.
- Send header `x-api-key: <operator key>` on every call except `/health`.
- Approve with `{ operatorId, mode: "FULL" | "SOFT_WARNING", edits? }`. LOW confidence incidents must use `SOFT_WARNING` (the API returns 400 otherwise).
- 409 on approve means someone else already approved it. Show "already dispatched", not an error.
- `/audit/verify` returns `{ valid, entries, firstBrokenSeq?, anchorMismatch?, anchor? }`.
