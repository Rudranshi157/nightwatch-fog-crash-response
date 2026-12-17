# NightWatch

```
nightwatch/
  backend/   Node.js API + SQS worker (this is Member A)
  infra/     template.yaml (AWS SAM)
  docs/      contract JSON + API notes for B, C and the dashboard
```

## Run locally (no AWS)

```bash
cd backend && npm install
npm test            # 15 tests
npm run dev         # http://localhost:3000   keys: operator-key / simulator-key
npm run burst       # in a second terminal: 8 reports + 1 far, then double-click approve
```

With no `AI_SERVICE_URL` the backend uses its built-in rule-based logic. Set it to B's and C's FastAPI base URL to use the real services (they fall back automatically if the service is down or returns bad JSON).

## Deploy (Dec 17)

Prerequisites: AWS CLI configured, SAM CLI, Node 22. Pick the region where Bedrock and SNS SMS are available.

```bash
cd nightwatch
sam build -t infra/template.yaml
sam deploy --guided -t infra/template.yaml
#   Stack name: nightwatch
#   Parameters: OperatorApiKey, SimulatorApiKey (20+ random chars each),
#               AiServiceUrl (empty for now), AlertEmail (your email), CorsOrigin (* for now)
#   Answer y to "allow IAM role creation"; ok to save to samconfig.toml (it is git-ignored)
```

Then, using the stack outputs:

```bash
# 1. seed responders + fog
cd backend
export AWS_REGION=<region> RESPONDERS_TABLE=<out> FOG_TABLE=<out>
npm run seed

# 2. confirm the email subscription (click the link AWS emails you, once per topic)

# 3. smoke test the deployed API
BASE=<ApiUrl> OPERATOR_KEY=... SIMULATOR_KEY=... npm run burst
```

Expected burst output: `incidents: 2`, `double click -> 200 + 409`, `audit verify: {"valid":true,...}`.

### SMS and webhook fallback (subscribe to the same topics)

```bash
aws sns subscribe --topic-arn <TollTopicArn> --protocol sms --notification-endpoint +91XXXXXXXXXX
aws sns subscribe --topic-arn <TollTopicArn> --protocol https --notification-endpoint https://your-status-page/hook
```
New AWS accounts start in the SNS SMS sandbox: verify your team's numbers first (SNS console > Text messaging). India also requires sender registration (DLT). Email works with none of that.

### Connecting the other pieces
- **Member B / C:** once their FastAPI is deployed, `sam deploy` again with `AiServiceUrl=<their URL>`.
- **Amplify dashboard:** point it at `ApiUrl`, send the operator key, then redeploy with `CorsOrigin=<amplify url>`.
- **Simulator:** `POST <ApiUrl>/reports` with header `x-api-key: <simulator key>`.

## Demo: tampered audit row

Edit one row using your own admin credentials (the Lambda role cannot do this):

```bash
aws dynamodb update-item --table-name <AuditTable> \
  --key '{"incidentId":{"S":"INC-2026-101"},"seqKey":{"S":"000002"}}' \
  --update-expression "SET payloadSummary = :x" --expression-attribute-values '{":x":{"S":"EDITED"}}'
```
Then `GET /incidents/INC-2026-101/audit/verify` returns `valid: false` with `firstBrokenSeq: 2`.

## Guarantees and where they come from

| Guarantee | Mechanism |
|---|---|
| Approve sends alerts once, even on double click | DynamoDB `UpdateItem` with `ConditionExpression status = PENDING_APPROVAL` |
| Reports are processed in order, one at a time | SQS FIFO, single message group, worker Lambda |
| No lost update on an incident | Version number checked on every write, retry on conflict |
| Audit chain cannot fork | Zero-padded seq as sort key + `attribute_not_exists`, retry on conflict |
| Audit table cannot be edited by the app | IAM: `PutItem` + `Query` only |
| Deleting or rewriting the tail is detected | Latest hash also written to a versioned S3 bucket at dispatch |
| AI outage does not stop dispatch | Zod validation + 8 s timeout + rule-based fallback, flagged as `aiFallback` |
| Burst of 300 reports does not time out | `POST /reports` only saves and enqueues (202) |
| Failed alerts are not silently lost | Per-topic results stored, `ALERT_FAILED` audited, `/resend-alerts` retries only failures |
| Flood protection | API Gateway usage plan (50 req/s, burst 100, 50k/day) |

## Known limits (say these to judges before they ask)
- `operatorId` is self-declared: the API key proves the caller is *an* operator, not *which* one. Real use needs Cognito or SSO.
- The anchor protects against someone with DynamoDB access only. Someone who controls both DynamoDB and S3 could rewrite both.
- API keys live in Lambda environment variables (set as NoEcho parameters). Fine for a hackathon; use Secrets Manager in production.
- One highway, one FIFO message group. Several highways would use one group per highway.
- Voice SOS is not built: `source: "VOICE"` is accepted, but audio capture and transcription (Amazon Transcribe) are a separate module.

## Connect the Amplify Dashboard to the Deployed API

1. Deploy the backend SAM stack above and note the `ApiUrl` output and your `OperatorApiKey`.
2. In **AWS Amplify Hosting**, connect this repository (Amplify will use [amplify.yml](./amplify.yml) with `appRoot: frontend`) and set these environment variables before building:
   - `VITE_API_URL` = `<ApiUrl>`
   - `VITE_OPERATOR_KEY` = `<OperatorApiKey>`
   - `VITE_USE_MOCK` = `false`
3. Deploy the Amplify app and copy its hosted URL (for example `https://main.d1234567890.amplifyapp.com`).
4. **Important (CORS):** Redeploy the backend SAM stack with `CorsOrigin` set to your exact Amplify URL so browser requests from the dashboard are allowed:
   ```bash
   sam deploy -t infra/template.yaml --parameter-overrides CorsOrigin=https://main.d1234567890.amplifyapp.com ...
   ```
