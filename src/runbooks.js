'use strict';

const RUNBOOKS = [
  {
    id: 'RB-DB-POOL',
    title: 'Database connection pool exhaustion',
    tags: ['database', 'timeout', 'payment', 'checkout', 'pool', 'postgres'],
    owner: 'Platform',
    summary: 'Stabilize checkout traffic, identify pool consumers, and roll back the change that increased connection demand.',
    steps: [
      'Freeze non-essential deploys and confirm the affected service and region.',
      'Compare active connections, wait queue, and slow queries against the pre-incident baseline.',
      'Shed retries and non-critical jobs before increasing pool limits.',
      'Roll back the suspected release or disable the feature flag that opened new connection paths.',
      'Verify error rate, p95 latency, and pool waiters for ten minutes before declaring recovery.'
    ],
    rollback: 'Restore the previous release and pool configuration; keep retry shedding enabled until waiters reach zero.',
    guardrails: ['Do not raise pool limits without checking database CPU and max connections.', 'Require incident commander approval for production failover.']
  },
  {
    id: 'RB-AUTH-STORM',
    title: 'Authentication token refresh storm',
    tags: ['auth', 'token', 'rate-limit', 'login', 'session', 'oauth'],
    owner: 'Identity',
    summary: 'Protect the identity provider, add jittered backoff, and isolate the client version causing synchronized refreshes.',
    steps: [
      'Identify the client versions and tenants generating refresh traffic.',
      'Enable token endpoint rate limits with a safe allowance for interactive logins.',
      'Ship or remotely configure exponential backoff with jitter.',
      'Extend token cache lifetime only within the approved security window.',
      'Watch login success, refresh volume, and 429 responses until traffic normalizes.'
    ],
    rollback: 'Remove emergency rate limits gradually while monitoring refresh volume.',
    guardrails: ['Never disable token signature or expiry validation.', 'Require security approval for session lifetime changes.']
  },
  {
    id: 'RB-QUEUE-BACKLOG',
    title: 'Queue backlog and consumer lag',
    tags: ['queue', 'backlog', 'consumer', 'kafka', 'worker', 'dlq'],
    owner: 'Async Platform',
    summary: 'Stop poison-message loops, scale safe consumers, and drain the backlog in priority order.',
    steps: [
      'Check consumer lag by partition, topic, and message age.',
      'Quarantine repeatedly failing messages into the dead-letter queue.',
      'Scale consumers only where downstream capacity and ordering rules allow it.',
      'Pause low-priority producers if customer-facing work is starving.',
      'Track oldest message age and downstream error rate while draining.'
    ],
    rollback: 'Return consumer counts and producer controls to baseline after lag stays below threshold.',
    guardrails: ['Do not replay dead-letter messages without idempotency checks.', 'Preserve ordering for payment and account events.']
  },
  {
    id: 'RB-PAYMENT-WEBHOOK',
    title: 'Payment webhook retry surge',
    tags: ['payment', 'webhook', 'billing', 'checkout', 'retry', 'invoice'],
    owner: 'Payments',
    summary: 'Protect payment state with idempotency, reconcile provider events, and stop duplicate side effects.',
    steps: [
      'Verify webhook signature failures, response codes, and provider retry schedule.',
      'Confirm idempotency keys are enforced before any replay.',
      'Pause non-essential billing jobs that compete for database capacity.',
      'Reconcile provider events against internal payment records.',
      'Resume replay in small batches and monitor duplicate charges or emails.'
    ],
    rollback: 'Stop replay batches and restore the previous webhook handler if reconciliation diverges.',
    guardrails: ['Never replay payment events without idempotency and reconciliation.', 'Require payments approval for manual state changes.']
  },
  {
    id: 'RB-CACHE-COLLAPSE',
    title: 'Cache collapse and origin overload',
    tags: ['cache', 'redis', 'memory', 'timeout', 'database', 'eviction'],
    owner: 'Platform',
    summary: 'Reduce origin pressure with request coalescing, stale reads, and controlled cache warm-up.',
    steps: [
      'Check cache hit ratio, evictions, memory, and hot keys.',
      'Enable stale-while-revalidate for safe read paths.',
      'Coalesce duplicate origin requests and shed non-critical traffic.',
      'Warm critical keys gradually instead of flushing the cache.',
      'Verify origin latency and database load before removing protections.'
    ],
    rollback: 'Disable emergency stale-read rules after hit ratio and origin load normalize.',
    guardrails: ['Do not flush production cache during an overload.', 'Do not serve stale authorization or payment state.']
  },
  {
    id: 'RB-DEPLOY-REGRESSION',
    title: 'Deploy regression and canary rollback',
    tags: ['deploy', 'release', 'canary', 'version', 'error', 'rollback'],
    owner: 'Release Engineering',
    summary: 'Compare canary and baseline cohorts, halt rollout, and roll back when user impact crosses threshold.',
    steps: [
      'Halt the rollout and preserve logs, traces, and feature-flag state.',
      'Compare error rate and latency between canary and baseline cohorts.',
      'Disable the risky feature flag before a full rollback when isolation is possible.',
      'Roll back to the last known good version if impact continues.',
      'Run smoke tests on login, checkout, and the affected workflow.'
    ],
    rollback: 'Restore the last known good release and configuration snapshot.',
    guardrails: ['Do not continue rollout while the root cause is unknown.', 'Record the exact version and flag state before changing either.']
  }
];

function tokenize(text) {
  return String(text).toLowerCase().match(/[a-z0-9]+/g) || [];
}

function retrieveRunbooks(query, limit = 3) {
  const queryTokens = tokenize(query);
  const queryCounts = new Map();
  for (const token of queryTokens) queryCounts.set(token, (queryCounts.get(token) || 0) + 1);

  return RUNBOOKS.map((runbook) => {
    const docTokens = tokenize(`${runbook.title} ${runbook.tags.join(' ')} ${runbook.summary}`);
    const docCounts = new Map();
    for (const token of docTokens) docCounts.set(token, (docCounts.get(token) || 0) + 1);
    let dot = 0;
    let queryNorm = 0;
    let docNorm = 0;
    for (const [token, count] of queryCounts) {
      queryNorm += count * count;
      dot += count * (docCounts.get(token) || 0);
    }
    for (const count of docCounts.values()) docNorm += count * count;
    const cosine = dot / (Math.sqrt(queryNorm || 1) * Math.sqrt(docNorm || 1));
    const tagBoost = runbook.tags.reduce((sum, tag) => sum + (query.toLowerCase().includes(tag) ? 0.08 : 0), 0);
    return { ...runbook, relevance: Number(Math.min(0.99, cosine + tagBoost).toFixed(3)) };
  }).sort((a, b) => b.relevance - a.relevance).slice(0, limit);
}

module.exports = { RUNBOOKS, retrieveRunbooks };
