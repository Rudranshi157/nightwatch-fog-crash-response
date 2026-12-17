// Loads responders + fog into DynamoDB. Run once after `sam deploy`:
//   export AWS_REGION=... RESPONDERS_TABLE=... FOG_TABLE=...   (from the stack outputs)
//   npm run seed
process.env.STORAGE = "dynamo";
const repo = require("../src/repo");
const seed = require("../src/seed-data");

(async () => {
  for (const r of seed.responders) await repo.putResponder(r);
  for (const f of seed.fog) await repo.putFog(f);
  console.log(`seeded ${seed.responders.length} responders and ${seed.fog.length} fog segments`);
})().catch((e) => { console.error(e); process.exit(1); });
