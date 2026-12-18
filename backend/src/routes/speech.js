const express = require("express");
const fs = require("fs/promises");
const os = require("os");
const path = require("path");
const cfg = require("../config");
const { requireReportSubmitter } = require("../middleware/auth");
const speechProvider = require("../services/speechProvider");

const router = express.Router();

const ALLOWED_AUDIO_MIMES = new Set([
  "audio/mpeg",
  "audio/mp3",
  "audio/mp4",
  "audio/m4a",
  "audio/x-m4a",
  "audio/wav",
  "audio/x-wav",
  "audio/wave",
  "audio/webm",
  "audio/ogg",
  "audio/aac",
  "audio/3gpp",
  "audio/flac",
]);

const EXT_BY_MIME = {
  "audio/mpeg": ".mp3",
  "audio/mp3": ".mp3",
  "audio/mp4": ".m4a",
  "audio/m4a": ".m4a",
  "audio/x-m4a": ".m4a",
  "audio/wav": ".wav",
  "audio/x-wav": ".wav",
  "audio/wave": ".wav",
  "audio/webm": ".webm",
  "audio/ogg": ".ogg",
  "audio/aac": ".aac",
  "audio/3gpp": ".3gp",
  "audio/flac": ".flac",
};

const rawMultipart = express.raw({
  type: (req) => (req.headers["content-type"] || "").toLowerCase().startsWith("multipart/form-data"),
  limit: cfg.speechMaxBytes + 512 * 1024,
});

router.post("/transcribe", requireReportSubmitter, rawMultipart, async (req, res, next) => {
  let tmpDir = null;
  try {
    const contentType = req.headers["content-type"] || "";
    if (!contentType.toLowerCase().startsWith("multipart/form-data")) {
      return res.status(400).json({ error: "Content-Type must be multipart/form-data" });
    }
    if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
      return res.status(400).json({ error: "empty multipart body" });
    }

    let form;
    try {
      const parsedReq = new Request("http://localhost/speech/transcribe", {
        method: "POST",
        headers: { "content-type": contentType },
        body: req.body,
      });
      form = await parsedReq.formData();
    } catch {
      return res.status(400).json({ error: "invalid multipart/form-data payload" });
    }

    const language = form.get("language");
    if (language !== "en" && language !== "hi") {
      return res.status(400).json({ error: "language must be 'en' or 'hi'" });
    }

    const file = form.get("file");
    if (!file || typeof file === "string" || typeof file.arrayBuffer !== "function") {
      return res.status(400).json({ error: "audio file field 'file' is required" });
    }

    if (file.size === 0) {
      return res.status(400).json({ error: "audio file is empty" });
    }
    if (file.size > cfg.speechMaxBytes) {
      return res.status(413).json({ error: `audio file exceeds maximum size of ${cfg.speechMaxBytes} bytes` });
    }

    const baseMime = String(file.type || "").split(";")[0].trim().toLowerCase();
    if (!ALLOWED_AUDIO_MIMES.has(baseMime)) {
      return res.status(400).json({ error: `unsupported audio MIME type: ${baseMime || "unknown"}` });
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "nw-speech-"));
    const ext = EXT_BY_MIME[baseMime] || ".bin";
    const tmpFile = path.join(tmpDir, `upload${ext}`);
    await fs.writeFile(tmpFile, buffer);

    let result;
    try {
      result = await speechProvider.transcribe({
        filePath: tmpFile,
        buffer,
        mimeType: baseMime,
        language,
      });
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true }).catch((err) => console.error("tmp cleanup failed", err));
      tmpDir = null;
    }

    res.status(200).json({ transcript: result.transcript });
  } catch (e) {
    if (e instanceof speechProvider.SpeechError) {
      return res.status(e.status).json({ error: e.message });
    }
    if (e && e.type === "entity.too.large") {
      return res.status(413).json({ error: `audio file exceeds maximum size of ${cfg.speechMaxBytes} bytes` });
    }
    next(e);
  } finally {
    if (tmpDir) {
      await fs.rm(tmpDir, { recursive: true, force: true }).catch((err) => console.error("tmp cleanup failed", err));
    }
  }
});

module.exports = router;
