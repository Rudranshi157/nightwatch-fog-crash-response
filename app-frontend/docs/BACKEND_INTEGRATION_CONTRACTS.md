# Backend & Platform Integration Contracts (FR-03 to FR-10)

This repository (`naitra-front`) is the citizen Android app only. No backend service code exists inside this repository.

## 1. Currently Connected Express Backend Endpoints

All authenticated requests send `x-api-key` from `EXPO_PUBLIC_API_KEY` (and keep `Authorization: Bearer <token>` if a JWT exists later).

> **API Key Scopes:**
> - `voice` (`cfg.publicVoiceKey`): allowed for `POST /reports` with `VOICE_SOS` / `VOICE_EYEWITNESS` / `APP` (cannot submit `SIMULATOR` or `TOLL_SENSOR`).
> - `operator` (`cfg.operatorKey`): required for `GET /incidents`, `GET /incidents/:id`, `GET /fog`, and `GET /responders`. Do **not** ship an `operator` key inside a public production citizen APK.

| Endpoint | Method | Auth | Client Adapter | Notes |
|---|---|---|---|---|
| `/health` | `GET` | Public | `src/services/api/healthApi.ts` | Returns `{ status, version, storage, ai }`; shown on Emergency Home status pill |
| `/reports` | `POST` | `x-api-key` (`voice` \| `operator` \| `simulator`) | `src/services/api/reportsApi.ts` | Sends `QUICK_SOS` (`source: "VOICE_SOS"`) or `DETAILED_EYEWITNESS` (`source: "VOICE_EYEWITNESS"`), `extractedFacts`, `location` metadata, nullable `lat`/`lon` (never fabricated), and `clientSessionId` for atomic server-side deduplication. Handles `202 { reportId, deduplicated: false }` and `200 { reportId, incidentId, deduplicated: true }`. |
| `/incidents` | `GET` | `x-api-key` (`operator`) | `src/services/api/incidentsApi.ts` | Optional `?status=` filter; normalizes `incidentId`, `location`, `locationUnknown`, `hasVictimSOS`, `reporterBreakdown`, `severity`, `confidenceLevel`, `reportCount`, `safeSpeedKmph`, `upstreamWarningZone`, `updatedAt`. Keeps `verified: raw.verified === true`. |
| `/incidents/:id` | `GET` | `x-api-key` (`operator`) | `src/services/api/incidentsApi.ts` | Displays full details, `hasVictimSOS`, `locationUnknown`, `reporterBreakdown`, and merged `reports[]` in `IncidentDetailModal`. |
| `/fog` | `GET` | `x-api-key` (`operator`) | `src/services/api/fogApi.ts` | Read-only highway visibility/fog readings shown on Emergency Home. |
| `/responders` | `GET` | `x-api-key` (`operator`) | `src/services/api/respondersApi.ts` | Read-only aggregate responder readiness counts (`available`/`total` by unit type) shown on Emergency Home. |

> **Operator Endpoints Intentionally Excluded from Citizen App:** `POST /incidents/:id/approve`, `POST /incidents/:id/resend-alerts`, `POST /incidents/:id/reject`, `PATCH /incidents/:id/status`, `GET /incidents/:id/audit`, `GET /incidents/:id/audit/verify`, `POST /fog`, and `GET /flagged`.

## 2. Missing / Proposed Backend Contracts (Not Yet in Express App)

### Authentication (Phone OTP + JWT)
- `POST /auth/request-otp` — Body: `{ phoneNumber: string }` -> `{ otpSent: boolean, message?: string }`
- `POST /auth/verify-otp` — Body: `{ phoneNumber: string, otp: string }` -> `{ accessToken: string }`
- `POST /auth/logout` — Authenticated session invalidation
- **Client adapter:** `src/services/api/authApi.ts` + `src/services/auth/authStorage.ts` (`expo-secure-store`).

### Device Registration, FCM & Preferences (FR-07 / FR-08 / FR-09)
- `POST /devices/register` — Auth required. Body: `{ fcmToken: string, platform: "android", appVersion: string }` -> `{ deviceId: string }`
- `DELETE /devices/:deviceId` — Auth required. Disassociates device on logout.
- `PATCH /devices/:deviceId/preferences` — Auth required. Body: `{ pushAlertsEnabled: boolean, smsAlertsEnabled: boolean }`
- `POST /devices/location` — Auth required. Body: `{ latitude: number, longitude: number, accuracyMeters?: number, capturedAtIso: string }`
- **Client adapter:** `src/services/api/devicesApi.ts`.

### Speech-to-Text Transcription (FR-06)
- `POST /speech/transcribe` — Multipart upload (`file`, `language: "en" | "hi"`) -> `{ transcript: string }`
- **Client adapter:** `src/services/speech/speechAdapter.ts`.
