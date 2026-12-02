'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { parseLogs, summarizeSignals } = require('../src/parser');
const { analyzeIncident } = require('../src/orchestrator');
const { retrieveRunbooks } = require('../src/runbooks');
const { runEvaluation } = require('../src/eval');
const { SCENARIOS } = require('../src/scenarios');

test('parser extracts level, status, latency, service, and signals', () => {
  const events = parseLogs('09:44:01 ERROR service=checkout-api status=503 database timeout latency=5200ms');
  assert.equal(events.length, 1);
  assert.equal(events[0].level, 'ERROR');
  assert.equal(events[0].status, 503);
  assert.equal(events[0].latencyMs, 5200);
  assert.equal(events[0].service, 'checkout-api');
  assert.deepEqual(events[0].signals, ['database', 'timeout', 'payment']);
  assert.equal(summarizeSignals(events).errorEvents, 1);
});

test('checkout scenario ranks database pool exhaustion first', () => {
  const result = analyzeIncident(SCENARIOS[0].input);
  assert.equal(result.hypotheses[0].id, 'db-pool');
  assert.equal(result.runbooks[0].id, 'RB-DB-POOL');
  assert.ok(result.plan.some((item) => item.phase === 'Rollback'));
  assert.ok(result.plan.some((item) => item.safety === 'approval-required'));
  assert.equal(result.agents.length, 6);
});

test('runbook retrieval is transparent and ranked', () => {
  const results = retrieveRunbooks('oauth token refresh rate limit login', 3);
  assert.equal(results[0].id, 'RB-AUTH-STORM');
  assert.ok(results[0].relevance >= results[1].relevance);
});

test('evaluation harness passes labeled scenarios', () => {
  const evaluation = runEvaluation();
  assert.equal(evaluation.total, 4);
  assert.equal(evaluation.passed, 4);
  assert.equal(evaluation.accuracy, 1);
});

test('weak evidence does not fabricate a specific root cause', () => {
  const result = analyzeIncident({
    title: 'Unknown issue',
    service: 'api',
    logs: '10:00 INFO service=api request completed\n10:01 INFO service=api health check ok'
  });
  assert.equal(result.hypotheses[0].id, 'unknown-regression');
  assert.equal(result.verifier.status, 'needs-more-evidence');
});
