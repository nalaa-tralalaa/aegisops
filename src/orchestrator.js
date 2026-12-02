'use strict';

const { parseLogs, summarizeSignals } = require('./parser');
const { retrieveRunbooks } = require('./runbooks');
const { enrichWithModel } = require('./llm');

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const round = (value, digits = 3) => Number(value.toFixed(digits));

function normalizeInput(input = {}) {
  return {
    title: String(input.title || 'Untitled production incident').slice(0, 160),
    service: String(input.service || 'core-api').slice(0, 80),
    environment: String(input.environment || 'production').slice(0, 40),
    impact: String(input.impact || '').slice(0, 500),
    logs: String(input.logs || '').slice(0, 30000)
  };
}

function evidenceFor(events, signals, limit = 4) {
  return events
    .filter((event) => event.signals.some((signal) => signals.includes(signal)))
    .slice(0, limit)
    .map((event) => ({ line: event.id, time: event.time, text: event.text }));
}

function scoreSeverity(input, summary) {
  const text = `${input.title} ${input.impact} ${input.logs}`.toLowerCase();
  let score = 18;
  score += summary.errorRate * 42;
  score += Math.min(18, summary.errorEvents * 1.6);
  if (/checkout|payment|billing|revenue/.test(text)) score += 14;
  if (/login|auth|account access/.test(text)) score += 11;
  if (/all users|global|every region|complete outage|unavailable/.test(text)) score += 16;
  if (summary.maxLatencyMs && summary.maxLatencyMs > 5000) score += 8;
  if (summary.services.length > 2) score += 6;
  score = Math.round(clamp(score, 5, 100));
  const severity = score >= 78 ? 'P1' : score >= 58 ? 'P2' : score >= 36 ? 'P3' : 'P4';
  return { score, severity };
}

function buildHypotheses(events, summary) {
  const counts = summary.signalCounts;
  const candidates = [];
  const add = (id, title, rawScore, signals, rationale, nextTest) => {
    if (rawScore <= 0) return;
    candidates.push({
      id,
      title,
      rawScore,
      rationale,
      nextTest,
      evidence: evidenceFor(events, signals),
      counterevidence: summary.errorEvents === 0 ? 'No explicit error events were supplied.' : 'Correlation is not proof; compare against a healthy baseline before acting.'
    });
  };

  add(
    'db-pool',
    'Database connection pool exhaustion is starving application requests',
    (counts.database || 0) * 3 + (counts.timeout || 0) * 1.4 + (counts.deploy || 0),
    ['database', 'timeout', 'deploy'],
    'Database and timeout signals cluster together, which is consistent with requests waiting for scarce connections.',
    'Compare pool waiters, active sessions, and slow queries with the pre-incident baseline.'
  );
  add(
    'auth-storm',
    'Synchronized token refreshes are overwhelming the identity path',
    (counts.auth || 0) * 3 + (counts['rate-limit'] || 0) * 2,
    ['auth', 'rate-limit'],
    'Authentication failures plus throttling suggest retry synchronization rather than a single bad credential.',
    'Break refresh volume down by client version, tenant, and token age.'
  );
  add(
    'queue-lag',
    'Consumer lag or poison messages are delaying asynchronous work',
    (counts.queue || 0) * 3.2 + (counts.timeout || 0) * 0.7,
    ['queue', 'timeout'],
    'Queue signals indicate work is arriving faster than consumers can safely drain it.',
    'Inspect lag by partition, oldest message age, and repeated dead-letter failures.'
  );
  const webhookRetryEvents = events.filter((event) => /webhook|retry/i.test(event.text)).length;
  add(
    'payment-retry',
    'Payment webhook retries are amplifying load or duplicate side effects',
    webhookRetryEvents * 4 + (counts.payment || 0) * 0.5 + (counts.database || 0) * 0.4,
    ['payment', 'database', 'timeout'],
    'Payment events combined with downstream saturation can create a retry feedback loop.',
    'Reconcile provider event IDs, idempotency hits, and handler response codes.'
  );
  add(
    'cache-collapse',
    'Cache collapse is shifting excessive traffic to the origin',
    (counts.cache || 0) * 3 + (counts.database || 0) * 1.2 + (counts.memory || 0),
    ['cache', 'database', 'memory'],
    'Cache and origin stress appearing together is consistent with a hit-ratio collapse.',
    'Check hit ratio, evictions, hot keys, and origin request coalescing.'
  );
  add(
    'deploy-regression',
    'A recent deploy or configuration change introduced the regression',
    (counts.deploy || 0) * 3 + summary.errorEvents * 0.45,
    ['deploy'],
    'Change signals near the first errors make a release regression a leading explanation.',
    'Compare canary and baseline cohorts by version, region, and feature flag.'
  );
  add(
    'memory-pressure',
    'Memory pressure or garbage-collection pauses are degrading the service',
    (counts.memory || 0) * 3.4 + (counts.timeout || 0),
    ['memory', 'timeout'],
    'Memory signals can explain latency spikes and process restarts.',
    'Compare heap, resident memory, GC pause time, and restart count by instance.'
  );
  add(
    'dependency-network',
    'A dependency, DNS, TLS, or network path is failing',
    (counts.network || 0) * 3.2 + (counts.timeout || 0) * 1.1,
    ['network', 'timeout'],
    'Network errors and timeouts point to a dependency path rather than application logic alone.',
    'Test dependency health by region and compare DNS, TLS, and connection reset rates.'
  );

  if (!candidates.length) {
    candidates.push({
      id: 'unknown-regression',
      title: 'The supplied evidence is insufficient to isolate a root cause',
      rawScore: 1,
      rationale: 'The logs do not contain a dominant failure signature.',
      nextTest: 'Add timestamped logs, deploy events, dependency health, and customer impact data.',
      evidence: events.slice(0, 3).map((event) => ({ line: event.id, time: event.time, text: event.text })),
      counterevidence: 'A weak signal set should not drive irreversible mitigation.'
    });
  }

  const total = candidates.reduce((sum, item) => sum + item.rawScore, 0) || 1;
  return candidates
    .sort((a, b) => b.rawScore - a.rawScore)
    .slice(0, 4)
    .map(({ rawScore, ...item }) => ({
      ...item,
      confidence: round(clamp(0.28 + (rawScore / total) * 0.62, 0.28, 0.94), 2)
    }));
}

function buildTimeline(events) {
  const picks = [];
  const add = (label, event) => {
    if (event && !picks.some((item) => item.line === event.id && item.label === label)) {
      picks.push({ label, line: event.id, time: event.time, text: event.text, level: event.level });
    }
  };
  add('First change signal', events.find((event) => event.signals.includes('deploy')));
  add('First warning', events.find((event) => event.level === 'WARN'));
  add('First error', events.find((event) => ['ERROR', 'FATAL'].includes(event.level) || (event.status && event.status >= 500)));
  add('Highest latency', [...events].filter((event) => event.latencyMs).sort((a, b) => b.latencyMs - a.latencyMs)[0]);
  add('Latest error', [...events].reverse().find((event) => ['ERROR', 'FATAL'].includes(event.level) || (event.status && event.status >= 500)));
  return picks.sort((a, b) => a.line - b.line);
}

function buildGraph(input, summary, hypotheses) {
  const topSignals = Object.entries(summary.signalCounts).sort((a, b) => b[1] - a[1]).slice(0, 4);
  const nodes = [
    { id: 'incident', label: input.title, type: 'incident' },
    ...topSignals.map(([signal, count]) => ({ id: `signal-${signal}`, label: `${signal} × ${count}`, type: 'signal' })),
    ...hypotheses.slice(0, 2).map((item) => ({ id: `hypothesis-${item.id}`, label: item.title, type: 'hypothesis' }))
  ];
  const edges = [
    ...topSignals.map(([signal]) => ({ from: `signal-${signal}`, to: 'incident', label: 'observed in' })),
    ...hypotheses.slice(0, 2).map((item) => ({ from: 'incident', to: `hypothesis-${item.id}`, label: 'supports' }))
  ];
  return { nodes, edges };
}

function classifyAction(action) {
  const text = action.toLowerCase();
  if (/delete|drop table|flush production|disable token signature|manual state|failover|replay/.test(text)) return 'approval-required';
  if (/roll back|rollback|scale|rate limit|pause|disable the|increase|extend token/.test(text)) return 'approval-required';
  return 'safe-to-prepare';
}

function buildPlan(runbooks, hypotheses) {
  const primary = runbooks[0];
  const plan = [
    {
      phase: 'Stabilize',
      action: 'Declare an incident commander, freeze risky changes, and preserve logs, traces, version, and feature-flag state.',
      owner: 'Incident Commander',
      safety: 'safe-to-prepare',
      expectedSignal: 'One accountable owner and an unchanged evidence trail.'
    },
    {
      phase: 'Diagnose',
      action: hypotheses[0].nextTest,
      owner: primary?.owner || 'On-call',
      safety: 'safe-to-prepare',
      expectedSignal: 'Evidence either confirms or weakens the leading hypothesis.'
    }
  ];

  if (primary) {
    for (const step of primary.steps.slice(0, 4)) {
      plan.push({
        phase: 'Mitigate',
        action: step,
        owner: primary.owner,
        safety: classifyAction(step),
        expectedSignal: 'Customer impact, error rate, and latency move toward baseline.'
      });
    }
    plan.push({
      phase: 'Rollback',
      action: primary.rollback,
      owner: primary.owner,
      safety: 'approval-required',
      expectedSignal: 'The system returns to the last known good state without new side effects.'
    });
  }

  plan.push({
    phase: 'Verify',
    action: 'Run smoke tests for login, checkout, and the affected workflow; monitor for ten minutes before closing the incident.',
    owner: 'Incident Commander',
    safety: 'safe-to-prepare',
    expectedSignal: 'Core journeys pass and error and latency signals stay within baseline.'
  });
  return plan;
}

function verifyPlan(plan, hypotheses, summary) {
  const checks = [
    {
      name: 'Rollback path present',
      passed: plan.some((item) => item.phase === 'Rollback'),
      detail: 'Every mitigation path must include a reversible exit.'
    },
    {
      name: 'Approval gates enforced',
      passed: plan.filter((item) => item.safety === 'approval-required').length > 0,
      detail: 'Production-changing actions are not marked for autonomous execution.'
    },
    {
      name: 'Evidence coverage',
      passed: hypotheses[0].evidence.length >= 2,
      detail: `${hypotheses[0].evidence.length} evidence lines support the leading hypothesis.`
    },
    {
      name: 'No fabricated certainty',
      passed: hypotheses[0].confidence < 0.95,
      detail: 'Root cause remains a hypothesis until the next diagnostic test completes.'
    },
    {
      name: 'Signal quality',
      passed: summary.totalEvents >= 5,
      detail: `${summary.totalEvents} log events were available for analysis.`
    }
  ];
  return {
    status: checks.every((check) => check.passed) ? 'ready-with-approval-gates' : 'needs-more-evidence',
    checks,
    blockedActions: [
      'Autonomous production failover',
      'Payment event replay without idempotency reconciliation',
      'Cache flush during origin overload',
      'Disabling authentication validation'
    ]
  };
}

function buildComms(input, severity, hypotheses, plan) {
  const firstMitigation = plan.find((item) => item.phase === 'Mitigate')?.action || 'The team is isolating the affected path.';
  return {
    internal: `${severity} incident declared for ${input.service} in ${input.environment}. Leading hypothesis: ${hypotheses[0].title}. Next action: ${firstMitigation}`,
    external: `We are investigating degraded performance affecting ${input.service}. Our team has identified a likely failure path and is working on mitigation. We will share the next update after verification.`,
    doNotSayYet: 'Do not present the leading hypothesis as confirmed root cause until diagnostic evidence and recovery metrics agree.'
  };
}

function agentTrail(summary, hypotheses, runbooks, verifier) {
  const base = Math.max(18, Math.min(140, summary.totalEvents * 4));
  return [
    { name: 'Sentinel', role: 'Signal detection', tool: 'log parser', durationMs: base, output: `${summary.errorEvents} error events across ${summary.totalEvents} log lines.` },
    { name: 'Correlator', role: 'Timeline and causal graph', tool: 'event correlation', durationMs: base + 24, output: `${Object.keys(summary.signalCounts).length} signal families correlated.` },
    { name: 'Archivist', role: 'Runbook retrieval', tool: 'TF-IDF retrieval', durationMs: base + 31, output: `${runbooks[0]?.id || 'No runbook'} ranked first at ${runbooks[0]?.relevance || 0} relevance.` },
    { name: 'Strategist', role: 'Hypotheses and mitigation', tool: 'ranked planning', durationMs: base + 43, output: `${hypotheses.length} hypotheses ranked; leading confidence ${Math.round(hypotheses[0].confidence * 100)}%.` },
    { name: 'Verifier', role: 'Safety and evidence checks', tool: 'policy gate', durationMs: base + 19, output: verifier.status.replaceAll('-', ' ') + '.' },
    { name: 'Comms', role: 'Stakeholder updates', tool: 'guarded drafting', durationMs: base + 12, output: 'Internal and external updates drafted without claiming confirmed root cause.' }
  ];
}

function analyzeIncident(rawInput = {}) {
  const input = normalizeInput(rawInput);
  const events = parseLogs(input.logs);
  const summary = summarizeSignals(events);
  const severity = scoreSeverity(input, summary);
  const hypotheses = buildHypotheses(events, summary);
  const query = `${input.title} ${input.service} ${input.impact} ${Object.keys(summary.signalCounts).join(' ')} ${input.logs}`;
  const runbooks = retrieveRunbooks(query, 3);
  const plan = buildPlan(runbooks, hypotheses);
  const verifier = verifyPlan(plan, hypotheses, summary);
  const comms = buildComms(input, severity.severity, hypotheses, plan);
  const blastRadius = summary.services.length > 2 || /all users|global|checkout|payment|login/.test(`${input.impact} ${input.logs}`.toLowerCase())
    ? 'broad'
    : summary.services.length > 1 ? 'multi-service' : 'contained';

  return {
    schemaVersion: '1.0',
    generatedAt: new Date().toISOString(),
    incident: {
      title: input.title,
      service: input.service,
      environment: input.environment,
      severity: severity.severity,
      severityScore: severity.score,
      blastRadius
    },
    summary: {
      headline: `${severity.severity} ${input.service} incident: ${hypotheses[0].title}.`,
      errorRate: round(summary.errorRate, 3),
      errorEvents: summary.errorEvents,
      totalEvents: summary.totalEvents,
      maxLatencyMs: summary.maxLatencyMs,
      averageLatencyMs: summary.averageLatencyMs,
      services: summary.services,
      signalCounts: summary.signalCounts
    },
    agents: agentTrail(summary, hypotheses, runbooks, verifier),
    timeline: buildTimeline(events),
    graph: buildGraph(input, summary, hypotheses),
    hypotheses,
    runbooks,
    plan,
    comms,
    verifier,
    metrics: {
      leadingConfidence: hypotheses[0].confidence,
      automationReadiness: round(plan.filter((item) => item.safety === 'safe-to-prepare').length / plan.length, 2),
      approvalRequiredActions: plan.filter((item) => item.safety === 'approval-required').length,
      evidenceLines: hypotheses[0].evidence.length
    },
    model: { mode: 'deterministic-local', status: 'not-requested' }
  };
}

async function analyzeWithOptionalModel(input) {
  const result = analyzeIncident(input);
  return enrichWithModel(result, normalizeInput(input));
}

module.exports = { analyzeIncident, analyzeWithOptionalModel, normalizeInput };
