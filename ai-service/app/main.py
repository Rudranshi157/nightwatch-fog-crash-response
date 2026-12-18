import os
from typing import Optional

from fastapi import Depends, FastAPI, Header, HTTPException
from mangum import Mangum

from app.bedrock_client import BedrockClient
from app.cluster import cluster_reports, extract_report_endpoint
from app.llm_adapter import create_llm_adapter, load_local_dotenv
from app.plan import build_plan
from app.schemas import (
    ClusterRequest,
    ClusterResponse,
    ExtractRequest,
    ExtractResponse,
    PlanRequest,
    PlanResponse,
)

load_local_dotenv()

app = FastAPI(title="NightWatch AI Service", version="0.1.0")


def _verify_internal_key(
    x_api_key: Optional[str] = Header(default=None),
    x_internal_key: Optional[str] = Header(default=None),
) -> None:
    expected = (os.getenv("AI_SERVICE_KEY") or os.getenv("AI_INTERNAL_KEY") or "").strip()
    if not expected:
        return
    provided = x_api_key or x_internal_key
    if provided != expected:
        raise HTTPException(status_code=401, detail="Invalid or missing AI service key")


@app.get("/health")
def health() -> dict[str, object]:
    adapter = create_llm_adapter()
    bc = BedrockClient()
    return {
        "ok": True,
        "status": "ok",
        "version": "0.1.0",
        "service": "nightwatch-ai",
        "llmProvider": adapter.provider_name,
        "llmModelId": adapter.model_id or None,
        "llmEnabled": adapter.is_enabled(),
        "bedrockModelId": bc.model_id or None,
        "bedrockEnabled": bc.is_enabled(),
        "clusterStub": False,
        "planStub": False,
    }


@app.post(
    "/cluster",
    response_model=ClusterResponse,
    response_model_exclude_none=True,
    dependencies=[Depends(_verify_internal_key)],
)
def cluster_endpoint(req: ClusterRequest) -> ClusterResponse:
    return cluster_reports(req)


@app.post(
    "/extract",
    response_model=ExtractResponse,
    dependencies=[Depends(_verify_internal_key)],
)
def extract_endpoint(req: ExtractRequest) -> ExtractResponse:
    return extract_report_endpoint(req)


@app.post(
    "/plan",
    response_model=PlanResponse,
    response_model_exclude_none=True,
    dependencies=[Depends(_verify_internal_key)],
)
def plan_endpoint(req: PlanRequest) -> PlanResponse:
    return build_plan(req)


# AWS Lambda entrypoint (used when deploying FastAPI behind API Gateway / Function URL)
handler = Mangum(app, lifespan="off")
