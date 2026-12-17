PROJECT: NightWatch. Fog-crash incident coordination for highway control rooms.
Messy SOS reports -> ONE incident -> safe speed + upstream warning zone + nearest
ambulance and police -> HUMAN OPERATOR approves -> SNS alerts -> tamper-evident audit log.

REPO LAYOUT
  backend/     Node 22, Express on Lambda + SQS worker. DONE and tested. Do not rewrite.
  infra/       AWS SAM template. DONE.
  ai-service/  FastAPI (Python 3.11, Pydantic). Logic is owned by teammates B and C.
  frontend/    React 18 + Vite + TypeScript + Tailwind + TanStack Query. To be built.
  docs/        Contract JSON files. SOURCE OF TRUTH for all data shapes.

OWNERSHIP AND COMMENT TAGS
  A = backend/AWS, B = report understanding (/cluster), C = planning (/plan), simulator, demo.
  Wherever B's or C's real work will plug in, leave a comment starting with TODO(B):,
  TODO(C): or TODO(INTEGRATE): that says exactly what to implement and which contract
  file describes it. Never fake finished logic: stubs must be clearly marked as stubs.

GLOBAL RULES
  1. Never change field names or enums. If a shape must change, edit docs/*.json first
     and list the change in docs/CHANGELOG.md.
  2. No alert may ever be sent without operator approval (human-in-the-loop).
  3. No secrets in the repo. Use environment variables and .env.example files.
  4. Small, reviewable changes. Run the tests after every task and show the result.
  5. Keep the existing 15 backend tests green.
  6. Do not add dependencies without saying why.

AUTH
  Header x-api-key on every call except GET /health.
  Roles: operator (everything), simulator (POST /reports only).

API (all JSON)
  GET   /health
  POST  /reports                      body: text, lat, lon, kmMarker?, direction? (UP|DOWN),
                                      source (CALLER|APP|TOLL_SENSOR|SIMULATOR|VOICE),
                                      reporterId?, timestamp?   -> 202 { reportId }
  GET   /incidents?status=            -> list (light fields, includes planReady)
  GET   /incidents/:id                -> full incident + reports[]
  POST  /incidents/:id/approve        body: operatorId, mode (FULL|SOFT_WARNING), edits?{warningText,safeSpeedKmph}
  POST  /incidents/:id/reject         body: operatorId, reason, isPrank
  POST  /incidents/:id/resend-alerts  body: operatorId
  PATCH /incidents/:id/status         body: status (EN_ROUTE|RESOLVED), unitId?
  GET   /incidents/:id/audit          -> entries
  GET   /incidents/:id/audit/verify   -> { valid, entries, firstBrokenSeq?, anchorMismatch?, anchor? }
  GET   /responders   GET /fog   POST /fog { segmentId, visibilityMeters }   GET /flagged
  Codes: 202 accepted, 400 bad input (also FULL on a LOW-confidence incident), 401 no key,
  403 wrong role, 404 unknown id, 409 already dispatched or plan not ready, 502 some alerts failed.

STATUSES: PENDING_APPROVAL, DISPATCHED, EN_ROUTE, RESOLVED, FALSE_ALARM
SEVERITY: CRITICAL, HIGH, MEDIUM, LOW        CONFIDENCE: LOW (<0.5), MEDIUM, HIGH (>0.8)

INCIDENT FIELDS
  incidentId, status, location{lat,lon,kmMarker,direction}, reportCount, mergedReportIds,
  sources[], reporters[], flaggedReporterPresent, extractedFacts{vehicleCount,fire,injuries,trapped},
  confidenceScore, confidenceLevel, severity, summary, aiReasoning, usedLLM, aiFallback,
  fogVisibilityMeters, safeSpeedKmph, upstreamWarningZone{startKm,endKm,tollPlaza},
  proposedUnits{ambulance{unitId,etaMinutes,approachAdvice}, police{unitId,etaMinutes}},
  alertTexts{toll,ambulance,police,softWarning}, planReasoning, approvedBy, approvedAt,
  approvalMode, alertResults[{topic,ok,messageId?,error?}], dispatchedUnits[], version,
  createdAt, updatedAt, lastReportAt.   GET /incidents/:id also returns reports[].
RESPONDER: unitId, type (AMBULANCE|POLICE|TOLL), name, kmMarker, lat, lon, direction, status (AVAILABLE|BUSY|EN_ROUTE)
FOG: segmentId, kmStart, kmEnd, visibilityMeters, updatedAt
AUDIT ENTRY: incidentId, seq, timestamp, actorType (AI_AGENT|DISPATCHER|SYSTEM), actorId, action,
  reasoning, payloadSummary, prevHash, entryHash
  Actions: REPORT_RECEIVED, CLUSTER_CREATED, CLUSTER_MERGED, NOISE_ISOLATED, PLAN_GENERATED,
  OPERATOR_APPROVED, OPERATOR_REJECTED, ALERT_SENT, ALERT_FAILED, STATUS_CHANGED

FRONTEND DESIGN DIRECTION
  A control-room tool used at 3 a.m. under stress. Dark theme by default, high contrast,
  large click targets, severity colour language (CRITICAL red, HIGH orange, MEDIUM amber,
  LOW grey-blue), monospace for IDs and KM markers, no decorative animation. Polling every
  3 seconds, never WebSockets. The UI must make the approval gate obvious and impossible
  to trigger by accident (in-app confirm dialog, never window.confirm).
