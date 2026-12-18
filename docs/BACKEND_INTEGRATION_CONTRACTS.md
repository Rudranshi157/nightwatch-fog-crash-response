# Backend & Platform Integration Contracts (FR-03 to FR-10)

This repository (`naitra-front`) is the citizen Android app only. No backend service code exists inside this repository.

## 1. Existing / Known Backend Endpoints

| Endpoint | Method | Purpose | Client Adapter | Status |
|---|---|---|---|---|
| `/health` | `GET` | Backend health check | `src/services/api/healthApi.ts` | Integrated |
| `/reports` | `POST` | Submit Eyewitness Report or Quick SOS (`Idempotency-Key` header + body `idempotencyKey`) | `src/services/api/reportsApi.ts` | Integrated (schema confirmation needed on backend) |
| `/incidents` | `GET` | Fetch nearby incidents (`?lat=&lng=` consent-aware) | `src/services/api/incidentsApi.ts` | Integrated (expects `verified: boolean`) |
| `/incidents/:id` | `GET` | Fetch single incident details on alert tap | `src/services/api/incidentsApi.ts` | Integrated |

> **Operator Endpoints Excluded:** `POST /incidents/:id/approve` and `POST /incidents/:id/reject` are intentionally absent from the citizen app.

## 2. Missing / Proposed Backend Contracts (Require Backend Implementation)

### Authentication (Phone OTP + JWT)
- `POST /auth/request-otp` — Body: `{ phoneNumber: string }` -> `{ otpSent: boolean, message?: string }`
- `POST /auth/verify-otp` — Body: `{ phoneNumber: string, otp: string }` -> `{ accessToken: string }`
- `POST /auth/logout` — Authenticated session invalidation
- **Requirement:** Backend must derive user identity exclusively from the verified JWT/session, never from a client-supplied `userId`.
- **Client adapter:** `src/services/api/authApi.ts` + `src/services/auth/authStorage.ts` (`expo-secure-store`).

### Device Registration, FCM & Preferences (FR-07 / FR-08 / FR-09)
- `POST /devices/register` — Auth required. Body: `{ fcmToken: string, platform: "android", appVersion: string }` -> `{ deviceId: string }`
- `DELETE /devices/:deviceId` — Auth required. Disassociates device on logout.
- `PATCH /devices/:deviceId/preferences` — Auth required. Body: `{ pushAlertsEnabled: boolean, smsAlertsEnabled: boolean }`
- `POST /devices/location` — Auth required. Body: `{ latitude: number, longitude: number, accuracyMeters?: number, capturedAtIso: string }` (used only with explicit user consent & geospatial indexing on backend).
- **Client adapter:** `src/services/api/devicesApi.ts`.

### Speech-to-Text Transcription (FR-06)
- `POST /speech/transcribe` — Multipart upload (`file`, `language: "en" | "hi"`) -> `{ transcript: string }`
- **Client adapter:** `src/services/speech/speechAdapter.ts`.

## 3. Firebase Cloud Messaging & India SMS Policy Notes
- **FCM (FR-07):** Native FCM token retrieval requires an **Expo development / EAS build** with Firebase Android `google-services.json` (`expo-notifications` / `@react-native-firebase/messaging`). Firebase Admin SDK service-account keys must stay strictly on the backend.
- **SMS (FR-08):** SMS fallback is strictly backend-managed (e.g., AWS SNS). Never bundle AWS credentials in the mobile app. For India, backend must configure approved DLT entity ID, sender ID, and templates, and keep SMS consent separate from push notification permission.
