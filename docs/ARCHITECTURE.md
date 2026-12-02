# AegisOps architecture

## Design goal

Make multi-agent incident response inspectable. A judge or operator should be able to trace every recommendation back to a log line, a retrieved runbook, or a safety rule.

## Request flow

```text
Browser console
  -> POST /api/analyze
  -> Sentinel: parse logs and signals
  -> Correlator: timeline and causal graph
  -> Archivist: TF-IDF runbook retrieval
  -> Strategist: hypotheses, mitigation, rollback
  -> Verifier: evidence and policy checks
  -> Comms: internal and external drafts
  -> Optional model enrichment with structured JSON and fallback
  -> JSON response and exportable report
```

## Reliability choices

- **No required dependencies:** Node.js built-ins only, so the demo runs anywhere Node 20+ is available.
- **Deterministic core:** The same evidence produces the same ranking and plan.
- **Bounded input:** Logs are truncated and request bodies are size-limited.
- **Structured output:** The API returns a versioned JSON schema for UI, export, and evaluation.
- **Model fallback:** Optional model enrichment has a timeout, response validation, and deterministic fallback.
- **Approval gates:** Production-changing steps are labeled before a human can act on them.
- **Evidence links:** Hypotheses carry line-level evidence and a next diagnostic test.
- **Evaluation harness:** Four labeled scenarios check top-hypothesis accuracy through the same engine used by the UI.

## Scaling path

A production version would add authenticated workspaces, streaming log ingestion, OpenTelemetry traces, metrics and deploy webhooks, tenant-specific runbook indexing, persistent incident memory, role-based approvals, and integrations with PagerDuty, Slack, Jira, and status pages. The current module boundaries keep those additions isolated from the agent workflow.
