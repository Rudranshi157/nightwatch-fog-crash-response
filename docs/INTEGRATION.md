# NightWatch AI Integration Checklist (Teammates B & C)

The Node backend ([ai.js](../backend/src/services/ai.js)) calls your FastAPI service over HTTP (`POST /cluster` and `POST /plan`) when `AI_SERVICE_URL` is configured. If `AI_SERVICE_KEY` is set, it also sends `x-api-key: <AI_SERVICE_KEY>`.

## 1. Contract Files (Source of Truth)

- **Teammate B (`POST /cluster`)**
  - Request: [cluster-request.json](./cluster-request.json)
  - Response: [cluster-response.json](./cluster-response.json)
  - Notes: [README-api.md](./README-api.md) (5-minute sliding window for `candidateReports` and `existingIncidents`; `incidentId` on `MERGE` must come from `existingIncidents` or it is treated as a new incident)
- **Teammate C (`POST /plan`)**
  - Request: [plan-request.json](./plan-request.json)
  - Response: [plan-response.json](./plan-response.json)
  - Notes: [README-api.md](./README-api.md) (`alertTexts.softWarning` is used for `LOW`-confidence incidents)

## 2. Exact Fields Required by Backend Zod Validators (`backend/src/services/ai.js`)

Shared enums and objects:
- `Level`: `"LOW" | "MEDIUM" | "HIGH"`
- `Sev`: `"CRITICAL" | "HIGH" | "MEDIUM" | "LOW"`
- `Facts`: `{ vehicleCount: number, fire: boolean, injuries: boolean, trapped: boolean }`
- `Unit`: `{ unitId: string, etaMinutes?: number | null, approachAdvice?: string } | null` (optional/nullable)

### `ClusterOut` (`POST /cluster` response)
Every field below is required unless marked optional/nullable:
- `decision`: `"MERGE" | "NEW_INCIDENT" | "NOISE"`
- `incidentId`: `string | null` (optional/nullable; must match an ID in `existingIncidents` when `decision` is `"MERGE"`)
- `center`: `{ lat: number, lon: number, kmMarker: number, direction?: string | null }` (`direction` is optional/nullable)
- `reportCount`: `number`
- `confidence`: `number` (`0` to `1` inclusive)
- `confidenceLevel`: `"LOW" | "MEDIUM" | "HIGH"`
- `extractedFacts`: `{ vehicleCount: number, fire: boolean, injuries: boolean, trapped: boolean }`
- `severityHint`: `"CRITICAL" | "HIGH" | "MEDIUM" | "LOW"`
- `summary`: `string`
- `reasoning`: `string`
- `usedLLM`: `boolean`

### `PlanOut` (`POST /plan` response)
Every field below is required unless marked optional/nullable:
- `safeSpeedKmph`: `number`
- `upstreamWarningZone`: `{ startKm: number, endKm: number, tollPlaza?: string | null }` (`tollPlaza` is optional/nullable)
- `severity`: `"CRITICAL" | "HIGH" | "MEDIUM" | "LOW"`
- `ambulance`: `Unit` (optional/nullable)
- `police`: `Unit` (optional/nullable)
- `alertTexts`: `{ toll: string, ambulance: string, police: string, softWarning?: string }` (`softWarning` is optional in Zod, with a backend default if omitted, but provide it for `SOFT_WARNING` approvals)
- `reasoning`: `string`

## 3. Timeout & Invalid Output Behaviour (Fallback)

- **Timeout**: `AI_TIMEOUT_MS` defaults to `10000` ms (10 s) via `AbortController`.
- **Fallback trigger**: If `AI_SERVICE_URL` is unset, the request times out, HTTP status is non-2xx, or Zod parsing (`ClusterOut.parse` / `PlanOut.parse`) fails:
  - The backend logs a warning and runs `clusterFallback` / `planFallback` from [fallback.js](../backend/src/services/fallback.js).
  - The incident is flagged with `aiFallback: true` (persisted across merges and planning in [pipeline.js](../backend/src/services/pipeline.js)), and `PLAN_GENERATED` audit entries record `actorId: "plan-rules"` instead of `"plan-service"`.
  - Dispatch is never blocked by an AI outage.

## 4. Local End-to-End Test

1. Start your FastAPI service on port `8000` (exposing `POST /cluster` and `POST /plan`).
2. Start the backend pointing to it:
   - Bash / zsh:
     ```bash
     cd backend
     AI_SERVICE_URL=http://localhost:8000 npm run dev
     ```
   - PowerShell:
     ```powershell
     cd backend
     $env:AI_SERVICE_URL="http://localhost:8000"; npm run dev
     ```
3. In a second terminal, run the burst smoke test:
   ```bash
   cd backend
   npm run burst
   ```
4. Verify the output:
   - `incidents: 2` (8 clustered reports into 1 incident + 1 separate far report)
   - `double click -> 200 + 409`
   - `audit verify: {"valid":true,...}`
   - Check the created incident via `GET /incidents/:id` and confirm `aiFallback` is `false`.
