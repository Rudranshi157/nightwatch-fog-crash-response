import json
import sys
from pathlib import Path

from fastapi.testclient import TestClient

AI_DIR = Path(__file__).resolve().parents[1]
if str(AI_DIR) not in sys.path:
    sys.path.insert(0, str(AI_DIR))

from app.bedrock_client import BedrockClient  # noqa: E402
from app.main import app  # noqa: E402
from app.schemas import (  # noqa: E402
    AuditEntry,
    ClusterRequest,
    ClusterResponse,
    PlanRequest,
    PlanResponse,
    ReportInput,
)

DOCS_DIR = AI_DIR.parent / "docs"
CONTRACT_MODELS = {
    "report.json": ReportInput,
    "audit-entry.json": AuditEntry,
    "cluster-request.json": ClusterRequest,
    "cluster-response.json": ClusterResponse,
    "plan-request.json": PlanRequest,
    "plan-response.json": PlanResponse,
}

client = TestClient(app)


def test_all_docs_contracts_parse() -> None:
    doc_files = {p.name for p in DOCS_DIR.glob("*.json")}
    assert set(CONTRACT_MODELS.keys()).issubset(doc_files)
    for filename, model in CONTRACT_MODELS.items():
        data = json.loads((DOCS_DIR / filename).read_text(encoding="utf-8"))
        parsed = model.model_validate(data)
        assert parsed is not None


def test_health_endpoint() -> None:
    res = client.get("/health")
    assert res.status_code == 200
    assert res.json()["ok"] is True


def test_cluster_endpoint_returns_valid_stub_response() -> None:
    payload = json.loads((DOCS_DIR / "cluster-request.json").read_text(encoding="utf-8"))
    res = client.post("/cluster", json=payload)
    assert res.status_code == 200
    parsed = ClusterResponse.model_validate(res.json())
    assert parsed.decision == "NEW_INCIDENT"
    assert parsed.usedLLM is False
    assert "STUB" in parsed.reasoning


def test_plan_endpoint_returns_valid_stub_response() -> None:
    payload = json.loads((DOCS_DIR / "plan-request.json").read_text(encoding="utf-8"))
    res = client.post("/plan", json=payload)
    assert res.status_code == 200
    parsed = PlanResponse.model_validate(res.json())
    assert parsed.safeSpeedKmph == 25
    assert parsed.alertTexts.softWarning
    assert "STUB" in parsed.reasoning
    assert res.json()["police"].get("approachAdvice") is None
    assert "approachAdvice" not in res.json()["police"]


def test_bedrock_client_reads_env(monkeypatch) -> None:
    monkeypatch.setenv("BEDROCK_MODEL_ID", "anthropic.claude-3-haiku-20240307-v1:0")
    monkeypatch.setenv("AWS_REGION", "ap-south-1")
    bc = BedrockClient()
    assert bc.model_id == "anthropic.claude-3-haiku-20240307-v1:0"
    assert bc.region == "ap-south-1"
