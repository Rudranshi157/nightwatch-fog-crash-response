// Smoke test against a running API (local or deployed):
//   BASE=https://xxxx.execute-api.ap-south-1.amazonaws.com/prod OPERATOR_KEY=... SIMULATOR_KEY=... npm run burst
// Sends 8 noisy reports at KM 42 + 1 far away, waits for the plan, then double-clicks Approve.
const BASE = process.env.BASE || "http://localhost:3000";
const OP = process.env.OPERATOR_KEY || "operator-key";
const SIM = process.env.SIMULATOR_KEY || "simulator-key";
const kmLat = (km) => 28.6 + (km - 38) * 0.009;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const call = async (method, path, key, body) => {
  const r = await fetch(BASE + path, { method, headers: { "content-type": "application/json", "x-api-key": key }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, body: await r.json().catch(() => ({})) };
};

(async () => {
  const texts = ["gaadi mein aag lag gayi, bada accident", "3 cars pileup, fog very dense", "truck and car collided, someone trapped", "gadi phans gayi, injured people", "big crash near toll, fire visible", "multiple vehicles crashed, help", "accident ho gaya, ghayal log", "pileup, cannot see anything"];
  for (let i = 0; i < texts.length; i++) {
    const r = await call("POST", "/reports", SIM, { text: texts[i], lat: kmLat(42) + i * 0.0003, lon: 77.2, kmMarker: 42, direction: "UP", source: i === 5 ? "TOLL_SENSOR" : "CALLER", reporterId: `sim-${i}` });
    if (r.status !== 202) throw new Error(`report ${i} -> ${r.status} ${JSON.stringify(r.body)}`);
  }
  await call("POST", "/reports", SIM, { text: "small accident here", lat: kmLat(56), lon: 77.2, kmMarker: 56, direction: "UP", source: "CALLER" });
  console.log("sent 9 reports, waiting for the worker...");

  let main;
  for (let i = 0; i < 40; i++) {
    await sleep(1500);
    const list = (await call("GET", "/incidents", OP)).body;
    main = Array.isArray(list) && list.find((x) => x.reportCount >= 8 && x.planReady);
    if (main) break;
  }
  if (!main) throw new Error("no merged incident with a plan after 60 s (check CloudWatch logs for the worker)");
  const all = (await call("GET", "/incidents", OP)).body;
  console.log(`incidents: ${all.length} (expect 2). main: ${main.incidentId} ${main.severity} ${main.confidenceLevel} zone KM ${main.upstreamWarningZone.startKm}-${main.upstreamWarningZone.endKm}`);

  const [a, b] = await Promise.all([1, 2].map(() => call("POST", `/incidents/${main.incidentId}/approve`, OP, { operatorId: "op1" })));
  console.log(`double click -> ${[a.status, b.status].sort().join(" + ")} (expect 200 + 409)`);
  const v = await call("GET", `/incidents/${main.incidentId}/audit/verify`, OP);
  console.log("audit verify:", JSON.stringify(v.body));
})().catch((e) => { console.error("FAILED:", e.message); process.exit(1); });
