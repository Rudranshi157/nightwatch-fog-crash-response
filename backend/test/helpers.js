const http = require("http");
const app = require("../src/app");
const repo = require("../src/repo");
const queue = require("../src/queue");
const alerts = require("../src/services/alerts");
const anchor = require("../src/services/anchor");

const OP = "operator-key", SIM = "simulator-key";
const kmLat = (km) => 28.6 + (km - 38) * 0.009;
let server, base;

async function start() {
  server = http.createServer(app);
  await new Promise((r) => server.listen(0, r));
  base = `http://127.0.0.1:${server.address().port}`;
}
const stop = () => new Promise((r) => server.close(r));
function resetAll() { repo.reset(); anchor._reset(); alerts._sent.length = 0; }

async function call(method, path, key, body) {
  const r = await fetch(base + path, { method, headers: { "content-type": "application/json", ...(key ? { "x-api-key": key } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, body: await r.json().catch(() => ({})) };
}
async function submit(report, key = SIM) {
  const r = await call("POST", "/reports", key, report);
  await queue.drain();
  return r;
}
const crash = (i, over = {}) => ({ text: "3 cars pileup, aag lag gayi", lat: kmLat(42) + i * 0.0003, lon: 77.2, kmMarker: 42, direction: "UP", source: "CALLER", reporterId: `r${i}`, ...over });

module.exports = { start, stop, resetAll, call, submit, crash, kmLat, OP, SIM, repo, alerts, anchor };
