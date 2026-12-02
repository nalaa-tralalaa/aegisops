'use strict';

const { analyzeIncident } = require('./orchestrator');
const { SCENARIOS } = require('./scenarios');

function runEvaluation() {
  const cases = SCENARIOS.map((scenario) => {
    const result = analyzeIncident(scenario.input);
    return {
      id: scenario.id,
      expectedHypothesis: scenario.expectedHypothesis,
      actualHypothesis: result.hypotheses[0].id,
      passed: result.hypotheses[0].id === scenario.expectedHypothesis,
      severity: result.incident.severity,
      confidence: result.hypotheses[0].confidence,
      verifier: result.verifier.status
    };
  });
  const passed = cases.filter((item) => item.passed).length;
  return {
    total: cases.length,
    passed,
    accuracy: cases.length ? passed / cases.length : 0,
    cases
  };
}

module.exports = { runEvaluation };
