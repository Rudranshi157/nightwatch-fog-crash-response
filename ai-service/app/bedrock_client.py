import os
from typing import Any, Optional


class BedrockClient:
    """Empty wrapper for Amazon Bedrock calls used by Members B and C."""

    def __init__(
        self,
        model_id: Optional[str] = None,
        region: Optional[str] = None,
    ) -> None:
        self.model_id = model_id if model_id is not None else os.getenv("BEDROCK_MODEL_ID", "")
        self.region = region if region is not None else os.getenv("AWS_REGION", "ap-south-1")

    def invoke_json(self, prompt: str, timeout_s: float = 8.0) -> dict[str, Any]:
        """Stub method; real Bedrock Converse/InvokeModel call belongs to B/C."""
        # TODO(B): implement Bedrock JSON invocation with an 8 s timeout and safe fallback.
        raise NotImplementedError(
            f"STUB: BedrockClient.invoke_json is not implemented (model_id={self.model_id!r}, region={self.region!r})"
        )
