# NightWatch AI Service

FastAPI (Python 3.11+, Pydantic v2) service exposing:
- `GET /health` — liveness + Bedrock configuration status (`clusterStub: false`, `planStub: false`)
- `POST /cluster` — **Implemented (Member B)**: Haversine clustering (`<= 1.5 km`), sliding time window (`5 min` default, configurable via `config.windowMinutes`), carriageway normalization (`UP`/`DOWN` and `DELHI_TO_AGRA`/`AGRA_TO_DELHI`), conflicting-crash separation, null-GPS Quick Victim SOS handling, noise isolation, Hindi/Hinglish/English fact extraction, and Amazon Bedrock borderline (`1.5–3.0 km`) + extraction integration with 8 s timeout and rule-based fallback (`usedLLM: false`)
- `POST /extract` — **Implemented (Member B)**: standalone English/Hindi/Hinglish accident fact and location-hint extractor
- `POST /plan` — **Implemented (Member C)**: 100% deterministic stopping-distance safe speed (`t=1.5 s`, `mu=0.3`, rounded down to `5 km/h` steps, min `10`), upstream warning zones (`4 km`/`3 km`/`2 km` for `<30 m` / `30–100 m` / `>100 m`), carriageway-aware nearest `AVAILABLE` ambulance/police selection (`40 km/h` ETA), severity triage, and tailored `alertTexts` (`toll`, `ambulance`, `police`, `softWarning`)

Also included for deployment and load testing:
- **AWS Lambda handler**: `app.main.handler` via `Mangum`
- **Container**: `Dockerfile` (Uvicorn on port `8000`)
- **Simulator (Member C)**: `simulator/run_simulator.py` generating multi-scenario and 300-report stress payloads matching `docs/report.json`

## Dependencies

Added to `requirements.txt`:
- `boto3>=1.35,<2` — Amazon Bedrock Runtime (`converse` API) calls in `app/bedrock_client.py`
- `mangum>=0.19,<1` — ASGI-to-AWS Lambda adapter exporting `handler` in `app/main.py`

## Setup & Tests

```bash
cd ai-service
python -m venv .venv
# Linux/macOS: source .venv/bin/activate
# Windows PowerShell: .venv\Scripts\Activate.ps1
pip install -r requirements.txt
pytest -v tests
```

## Run Locally with Backend

1. Start the AI service on port `8000`:
   ```bash
   uvicorn app.main:app --port 8000
   # Or with local .env loaded:
   uvicorn app.main:app --port 8000 --env-file .env
   ```
2. Start the backend pointing to it (`backend/`):
   ```bash
   AI_SERVICE_URL=http://localhost:8000 npm run dev
   ```
   (PowerShell: `$env:AI_SERVICE_URL="http://localhost:8000"; npm run dev`)

3. Run the Python simulator (`ai-service/simulator/run_simulator.py`):
   ```bash
   python simulator/run_simulator.py --scenario main_pileup --base-url http://localhost:3000 --api-key simulator-key
   # Or 300-report stress burst:
   python simulator/run_simulator.py --scenario stress_300 --count 300 --base-url http://localhost:3000 --api-key simulator-key
   ```

## Environment Variables & Modular LLM Adapter (`Gemini` ↔ `Bedrock`)

`app/llm_adapter.py` provides a modular `LLMAdapter` interface (`GeminiAdapter`, `BedrockClient`, and `NullLLMAdapter`) selected via `create_llm_adapter()`. On non-test startup, `app/main.py` automatically loads `ai-service/.env` (without overriding explicit shell/Lambda env vars).

See `.env.example`:
- `LLM_PROVIDER` — `auto` (default), `bedrock`, `gemini`, or `rules`:
  - `auto` uses **Bedrock** whenever `BEDROCK_MODEL_ID` is set; otherwise it falls back to **Gemini** when `GEMINI_API_KEY` or `API_KEY` is set; otherwise deterministic **rules**.
- `GEMINI_API_KEY` / `API_KEY` — Gemini API key (never commit `.env`)
- `GEMINI_MODEL` — Gemini model ID (default `gemini-flash-lite-latest`)
- `BEDROCK_MODEL_ID` — Amazon Bedrock model ID or cross-region inference profile ID in `ap-south-1`. **To switch to Bedrock later**, simply set `BEDROCK_MODEL_ID` (and optionally `LLM_PROVIDER=bedrock`) with zero code changes.
- `AWS_REGION` — AWS region for Bedrock (default `ap-south-1`)
- `FORCE_RULE_FALLBACK` — set `true` as an immediate kill-switch to bypass all LLMs and run deterministic rules only (`usedLLM=false`)
- `AI_SERVICE_KEY` — optional shared secret checked against `x-api-key` or `x-internal-key` when set

### Bedrock & SNS Pre-Flight Notes (`ap-south-1`)
- **Bedrock model access:** AWS auto-enables most serverless foundation models (e.g., Amazon Nova) on first `converse` call, while **Anthropic Claude** models require a one-time First-Time Use (FTU) use-case form and `aws-marketplace:Subscribe` / `aws-marketplace:ViewSubscriptions` IAM permissions. In `ap-south-1`, use a region-supported model ID or cross-region inference profile.
- **SNS SMS (India):** Verify all team `+91` phone numbers in the **SNS SMS Sandbox** (`ap-south-1`) immediately. Production Indian SMS requires **TRAI DLT** entity, sender ID, and template registration (multi-day lead time), so keep `AlertEmail` / HTTPS webhooks subscribed on the SNS topics as the guaranteed demo fallback.
