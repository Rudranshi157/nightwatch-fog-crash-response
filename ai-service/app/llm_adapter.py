from abc import ABC, abstractmethod
import json
import os
from pathlib import Path
import re
from typing import Any, Optional

import httpx
from pydantic import BaseModel, Field

DEFAULT_GEMINI_MODEL = "gemini-flash-lite-latest"
GEMINI_API_BASE = "https://generativelanguage.googleapis.com/v1beta/models"


class LLMUnavailableError(RuntimeError):
    """Raised when the configured LLM provider is disabled, unconfigured, times out, or returns invalid output."""


class ExtractionResult(BaseModel):
    """Validated structured output from multilingual fact extraction."""

    language: Optional[str] = None
    vehicleCount: Optional[int] = Field(default=None, ge=0, le=100)
    fire: Optional[bool] = None
    injuries: Optional[bool] = None
    trapped: Optional[bool] = None
    fuelLeak: Optional[bool] = None
    trafficBlocked: Optional[bool] = None
    kmMarkerHint: Optional[float] = None
    landmarkHint: Optional[str] = None
    directionHint: Optional[str] = None
    isEmergency: bool = True
    summary: Optional[str] = None


class BorderlineDecision(BaseModel):
    """Validated structured output from borderline (1.5-3.0 km) merge judgment."""

    sameIncident: bool
    confidenceBoost: float = Field(default=0.0, ge=-0.3, le=0.3)
    reasoning: str = ""
    summary: Optional[str] = None


EXTRACTION_SYSTEM_PROMPT = (
    "You are an emergency triage extractor for Indian highways (Yamuna Expressway / NH-44). "
    "Extract highway accident facts from the reporter text, which may be in English, Hindi (Devanagari), "
    "or Romanized Hinglish (phonetic transcriptions like 'aag', 'ag', 'gaadi', 'gadi', 'ghayal', 'phansa', 'kohra'). "
    "Output valid JSON ONLY matching these keys: "
    '{"language": "en|hi|hinglish", "vehicleCount": int|null, "fire": bool|null, '
    '"injuries": bool|null, "trapped": bool|null, "fuelLeak": bool|null, "trafficBlocked": bool|null, '
    '"kmMarkerHint": number|null, "landmarkHint": string|null, "directionHint": "UP"|"DOWN"|null, '
    '"isEmergency": bool, "summary": string}. '
    "If a fact is not explicitly stated in the text, set it to null — NEVER guess or invent values. "
    "Set isEmergency=false ONLY if the text is clearly non-emergency gibberish, spam, or a test message."
)

BORDERLINE_SYSTEM_PROMPT = (
    "You are an incident deduplication judge for Indian highway fog-crash reports. "
    "Given a new SOS report and an existing open incident within 1.5 to 3.0 km, decide whether both describe "
    "the SAME crash (for example, GPS jitter or landmark approximation near a toll plaza) or TWO SEPARATE crashes "
    "(for example, 'truck overturned' vs 'two motorbikes collided', or incompatible KM/landmarks). "
    "Output valid JSON ONLY matching: "
    '{"sameIncident": bool, "confidenceBoost": float (-0.2 to 0.2), "reasoning": string, "summary": string|null}.'
)


def strip_json_fences(raw_text: str) -> str:
    """Extract a JSON object from markdown code fences or surrounding prose."""
    text = raw_text.strip()
    fence_match = re.search(r"```(?:json)?\s*(\{.*\})\s*```", text, flags=re.DOTALL | re.IGNORECASE)
    if fence_match:
        return fence_match.group(1).strip()
    brace_start = text.find("{")
    brace_end = text.rfind("}")
    if brace_start != -1 and brace_end != -1 and brace_end > brace_start:
        return text[brace_start : brace_end + 1]
    return text


def is_truthy(value: str) -> bool:
    return value.strip().lower() in {"1", "true", "yes", "on"}


def load_local_dotenv(env_path: Optional[Path] = None) -> None:
    """Populate os.environ from ai-service/.env if present (without overwriting existing vars or pytest)."""
    if "PYTEST_CURRENT_TEST" in os.environ:
        return
    target = env_path or (Path(__file__).resolve().parents[1] / ".env")
    if not target.is_file():
        return
    for raw_line in target.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, val = line.split("=", 1)
        key = key.strip()
        val = val.strip().strip('"').strip("'")
        if key and key not in os.environ:
            os.environ[key] = val


class LLMAdapter(ABC):
    """Provider-agnostic interface for structured JSON extraction and borderline merge judgment."""

    provider_name: str = "none"
    model_id: str = ""

    @property
    def force_rule_fallback(self) -> bool:
        return is_truthy(os.getenv("FORCE_RULE_FALLBACK", "false"))

    @abstractmethod
    def is_enabled(self) -> bool:
        """Return True if this provider is configured and allowed to execute."""

    @abstractmethod
    def invoke_json(
        self,
        prompt: str,
        timeout_s: float = 8.0,
        system_prompt: Optional[str] = None,
    ) -> dict[str, Any]:
        """Invoke the backing LLM and return a parsed JSON dictionary."""

    def extract_facts(self, text: str, timeout_s: float = 8.0) -> ExtractionResult:
        """Extract structured accident facts from English/Hindi/Hinglish text."""
        prompt = f"Reporter text:\n{text.strip()}"
        raw = self.invoke_json(prompt, timeout_s=timeout_s, system_prompt=EXTRACTION_SYSTEM_PROMPT)
        try:
            return ExtractionResult.model_validate(raw)
        except Exception as exc:
            raise LLMUnavailableError(f"{self.provider_name} extraction failed schema validation: {exc}") from exc

    def judge_borderline_merge(
        self,
        new_report_text: str,
        new_report_meta: dict[str, Any],
        candidate_incident: dict[str, Any],
        distance_km: float,
        timeout_s: float = 8.0,
    ) -> BorderlineDecision:
        """Judge whether a 1.5-3.0 km borderline report belongs to an existing incident."""
        prompt = json.dumps(
            {
                "distanceKm": round(distance_km, 3),
                "newReport": {"text": new_report_text, **new_report_meta},
                "existingIncident": candidate_incident,
            },
            ensure_ascii=False,
        )
        raw = self.invoke_json(prompt, timeout_s=timeout_s, system_prompt=BORDERLINE_SYSTEM_PROMPT)
        try:
            return BorderlineDecision.model_validate(raw)
        except Exception as exc:
            raise LLMUnavailableError(f"{self.provider_name} borderline decision failed schema validation: {exc}") from exc


class NullLLMAdapter(LLMAdapter):
    """Disabled adapter used when FORCE_RULE_FALLBACK=true or no provider credentials exist."""

    provider_name = "rules"
    model_id = ""

    def is_enabled(self) -> bool:
        return False

    def invoke_json(
        self,
        prompt: str,
        timeout_s: float = 8.0,
        system_prompt: Optional[str] = None,
    ) -> dict[str, Any]:
        raise LLMUnavailableError("LLM adapter is disabled; using deterministic rules.")


class GeminiAdapter(LLMAdapter):
    """Google Gemini Developer API adapter using httpx (reads GEMINI_API_KEY or API_KEY)."""

    provider_name = "gemini"

    def __init__(
        self,
        api_key: Optional[str] = None,
        model_id: Optional[str] = None,
        http_client: Optional[httpx.Client] = None,
        base_url: str = GEMINI_API_BASE,
    ) -> None:
        resolved_key = (
            api_key
            if api_key is not None
            else (os.getenv("GEMINI_API_KEY") or os.getenv("API_KEY") or "")
        )
        self.api_key = resolved_key.strip()
        resolved_model = (
            model_id
            if model_id is not None
            else (os.getenv("GEMINI_MODEL") or DEFAULT_GEMINI_MODEL)
        )
        self.model_id = resolved_model.strip() or DEFAULT_GEMINI_MODEL
        self._http_client = http_client
        self.base_url = base_url.rstrip("/")

    def is_enabled(self) -> bool:
        return bool(self.api_key) and bool(self.model_id) and not self.force_rule_fallback

    def invoke_json(
        self,
        prompt: str,
        timeout_s: float = 8.0,
        system_prompt: Optional[str] = None,
    ) -> dict[str, Any]:
        if self.force_rule_fallback:
            raise LLMUnavailableError("FORCE_RULE_FALLBACK is enabled.")
        if not self.api_key:
            raise LLMUnavailableError("GEMINI_API_KEY / API_KEY is not configured.")

        url = f"{self.base_url}/{self.model_id}:generateContent"
        body: dict[str, Any] = {
            "contents": [{"role": "user", "parts": [{"text": prompt}]}],
            "generationConfig": {
                "temperature": 0.0,
                "maxOutputTokens": 400,
                "responseMimeType": "application/json",
            },
        }
        if system_prompt:
            body["systemInstruction"] = {"parts": [{"text": system_prompt}]}

        try:
            if self._http_client is not None:
                resp = self._http_client.post(
                    url,
                    params={"key": self.api_key},
                    json=body,
                    timeout=timeout_s,
                )
            else:
                with httpx.Client(timeout=timeout_s) as client:
                    resp = client.post(url, params={"key": self.api_key}, json=body)
        except httpx.TimeoutException as exc:
            raise LLMUnavailableError(f"Gemini invocation exceeded {timeout_s:.1f}s timeout.") from exc
        except Exception as exc:
            raise LLMUnavailableError(f"Gemini invocation failed: {exc}") from exc

        if resp.status_code >= 400:
            raise LLMUnavailableError(f"Gemini HTTP {resp.status_code}: {resp.text[:200]}")

        try:
            data = resp.json()
            candidates = data.get("candidates") or []
            parts = candidates[0]["content"]["parts"]
            raw_text = "\n".join(p["text"] for p in parts if isinstance(p, dict) and "text" in p)
        except Exception as exc:
            raise LLMUnavailableError(f"Gemini returned unexpected response envelope: {exc}") from exc

        cleaned = strip_json_fences(raw_text)
        try:
            parsed = json.loads(cleaned)
        except json.JSONDecodeError as exc:
            raise LLMUnavailableError(f"Gemini returned invalid JSON: {exc}") from exc

        if not isinstance(parsed, dict):
            raise LLMUnavailableError("Gemini JSON response must be an object.")
        return parsed


def create_llm_adapter(provider: Optional[str] = None) -> LLMAdapter:
    """Select the active LLM adapter based on LLM_PROVIDER and configured credentials.

    Switch to Bedrock later with zero code changes by setting BEDROCK_MODEL_ID
    (and optionally LLM_PROVIDER=bedrock).
    """
    from app.bedrock_client import BedrockClient

    if is_truthy(os.getenv("FORCE_RULE_FALLBACK", "false")):
        return NullLLMAdapter()

    choice = (provider if provider is not None else os.getenv("LLM_PROVIDER", "auto")).strip().lower()

    if choice == "rules":
        return NullLLMAdapter()
    if choice == "bedrock":
        return BedrockClient()
    if choice == "gemini":
        return GeminiAdapter()

    # Auto mode: prefer Bedrock if BEDROCK_MODEL_ID is configured; otherwise use Gemini if API key is present.
    bedrock = BedrockClient()
    if bedrock.is_enabled():
        return bedrock

    gemini = GeminiAdapter()
    if gemini.is_enabled():
        return gemini

    return NullLLMAdapter()
