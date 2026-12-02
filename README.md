# AegisOps

**Multi-agent incident command for autonomous SaaS teams.**

AegisOps turns raw logs, deploy events, and customer-impact notes into an evidence-ranked incident plan. Six specialized agents parse signals, correlate the timeline, retrieve runbooks, rank root-cause hypotheses, enforce safety gates, and draft stakeholder updates.

Built during the Zyrelyx Global AI Hackathon sprint, December 1–7, 2026.

![AegisOps command center](assets/screenshot-01-command-center.png)

## Why it exists

During an incident, responders lose time jumping between logs, dashboards, runbooks, chat threads, and status pages. Generic chatbots can summarize text, but they often hide uncertainty, invent root causes, and recommend production actions without approval gates.

AegisOps takes the opposite approach:

- Every hypothesis links back to evidence lines.
- Confidence is ranked and capped below certainty.
- Runbook retrieval is transparent and inspectable.
- Production-changing actions require approval.
- Rollback and verification are mandatory parts of the plan.
- The deterministic local engine works without an API key.
- An optional OpenAI-compatible model can enrich the executive summary, with automatic fallback.

## Agent team

1. **Sentinel** parses timestamps, levels, HTTP status, latency, services, and failure signatures.
2. **Correlator** builds the evidence timeline and causal signal graph.
3. **Archivist** retrieves runbooks using TF-IDF relevance.
4. **Strategist** ranks hypotheses and creates phased mitigation and rollback steps.
5. **Verifier** checks evidence coverage, approval gates, and blocked autonomous actions.
6. **Comms** drafts internal and external updates without overstating root cause.

## Run locally

Requirements: Node.js 20 or newer. There are no npm dependencies.

```bash
cd aegisops
npm start
```

Open `http://localhost:4173`.

Run tests and the labeled evaluation harness:

```bash
npm test
npm run eval
```

## Static demo (GitHub Pages)

The deterministic engine is pure JavaScript, so the whole console also runs
client-side with no server and no API key. Build the static demo into `dist/`:

```bash
npm run build:static
```

Serve `dist/` with any static host. This repository ships a GitHub Actions
workflow (`.github/workflows/pages.yml`) that tests, builds, and deploys it to
GitHub Pages on every push to `main`; enable it once under
**Settings → Pages → Source: GitHub Actions**. In static mode incident data
never leaves the browser.

A `render.yaml` blueprint is included as a fallback for hosting the Node
server (JSON API plus optional model enrichment) on Render's free tier.

## API

- `GET /api/health`
- `GET /api/scenarios`
- `GET /api/runbooks`
- `GET /api/eval`
- `POST /api/analyze`

Example:

```bash
curl -X POST http://localhost:4173/api/analyze \
  -H 'content-type: application/json' \
  -d '{
    "title": "Checkout failures after release 4.8.2",
    "service": "checkout-api",
    "environment": "production",
    "impact": "Customers cannot complete payment checkout.",
    "logs": "09:44 ERROR service=checkout-api status=503 database pool exhausted timeout latency=5200ms"
  }'
```

## Optional model enrichment

The local engine is the source of truth. If these environment variables are set, AegisOps asks an OpenAI-compatible model for an executive summary, missing-evidence list, and challenge questions. Invalid or slow model responses fall back to the deterministic result.

```bash
LLM_API_KEY=...
LLM_BASE_URL=https://provider.example/v1
LLM_MODEL=model-name
npm start
```

Incident data is sent to the configured model endpoint only when all three variables are present.

## Safety model

AegisOps is decision support, not an unsupervised production operator. It blocks or approval-gates actions such as production failover, payment replay without idempotency reconciliation, cache flushing during overload, and disabling authentication validation.

## Project structure

```text
aegisops/
  public/          Browser console
  src/parser.js    Log and signal extraction
  src/runbooks.js  Runbook library and TF-IDF retrieval
  src/orchestrator.js
                   Six-agent workflow, planning, verification, comms
  src/llm.js       Optional structured model enrichment with fallback
  src/scenarios.js Labeled demo and evaluation scenarios
  src/eval.js      Evaluation harness
  test/            Node test suite
  docs/            Architecture notes
  scripts/         Static demo builder for GitHub Pages
  assets/          Screenshots
```

## Disclosure

All application code, agent logic, interface, scenarios, runbooks, and documentation in this repository were created during the December 1–7, 2026 sprint window. The project uses only Node.js built-in modules and browser platform APIs. No third-party code or paid service is required. The optional model integration uses a standard OpenAI-compatible HTTP interface when an operator supplies their own endpoint and credentials.

## Limitations

- The local hypothesis engine is rule and evidence based; it does not replace traces, metrics, or human incident command.
- Runbooks are a curated starter library and should be adapted to each organization.
- AegisOps prepares and verifies actions; it does not execute production changes.
