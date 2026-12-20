# 🌫️ NightWatch — AI-Powered Highway Fog Crash Response System

> **Turning scattered emergency reports into coordinated highway emergency response.**

NightWatch is an intelligent highway emergency coordination platform designed to improve accident detection and emergency response during dense fog conditions.

It collects reports from accident victims and eyewitnesses, identifies reports belonging to the same incident, generates emergency response recommendations, and helps highway control-room operators coordinate responders through a centralized dashboard.

NightWatch follows a **human-in-the-loop approach**: emergency response actions require operator review and approval rather than being dispatched automatically.

---

## 🚨 Problem Statement

Dense fog on highways significantly reduces visibility and increases the risk of multi-vehicle collisions.

During an accident:
- Multiple people may report the same incident independently.
- Emergency information may be incomplete, duplicated, or inaccurate.
- Control rooms may struggle to understand the actual scale of an accident.
- Responders may receive delayed or fragmented information.
- Changing fog conditions make it difficult to determine safe response distances and speeds.

Traditional emergency reporting systems often lack a unified way to correlate reports and support coordinated decision-making.

## 💡 Our Solution

NightWatch provides a centralized emergency intelligence and coordination platform that:

1. Collects emergency reports from victims and eyewitnesses.
2. Supports quick SOS reporting and detailed eyewitness reporting.
3. Groups multiple reports belonging to the same accident into a unified incident.
4. Extracts important information such as vehicle count, injuries, fire, and trapped victims.
5. Generates response plans using AI-assisted analysis and deterministic fallback logic.
6. Provides fog visibility controls and highway warning-zone information.
7. Recommends suitable emergency responders.
8. Requires operator approval before initiating the notification workflow.
9. Maintains an auditable record of important incident operations.

---

## ✨ Key Features

### 1. Multi-Source Emergency Reporting
- Quick SOS reporting for accident victims.
- Detailed eyewitness reporting.
- Voice-oriented reporting support.
- Support for incomplete reports and unavailable GPS information.
- Report deduplication using client session identifiers.

### 2. Intelligent Incident Clustering
Multiple reports describing the same accident are correlated into a unified incident.

The clustering workflow considers available information such as:
- Geographic proximity.
- Reporting time.
- Highway direction and carriageway.
- Incident descriptions and extracted facts.

The system supports decisions such as:
- `NEW_INCIDENT`
- `MERGE`
- `NOISE`

### 3. AI-Assisted Emergency Intelligence
The separate FastAPI AI service provides incident understanding and response-planning capabilities through dedicated APIs.

- Incident clustering and report analysis.
- Extraction of important emergency facts.
- Incident severity and confidence assessment.
- Response planning recommendations.
- Deterministic fallback behavior when AI services are unavailable.

### 4. Highway Fog Monitoring
- Highway corridor visualization.
- Fog visibility controls.
- Safe-speed recommendations.
- Warning-zone visualization.
- Response planning based on changing visibility conditions.

### 5. Human-in-the-Loop Dispatch
NightWatch does not automatically dispatch emergency responders.

The operator can:
- Review pending incidents.
- Inspect extracted facts and response plans.
- Modify response instructions.
- Approve or reject proposed actions.
- Monitor notification outcomes.

### 6. Emergency Responder Coordination
The platform provides a centralized view of responder availability and supports notification workflows for relevant response channels, including:
- Ambulance services.
- Police.
- Highway toll authorities.
- Nearby drivers, where supported by the citizen application.

### 7. Tamper-Evident Audit Trail
NightWatch maintains an audit history of important system operations.

- Hash-chained audit records.
- Chain verification.
- Detection of modified or corrupted records.
- S3-based external audit anchoring in the AWS deployment architecture.

### 8. Reliable Backend Processing
- Asynchronous report processing.
- SQS FIFO-based processing architecture.
- Dead-letter queue support.
- Request validation.
- Idempotency and duplicate protection.
- Responder reservation and release safeguards.
- Notification failure tracking and retry support.

---

## 🏗️ System Architecture

NightWatch is organized into three major components:

### 1. Frontend Applications
The frontend provides the operator control-room dashboard and citizen-facing reporting experience.

**Responsibilities:**
- Emergency report submission.
- Incident monitoring.
- Highway map and responder visualization.
- Fog-condition controls.
- Operator approval.
- Audit timeline and verification interface.

**Technologies:** React, TypeScript, and Android application technologies.

### 2. Backend Service
The Node.js backend coordinates the complete incident-processing workflow.

**Responsibilities:**
- API request validation.
- Report ingestion and deduplication.
- Incident lifecycle management.
- AI service integration.
- Responder coordination.
- Notification orchestration.
- Audit record management.

**Technologies:** Node.js, Express.js, AWS Lambda, API Gateway, DynamoDB, SQS, S3, and CloudWatch.

### 3. AI Service
A separate Python FastAPI service provides incident analysis and emergency response planning.

**Main endpoints:**
- `POST /cluster` — analyzes incoming reports and determines whether to create, merge, or reject an incident as noise.
- `POST /plan` — generates response-planning recommendations.
- `GET /health` — checks AI service availability.

**Technologies:** Python, FastAPI, and configurable AI/LLM integration with deterministic fallback logic.

---

## 🔄 How NightWatch Works

```text
Citizen / Eyewitness
        |
        v
Emergency Report Submission
        |
        v
Node.js Backend
        |
        v
Report Validation & Deduplication
        |
        v
Asynchronous Processing
        |
        v
AI Service — /cluster
        |
        v
NEW INCIDENT / MERGE / NOISE
        |
        v
Incident Management
        |
        v
AI Service — /plan
        |
        v
Response Plan & Responder Recommendations
        |
        v
PENDING APPROVAL
        |
        v
Operator Reviews & Approves
        |
        v
Notification Workflow
        |
        v
Audit Trail & Incident Monitoring
```

---

## 🛠️ Technology Stack

| Component | Technologies |
|---|---|
| Operator Dashboard | React, TypeScript |
| Backend | Node.js, Express.js |
| AI Service | Python, FastAPI |
| AI Integration | Configurable LLM integration, deterministic fallback |
| Cloud Infrastructure | AWS |
| API Management | Amazon API Gateway |
| Compute | AWS Lambda |
| Database | Amazon DynamoDB |
| Message Processing | Amazon SQS FIFO, DLQ |
| Audit Storage | Amazon S3 |
| Monitoring | Amazon CloudWatch |
| Version Control | Git, GitHub |

---

## 📂 Project Structure

```text
nightwatch-fog-crash-response/
│
├── frontend/
│   ├── src/
│   ├── public/
│   ├── package.json
│   └── README.md
│
├── backend/
│   ├── src/
│   │   ├── middleware/
│   │   ├── repo/
│   │   ├── services/
│   │   ├── app.js
│   │   └── config.js
│   ├── scripts/
│   └── package.json
│
├── ai-service/
│   ├── app/
│   ├── tests/
│   └── requirements.txt
│
├── infra/
│   └── template.yaml
│
└── docs/
```

---

## 🚀 Getting Started

### Prerequisites

Install the following:

- Node.js and npm.
- Python 3.
- Git.
- A code editor such as VS Code or Antigravity.

### 1. Clone the repository

```bash
git clone https://github.com/Rudranshi157/nightwatch-fog-crash-response
cd nightwatch-fog-crash-response
```

### 2. Start the backend

```bash
cd backend
npm install
npm run dev
```

The local backend is expected to run at:

```text
http://localhost:3000
```

### 3. Start the frontend

Open another terminal:

```bash
cd frontend
npm install
npm run dev
```

Open the local URL displayed by Vite, typically:

```text
http://localhost:5173
```

Configure the frontend environment variables according to the provided `.env.example` file.

### 4. Start the AI service

Open another terminal:

```bash
cd ai-service
```

Create a virtual environment:

```bash
python -m venv .venv
```

Activate it on Windows PowerShell:

```powershell
.\.venv\Scripts\Activate.ps1
```

Install the dependencies:

```bash
pip install -r requirements.txt
```

Start the FastAPI application:

```bash
uvicorn app.main:app --host 127.0.0.1 --port 8000
```

Configure the backend's `AI_SERVICE_URL` to point to the running AI service.

> **Note:** Local development may use in-memory storage and simulated notification delivery. Real AWS infrastructure and external notification delivery require their respective configurations and credentials.

---

## 🔐 Security and Reliability

NightWatch incorporates several safeguards:

- API request validation.
- API key-based access controls in the configured backend environment.
- Client-session-based duplicate protection.
- Conditional responder reservation.
- Explicit operator approval.
- Location-consent checks for nearby incident access.
- Notification failure tracking and retry support.
- Hash-chained audit records.
- External audit anchoring in the AWS deployment architecture.

Never commit API keys, AWS credentials, Firebase credentials, or other secrets to GitHub.

---

## 🧪 Testing

The project includes automated tests across its backend, AI service, and frontend/mobile components.

Testing focuses on:
- Report validation.
- Incident creation and merging.
- Duplicate report protection.
- AI integration and fallback behavior.
- Incident approval workflows.
- Responder coordination.
- Audit-chain verification.
- API behavior and error handling.

Run component-specific tests using the commands documented in each component's directory.

---

## 🌍 Vision and Impact

NightWatch aims to improve emergency coordination on fog-affected highways by turning fragmented information into actionable incident intelligence.

By combining multi-source reporting, AI-assisted analysis, deterministic fallback mechanisms, human approval, and auditable workflows, the platform helps control-room operators make better-informed decisions during critical emergencies.

**Our mission: Reduce response confusion. Improve coordination. Help save lives.**

---

## 👥 Team

**Team:** Triorithm

**Project:** NightWatch

**Event:** Winter Hacks — WeMakeDevs × AWS



## 📌 Current Demonstration Notes

The local demonstration showcases the incident-management and operator-approval workflow. Some responder notifications and delivery channels are simulated locally and should not be interpreted as real emergency-service dispatches.

For production deployment, AWS infrastructure, notification integrations, security configuration, and external service credentials must be configured and verified.

---

**Built with the goal of making highway emergency response smarter, faster, and more coordinated.** 🚨
