import json
from pathlib import Path
import sys

from fastapi.testclient import TestClient
import httpx

AI_DIR = Path(__file__).resolve().parents[1]
if str(AI_DIR) not in sys.path:
    sys.path.insert(0, str(AI_DIR))

from app.bedrock_client import BedrockClient  # noqa: E402
from app.cluster import cluster_reports  # noqa: E402
from app.llm_adapter import (  # noqa: E402
    GeminiAdapter,
    LLMUnavailableError,
    NullLLMAdapter,
    create_llm_adapter,
    load_local_dotenv,
)
from app.main import app  # noqa: E402
from app.schemas import ClusterRequest  # noqa: E402

client = TestClient(app)


def test_adapter_factory_auto_and_explicit_switching(monkeypatch) -> None:
    for var in ("BEDROCK_MODEL_ID", "GEMINI_API_KEY", "API_KEY", "LLM_PROVIDER", "FORCE_RULE_FALLBACK"):
        monkeypatch.delenv(var, raising=False)

    # 1. Nothing configured -> NullLLMAdapter
    adapter = create_llm_adapter()
    assert isinstance(adapter, NullLLMAdapter)
    assert adapter.is_enabled() is False

    # 2. Gemini API_KEY set -> auto picks GeminiAdapter
    monkeypatch.setenv("API_KEY", "dummy-gemini-key")
    adapter = create_llm_adapter()
    assert isinstance(adapter, GeminiAdapter)
    assert adapter.provider_name == "gemini"
    assert adapter.is_enabled() is True

    # 3. BEDROCK_MODEL_ID added later -> auto switches to BedrockClient with zero code changes
    monkeypatch.setenv("BEDROCK_MODEL_ID", "amazon.nova-lite-v1:0")
    adapter = create_llm_adapter()
    assert isinstance(adapter, BedrockClient)
    assert adapter.provider_name == "bedrock"
    assert adapter.is_enabled() is True

    # 4. Explicit override back to Gemini
    monkeypatch.setenv("LLM_PROVIDER", "gemini")
    adapter = create_llm_adapter()
    assert isinstance(adapter, GeminiAdapter)

    # 5. Global kill-switch overrides all providers
    monkeypatch.setenv("FORCE_RULE_FALLBACK", "true")
    adapter = create_llm_adapter()
    assert isinstance(adapter, NullLLMAdapter)


def test_gemini_adapter_mock_extraction_and_borderline_merge() -> None:
    def _handler(request: httpx.Request) -> httpx.Response:
        assert request.url.params["key"] == "test-key"
        body = json.loads(request.content.decode("utf-8"))
        sys_text = body["systemInstruction"]["parts"][0]["text"]
        if "deduplication judge" in sys_text:
            payload = {
                "sameIncident": True,
                "confidenceBoost": 0.1,
                "reasoning": "Gemini confirmed same Jewar toll pileup.",
                "summary": "Pileup near Jewar toll.",
            }
        else:
            payload = {
                "language": "hinglish",
                "vehicleCount": 3,
                "fire": True,
                "injuries": True,
                "trapped": False,
                "isEmergency": True,
                "summary": "3-car fire crash near Jewar toll.",
            }
        return httpx.Response(
            200,
            json={"candidates": [{"content": {"parts": [{"text": json.dumps(payload)}]}}]},
        )

    mock_http = httpx.Client(transport=httpx.MockTransport(_handler))
    gemini = GeminiAdapter(api_key="test-key", model_id="gemini-flash-lite-latest", http_client=mock_http)

    req = ClusterRequest.model_validate(
        {
            "newReport": {
                "reportId": "RPT-GEM-1",
                "text": "Jewar toll ke paas 3 gaadi mein aag lagi hai",
                "lat": 28.6558,  # ~2.2 km from KM 42 -> borderline 1.5-3.0 km
                "lon": 77.2,
                "kmMarker": 44,
                "direction": "UP",
                "source": "VOICE",
                "createdAt": "2026-12-18T03:40:40Z",
            },
            "candidateReports": [],
            "existingIncidents": [
                {
                    "incidentId": "INC-2026-104",
                    "location": {"lat": 28.636, "lon": 77.2, "kmMarker": 42, "direction": "UP"},
                    "reportCount": 2,
                    "extractedFacts": {"vehicleCount": 2, "fire": True, "injuries": False, "trapped": False},
                    "sources": ["CALLER", "SIMULATOR"],
                    "updatedAt": "2026-12-18T03:40:00Z",
                    "summary": "Pileup near Jewar toll",
                }
            ],
        }
    )

    res = cluster_reports(req, llm_client=gemini)
    assert res.decision == "MERGE"
    assert res.incidentId == "INC-2026-104"
    assert res.usedLLM is True
    assert res.extractedFacts.fire is True
    assert res.extractedFacts.vehicleCount == 3


def test_gemini_adapter_errors_fallback_cleanly() -> None:
    def _timeout_handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ReadTimeout("timed out", request=request)

    mock_timeout = httpx.Client(transport=httpx.MockTransport(_timeout_handler))
    gemini_timeout = GeminiAdapter(api_key="test-key", http_client=mock_timeout)
    try:
        gemini_timeout.invoke_json("test", timeout_s=0.1)
        assert False, "Expected LLMUnavailableError"
    except LLMUnavailableError as exc:
        assert "timeout" in str(exc).lower()

    def _error_handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(500, text="upstream failure")

    mock_err = httpx.Client(transport=httpx.MockTransport(_error_handler))
    gemini_err = GeminiAdapter(api_key="test-key", http_client=mock_err)
    req = ClusterRequest.model_validate(
        {
            "newReport": {
                "reportId": "RPT-GEM-ERR",
                "text": "gaadi mein aag lag gayi, teen gaadi takrayi",
                "lat": 28.636,
                "lon": 77.2,
                "kmMarker": 42,
                "direction": "UP",
                "source": "CALLER",
                "createdAt": "2026-12-18T03:40:40Z",
            },
            "candidateReports": [],
            "existingIncidents": [],
        }
    )
    res = cluster_reports(req, llm_client=gemini_err)
    assert res.decision == "NEW_INCIDENT"
    assert res.usedLLM is False
    assert res.extractedFacts.fire is True
    assert res.extractedFacts.vehicleCount == 3


def test_health_reports_active_provider(monkeypatch) -> None:
    monkeypatch.delenv("BEDROCK_MODEL_ID", raising=False)
    monkeypatch.delenv("FORCE_RULE_FALLBACK", raising=False)
    monkeypatch.delenv("LLM_PROVIDER", raising=False)
    monkeypatch.setenv("API_KEY", "test-key")
    res = client.get("/health")
    assert res.status_code == 200
    body = res.json()
    assert body["llmProvider"] == "gemini"
    assert body["llmEnabled"] is True
    assert body["bedrockEnabled"] is False


def test_load_local_dotenv_respects_existing_env(tmp_path: Path, monkeypatch) -> None:
    env_file = tmp_path / ".env"
    env_file.write_text("API_KEY=from-dotenv\nGEMINI_MODEL=gemini-flash-lite-latest\n", encoding="utf-8")
    monkeypatch.delenv("PYTEST_CURRENT_TEST", raising=False)
    monkeypatch.setenv("API_KEY", "already-set")
    monkeypatch.delenv("GEMINI_MODEL", raising=False)

    load_local_dotenv(env_file)
    import os

    assert os.environ["API_KEY"] == "already-set"
    assert os.environ["GEMINI_MODEL"] == "gemini-flash-lite-latest"
