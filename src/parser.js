'use strict';

const LEVEL_RE = /\b(FATAL|ERROR|WARN(?:ING)?|INFO|DEBUG)\b/i;
const TIME_RE = /\b(?:\d{4}-\d{2}-\d{2}[T ])?(\d{2}:\d{2}(?::\d{2})?)\b/;
const STATUS_RE = /\b(?:status|http|code)[=:\s]+([1-5]\d{2})\b|\b([1-5]\d{2})\b(?=\s+(?:error|response|request|POST|GET|PUT|PATCH|DELETE))/i;
const LATENCY_RE = /\b(?:latency|duration|elapsed|p95|p99)[=:\s]+(\d+(?:\.\d+)?)\s*(ms|s)\b/i;
const SERVICE_RE = /\b(?:service|svc|component)[=:\s]+([a-z0-9._-]+)/i;

const SIGNAL_PATTERNS = [
  ['database', /\b(database|postgres|mysql|sql|connection pool|pool exhausted|deadlock|replica lag)\b/i],
  ['timeout', /\b(timeout|timed out|deadline exceeded|gateway timeout)\b/i],
  ['queue', /\b(queue|backlog|consumer lag|kafka|rabbitmq|sqs|dead letter|dlq)\b/i],
  ['auth', /\b(auth|oauth|token|session|login|permission denied|unauthorized|forbidden)\b/i],
  ['payment', /\b(payment|checkout|billing|invoice|webhook|charge|refund)\b/i],
  ['deploy', /\b(deploy|deployment|release|rollout|canary|version|build)\b/i],
  ['memory', /\b(memory|oom|out of memory|heap|gc pause)\b/i],
  ['network', /\b(dns|connection refused|connection reset|network|tls|certificate)\b/i],
  ['rate-limit', /\b(rate limit|throttl|429|too many requests|quota)\b/i],
  ['cache', /\b(cache|redis|memcached|cache miss|eviction)\b/i]
];

function parseLogs(raw = '') {
  const lines = String(raw).split(/\r?\n/).map((text) => text.trim()).filter(Boolean);
  return lines.map((text, index) => {
    const levelMatch = text.match(LEVEL_RE);
    const timeMatch = text.match(TIME_RE);
    const statusMatch = text.match(STATUS_RE);
    const latencyMatch = text.match(LATENCY_RE);
    const serviceMatch = text.match(SERVICE_RE);
    const signals = SIGNAL_PATTERNS.filter(([, pattern]) => pattern.test(text)).map(([name]) => name);
    const status = statusMatch ? Number(statusMatch[1] || statusMatch[2]) : null;
    const latencyMs = latencyMatch
      ? Number(latencyMatch[1]) * (latencyMatch[2].toLowerCase() === 's' ? 1000 : 1)
      : null;

    return {
      id: index + 1,
      text,
      time: timeMatch ? timeMatch[1] : null,
      level: levelMatch ? levelMatch[1].toUpperCase().replace('WARNING', 'WARN') : 'INFO',
      status,
      latencyMs,
      service: serviceMatch ? serviceMatch[1].toLowerCase() : null,
      signals
    };
  });
}

function summarizeSignals(events) {
  const counts = {};
  for (const event of events) {
    for (const signal of event.signals) counts[signal] = (counts[signal] || 0) + 1;
  }
  const errors = events.filter((event) => ['ERROR', 'FATAL'].includes(event.level) || (event.status && event.status >= 500));
  const warnings = events.filter((event) => event.level === 'WARN');
  const latencies = events.map((event) => event.latencyMs).filter(Number.isFinite);
  const services = [...new Set(events.map((event) => event.service).filter(Boolean))];

  return {
    totalEvents: events.length,
    errorEvents: errors.length,
    warningEvents: warnings.length,
    errorRate: events.length ? errors.length / events.length : 0,
    maxLatencyMs: latencies.length ? Math.max(...latencies) : null,
    averageLatencyMs: latencies.length
      ? Math.round(latencies.reduce((sum, value) => sum + value, 0) / latencies.length)
      : null,
    services,
    signalCounts: counts,
    firstError: errors[0] || null,
    lastError: errors[errors.length - 1] || null
  };
}

module.exports = { parseLogs, summarizeSignals, SIGNAL_PATTERNS };
