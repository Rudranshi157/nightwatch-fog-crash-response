# NightWatch AI Service

FastAPI (Python 3.11+, Pydantic v2) service exposing:
- `GET /health`
- `POST /cluster` (Member B)
- `POST /plan` (Member C)

Currently returns clearly marked **STUB** responses matching `docs/*.json` so the backend and frontend can integrate end-to-end while B and C implement the real logic.

> TODO(INTEGRATE): decide FastAPI on Lambda (Mangum) or App Runner on Day 1, then set `AI_SERVICE_URL` in backend config.

## Setup & Tests

```bash
cd ai-service
python -m venv .venv
# Linux/macOS: source .venv/bin/activate
# Windows PowerShell: .venv\Scripts\Activate.ps1
pip install -r requirements.txt
pytest
```

## Run Locally with Backend

1. Start the AI service on port `8000`:
   ```bash
   uvicorn app.main:app --port 8000
   ```
2. Start the backend pointing to it (`backend/`):
   ```bash
   AI_SERVICE_URL=http://localhost:8000 npm run dev
   ```
   (PowerShell: `$env:AI_SERVICE_URL="http://localhost:8000"; npm run dev`)

## Environment Variables

See `.env.example`:
- `BEDROCK_MODEL_ID` — Amazon Bedrock model ID used by `app/bedrock_client.py`
- `AWS_REGION` — AWS region for Bedrock (default `ap-south-1`)
