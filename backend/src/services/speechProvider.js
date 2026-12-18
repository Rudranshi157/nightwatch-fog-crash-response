// Speech-to-Text provider abstraction for POST /speech/transcribe.
// Real transcription requires configuring SPEECH_PROVIDER=custom with SPEECH_PROVIDER_URL
// (e.g., Whisper / Amazon Transcribe microservice) or injecting a provider adapter.
// Never returns fabricated transcripts when unconfigured.
const cfg = require("../config");

let customProvider = null;

class SpeechError extends Error {
  constructor(status, message) {
    super(message);
    this.name = "SpeechError";
    this.status = status;
  }
}

async function transcribeViaHttp({ filePath, buffer, mimeType, language }) {
  if (!cfg.speechProviderUrl) {
    throw new SpeechError(503, "SPEECH_PROVIDER_URL is not configured");
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), cfg.speechTimeoutMs);
  try {
    const form = new FormData();
    const blob = new Blob([buffer], { type: mimeType });
    form.append("file", blob, filePath ? require("path").basename(filePath) : "audio.bin");
    form.append("language", language);

    const res = await fetch(cfg.speechProviderUrl, {
      method: "POST",
      headers: cfg.speechProviderKey ? { "x-api-key": cfg.speechProviderKey } : {},
      body: form,
      signal: ctrl.signal,
    });
    if (!res.ok) {
      throw new SpeechError(502, `speech provider returned HTTP ${res.status}`);
    }
    const data = await res.json();
    if (!data || typeof data.transcript !== "string") {
      throw new SpeechError(502, "speech provider returned invalid response shape");
    }
    return { transcript: data.transcript };
  } catch (e) {
    if (e instanceof SpeechError) throw e;
    if (e.name === "AbortError") throw new SpeechError(504, "speech transcription timed out");
    throw new SpeechError(502, `speech transcription failed: ${e.message}`);
  } finally {
    clearTimeout(timer);
  }
}

async function transcribe({ filePath, buffer, mimeType, language }) {
  if (customProvider) {
    return customProvider.transcribe({ filePath, buffer, mimeType, language });
  }
  if (cfg.speechProvider === "custom") {
    return transcribeViaHttp({ filePath, buffer, mimeType, language });
  }
  throw new SpeechError(
    503,
    "Speech transcription provider is not configured (set SPEECH_PROVIDER=custom and SPEECH_PROVIDER_URL)"
  );
}

module.exports = {
  SpeechError,
  transcribe,
  _setProvider(p) { customProvider = p; },
};
