// Stores the latest audit hash OUTSIDE DynamoDB (S3, versioned bucket) so that someone who can
// rewrite the whole table still cannot also rewrite history in a second place.
const cfg = require("../config");

const mem = new Map();
let s3, cmds;
function client() {
  if (!s3) {
    const m = require("@aws-sdk/client-s3");
    s3 = new m.S3Client({ region: cfg.region });
    cmds = m;
  }
  return { s3, cmds };
}
const key = (id) => `anchors/${id}/latest.json`;

module.exports = {
  async put(incidentId, { seq, entryHash }) {
    const body = { incidentId, seq, entryHash, anchoredAt: new Date().toISOString() };
    if (!cfg.anchorBucket) { mem.set(incidentId, body); return body; }
    const { s3, cmds } = client();
    await s3.send(new cmds.PutObjectCommand({ Bucket: cfg.anchorBucket, Key: key(incidentId), Body: JSON.stringify(body), ContentType: "application/json" }));
    return body;
  },
  async get(incidentId) {
    if (!cfg.anchorBucket) return mem.get(incidentId) || null;
    const { s3, cmds } = client();
    try {
      const r = await s3.send(new cmds.GetObjectCommand({ Bucket: cfg.anchorBucket, Key: key(incidentId) }));
      return JSON.parse(await r.Body.transformToString());
    } catch (e) {
      if (e.name === "NoSuchKey") return null;
      throw e;
    }
  },
  _reset() { mem.clear(); },
};
