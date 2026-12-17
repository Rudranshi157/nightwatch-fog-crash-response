// SHA-256 hash-chained audit ledger.
// entryHash = SHA256(incidentId | seq | timestamp | actorType | actorId | action | payloadSummary | prevHash)
const crypto = require("crypto");
const repo = require("../repo");
const anchor = require("./anchor");
const { ConflictError } = require("../errors");

const GENESIS = "GENESIS";
const sha256 = (s) => crypto.createHash("sha256").update(s).digest("hex");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function computeHash(e) {
  return sha256([e.incidentId, e.seq, e.timestamp, e.actorType, e.actorId, e.action, e.payloadSummary, e.prevHash].join("|"));
}

// Read the last entry, build the next one, conditional-write it. If another writer got the
// same seq first the write fails, so we re-read and try again. The chain can never fork.
async function appendAudit(incidentId, { actorType, actorId, action, reasoning = "", payloadSummary = "" }) {
  for (let attempt = 0; attempt < 10; attempt++) {
    const last = await repo.lastAudit(incidentId);
    const entry = {
      incidentId,
      seq: last ? last.seq + 1 : 1,
      timestamp: new Date().toISOString(),
      actorType, actorId, action, reasoning, payloadSummary,
      prevHash: last ? last.entryHash : GENESIS,
    };
    entry.entryHash = computeHash(entry);
    try {
      await repo.putAudit(entry);
      return entry;
    } catch (e) {
      if (!(e instanceof ConflictError)) throw e;
      await sleep(10 + Math.random() * 30 * (attempt + 1));
    }
  }
  throw new Error(`audit append failed for ${incidentId}`);
}

async function verifyChain(incidentId) {
  const chain = await repo.listAudit(incidentId);
  let prev = GENESIS;
  for (let i = 0; i < chain.length; i++) {
    const e = chain[i];
    if (e.seq !== i + 1 || e.prevHash !== prev || computeHash(e) !== e.entryHash) {
      return { valid: false, firstBrokenSeq: e.seq, entries: chain.length };
    }
    prev = e.entryHash;
  }
  // External anchor: the latest hash was also written outside the table at dispatch time.
  const a = await anchor.get(incidentId);
  let anchorInfo = null;
  if (a) {
    const at = chain.find((e) => e.seq === a.seq);
    const matches = !!at && at.entryHash === a.entryHash;
    anchorInfo = { seq: a.seq, matches };
    if (!matches) return { valid: false, anchorMismatch: true, firstBrokenSeq: a.seq, entries: chain.length, anchor: anchorInfo };
  }
  return { valid: true, entries: chain.length, latestHash: prev, anchor: anchorInfo };
}

module.exports = { appendAudit, verifyChain, computeHash, GENESIS };
