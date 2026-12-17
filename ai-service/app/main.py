from fastapi import FastAPI

from app.cluster import cluster_reports
from app.plan import build_plan
from app.schemas import ClusterRequest, ClusterResponse, PlanRequest, PlanResponse

app = FastAPI(title="NightWatch AI Service", version="0.1.0")


@app.get("/health")
def health() -> dict[str, object]:
    return {"ok": True, "service": "nightwatch-ai", "stub": True}


@app.post("/cluster", response_model=ClusterResponse, response_model_exclude_none=True)
def cluster_endpoint(req: ClusterRequest) -> ClusterResponse:
    return cluster_reports(req)


@app.post("/plan", response_model=PlanResponse, response_model_exclude_none=True)
def plan_endpoint(req: PlanRequest) -> PlanResponse:
    return build_plan(req)
