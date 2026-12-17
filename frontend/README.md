# NightWatch Control Room Frontend

React 18 + Vite + TypeScript + Tailwind CSS + TanStack Query dashboard for highway fog-crash coordination.

## Environment Variables

Copy `.env.example` to `.env`:

```bash
cd frontend
cp .env.example .env
```

- `VITE_USE_MOCK`: Set to `"true"` to use the stateful in-memory mock API (`src/mock/`), or `"false"` for the live backend.
- `VITE_API_URL`: Backend base URL (e.g. `http://localhost:3000` or the deployed API Gateway URL).
- `VITE_OPERATOR_KEY`: Operator `x-api-key` sent on all operator endpoints.
- `VITE_SIMULATOR_KEY`: Simulator `x-api-key` used only for `POST /reports` (demo only).
- `VITE_OPERATOR_ID`: Default operator ID pre-filled in the header (defaults to `"op1"`).

## Run in Mock Mode (No Backend Required)

```bash
cd frontend
npm install
VITE_USE_MOCK=true npm run dev
```

PowerShell:
```powershell
cd frontend
npm install
$env:VITE_USE_MOCK="true"; npm run dev
```

## Run in Live Mode (Against Local or Deployed Backend)

1. Start the backend (`backend/`):
   ```bash
   cd backend
   npm run dev
   ```
2. Start the frontend pointing at the backend:
   ```bash
   cd frontend
   VITE_USE_MOCK=false VITE_API_URL=http://localhost:3000 VITE_OPERATOR_KEY=operator-key npm run dev
   ```

## Tests, Type-Check & Build

```bash
cd frontend
npm test
npx tsc --noEmit
npm run build
```

## Deploy on AWS Amplify

The repo root includes [amplify.yml](../amplify.yml) configured with `appRoot: frontend` (`npm ci`, `npm run build`, publishing `dist`).

Set these environment variables in **AWS Amplify Hosting > App settings > Environment variables**:

- `VITE_API_URL`: Deployed backend `ApiUrl` from SAM stack outputs (no trailing slash).
- `VITE_OPERATOR_KEY`: The `OperatorApiKey` configured in the backend SAM deployment.
- `VITE_USE_MOCK`: `false`

After Amplify gives you the deployed URL (e.g. `https://main.<app-id>.amplifyapp.com`), redeploy the backend SAM stack with `CorsOrigin` set to that exact Amplify URL.
