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

## Voice Reporting & Hardening Extensions (`backend-completion`)
- `POST /reports` now accepts `source: VOICE_EYEWITNESS | VOICE_SOS | WEB_FORM` (in addition to `CALLER | APP | TOLL_SENSOR | SIMULATOR | VOICE`), `reportingMode` (`DETAILED_EYEWITNESS | QUICK_SOS | LEGACY_TEXT | SENSOR`), `reporterType`, `inputMethod`, `language`, `originalTranscript`, `answersCompleted`, `totalQuestions`, `location`, `extractedFacts`, `confidence`, and `clientSessionId`.
- `QUICK_SOS` allows empty `text`/`originalTranscript` and `lat: null, lon: null`.
- Duplicate `clientSessionId` within 5 minutes returns `200 { reportId, incidentId, deduplicated: true }` via atomic conditional writes (`SessionsTable`).
- `GET /incidents` and `GET /incidents/:id` include `hasVictimSOS`, `reporterBreakdown`, and `locationUnknown`.
- `POST /incidents/:id/approve` returns `400` on `FULL` when `locationUnknown: true` has no locatable units, returns `dispatchedUnits` + optional `unitConflicts`, and `POST /incidents/:id/reject` + `/resend-alerts` update the S3 audit anchor.
- Optional `PublicVoiceApiKey` (`voice` role) is restricted strictly to `POST /reports` (non-simulator/sensor sources); never embed `OperatorApiKey` in public citizen routes.

## Android Citizen App Integration (FR-03 to FR-10)
All citizen routes authenticate via `Authorization: Bearer <accessToken>` (HS256 JWT issued by `/auth/verify-otp`). Operator routes continue using `x-api-key: <OperatorApiKey>`.

### 1. Citizen OTP & JWT Authentication (`/auth/*`)
- `POST /auth/request-otp` (Public) — Body: `{ phoneNumber }` (Indian 10-digit/`+91` normalized) -> `200 { otpSent: true, message }`. Enforces 30s resend cooldown and 15-min rate limit (`429`). Returns `503` if `OTP_PROVIDER` is not configured.
- `POST /auth/verify-otp` (Public) — Body: `{ phoneNumber, otp }` -> `200 { accessToken }`. Enforces 5-min TTL, max 5 attempts (`429`), salted HMAC-SHA256 OTP hash storage.
- `POST /auth/logout` (Citizen JWT) -> `200 { loggedOut: true }`. Immediately revokes session `jti`.

### 2. Idempotency & Citizen Incident Visibility
- `POST /reports`: Accepts `Idempotency-Key` header or `idempotencyKey` body (mapped to atomic 5-min `clientSessionId` deduplication). Mismatched header/body returns `400`. Duplicates return `200 { reportId, incidentId, deduplicated: true }`. Citizen JWT derives `reporterId` exclusively from JWT `sub`.
- `GET /incidents?lat=&lng=&locationConsent=true` (Citizen JWT): Filters non-`FALSE_ALARM`/`NOISE` incidents within `CITIZEN_INCIDENT_RADIUS_KM` (default `10` km) using Haversine distance. Rejects missing/invalid coords or missing/`false` `locationConsent` (`400`).
- `GET /incidents/:id` (Citizen JWT): Returns `404` for unknown or `FALSE_ALARM`/`NOISE` incidents.
- **Citizen Serializer & `verified` Meaning:** `verified` is `true` iff a human operator approved the incident (`status` in `DISPATCHED | EN_ROUTE | RESOLVED` and `approvedBy` set). Excludes `reports`, `originalTranscript`, `reporters`, `aiReasoning`, `planReasoning`, `proposedUnits`, `dispatchedUnits`, `alertTexts`, `approvedBy`, `usedLLM`, and `aiFallback`.

### 3. Device Registration, Preferences & Location (`/devices/*`, Citizen JWT)
- `POST /devices/register` — Body: `{ fcmToken, platform: "android", appVersion, deviceId? }` -> `201/200 { deviceId }`. Deduplicates by SHA-256 `tokenHash`, supports rotation, never returns `fcmToken`.
- `DELETE /devices/:deviceId` — Ownership-checked (`403` on mismatch) -> `200 { deleted: true, deviceId }`.
- `PATCH /devices/:deviceId/preferences` — Body: `{ pushAlertsEnabled, smsAlertsEnabled }` -> `200 { deviceId, pushAlertsEnabled, smsAlertsEnabled, updatedAt }`.
- `POST /devices/location` — Body: `{ latitude, longitude, accuracyMeters?, capturedAtIso, consent: true }` -> `200 { saved: true, capturedAtIso }` (24h DynamoDB TTL; rejects missing/`false` `consent`).
- `POST /devices/register` rejects `fcmToken` collisions across different owners with `409 Conflict` (never silently transfers or deletes another user's device).

### 4. Speech Transcription (`POST /speech/transcribe`)
- `POST /speech/transcribe` (Citizen JWT or Report API Key) — `multipart/form-data` with `file` (audio MIME, max `SPEECH_MAX_BYTES` = 10 MB) and `language: "en" | "hi"` -> `200 { transcript }`. Cleans temp files immediately; returns `503` if `SPEECH_PROVIDER` is unconfigured.

### 5. Environment Variables, DynamoDB Tables & Provider Status
- **New DynamoDB Tables:** `OtpsTable` (`PK: phoneNumber`, TTL), `AuthSessionsTable` (`PK: jti`, TTL), `DevicesTable` (`PK: deviceId`, GSIs `byOwner`, `byTokenHash`), `DeviceLocationsTable` (`PK: ownerUserId`, TTL), `RateLimitsTable` (`PK: rateKey`, TTL — shared atomic IP rate limiting across Lambda instances).
- **Env Vars:** `JWT_SECRET` (**required >= 32 random chars in production**; store in SSM SecureString / Secrets Manager and pass via SAM `JwtSecret` parameter — placeholder secrets are rejected when `STORAGE=dynamo` or `NODE_ENV=production`), `JWT_TTL_SEC`, `CITIZEN_INCIDENT_RADIUS_KM`, `OTP_PROVIDER` (`none` | `sns` | `dev` local-only), `OTP_IP_MAX_REQUESTS`, `OTP_VERIFY_IP_MAX_REQUESTS`, `SNS_DLT_ENTITY_ID`, `SNS_DLT_TEMPLATE_ID`, `SNS_SENDER_ID`, `SPEECH_PROVIDER` (`none` | `custom`), `SPEECH_PROVIDER_URL`, `SPEECH_PROVIDER_KEY`, `SPEECH_MAX_BYTES`.
- **Pending Provider / Migration Notes:** Live India SMS OTP requires DLT registration (`OTP_PROVIDER=sns` + DLT env vars). Live speech transcription requires `SPEECH_PROVIDER=custom` + `SPEECH_PROVIDER_URL`. **Amazon SNS (`toll-alerts`, `ambulance-alerts`, `police-alerts`) is preserved; FCM push migration is explicitly pending.**
