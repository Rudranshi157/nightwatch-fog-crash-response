import concurrent.futures
import json
import os
from typing import Any, Optional

import boto3
from botocore.config import Config

from app.llm_adapter import (
    BORDERLINE_SYSTEM_PROMPT,
    BorderlineDecision,
    EXTRACTION_SYSTEM_PROMPT,
    ExtractionResult,
    LLMAdapter,
    LLMUnavailableError,
    strip_json_fences,
)

# Backward-compatible aliases for existing imports/tests
BedrockUnavailableError = LLMUnavailableError
BedrockExtractionResult = ExtractionResult
BedrockBorderlineDecision = BorderlineDecision


class BedrockClient(LLMAdapter):
    """Amazon Bedrock Runtime Converse adapter implementing LLMAdapter."""

    provider_name = "bedrock"

    def __init__(
        self,
        model_id: Optional[str] = None,
        region: Optional[str] = None,
        boto_client: Optional[Any] = None,
    ) -> None:
        self.model_id = (
            model_id if model_id is not None else os.getenv("BEDROCK_MODEL_ID", "")
        ).strip()
        self.region = (
            region if region is not None else os.getenv("AWS_REGION", "ap-south-1")
        ).strip() or "ap-south-1"
        self._boto_client = boto_client

    def is_enabled(self) -> bool:
        return bool(self.model_id) and not self.force_rule_fallback

    def _get_client(self, timeout_s: float) -> Any:
        if self._boto_client is not None:
            return self._boto_client
        cfg = Config(
            region_name=self.region,
            connect_timeout=min(timeout_s, 3.0),
            read_timeout=timeout_s,
            retries={"max_attempts": 1},
        )
        self._boto_client = boto3.client("bedrock-runtime", region_name=self.region, config=cfg)
        return self._boto_client

    def _converse_sync(
        self,
        prompt: str,
        timeout_s: float,
        system_prompt: Optional[str] = None,
    ) -> str:
        client = self._get_client(timeout_s)
        kwargs: dict[str, Any] = {
            "modelId": self.model_id,
            "messages": [{"role": "user", "content": [{"text": prompt}]}],
            "inferenceConfig": {"temperature": 0.0, "maxTokens": 400},
        }
        if system_prompt:
            kwargs["system"] = [{"text": system_prompt}]

        response = client.converse(**kwargs)
        content_blocks = response.get("output", {}).get("message", {}).get("content", [])
        text_parts = [block["text"] for block in content_blocks if isinstance(block, dict) and "text" in block]
        if not text_parts:
            raise BedrockUnavailableError("Bedrock returned empty response content.")
        return "\n".join(text_parts)

    def invoke_json(
        self,
        prompt: str,
        timeout_s: float = 8.0,
        system_prompt: Optional[str] = None,
    ) -> dict[str, Any]:
        """Invoke Bedrock Converse API with a hard timeout and return parsed JSON object."""
        if self.force_rule_fallback:
            raise BedrockUnavailableError("FORCE_RULE_FALLBACK is enabled.")
        if not self.model_id:
            raise BedrockUnavailableError("BEDROCK_MODEL_ID is not configured.")

        executor = concurrent.futures.ThreadPoolExecutor(max_workers=1)
        future = executor.submit(self._converse_sync, prompt, timeout_s, system_prompt)
        try:
            raw_text = future.result(timeout=timeout_s)
        except concurrent.futures.TimeoutError as exc:
            future.cancel()
            raise BedrockUnavailableError(
                f"Bedrock invocation exceeded {timeout_s:.1f}s timeout."
            ) from exc
        except BedrockUnavailableError:
            raise
        except Exception as exc:
            raise BedrockUnavailableError(f"Bedrock invocation failed: {exc}") from exc
        finally:
            executor.shutdown(wait=False, cancel_futures=True)

        cleaned = strip_json_fences(raw_text)
        try:
            parsed = json.loads(cleaned)
        except json.JSONDecodeError as exc:
            raise BedrockUnavailableError(f"Bedrock returned invalid JSON: {exc}") from exc

        if not isinstance(parsed, dict):
            raise BedrockUnavailableError("Bedrock JSON response must be an object.")
        return parsed


__all__ = [
    "BORDERLINE_SYSTEM_PROMPT",
    "BedrockBorderlineDecision",
    "BedrockClient",
    "BedrockExtractionResult",
    "BedrockUnavailableError",
    "EXTRACTION_SYSTEM_PROMPT",
]
