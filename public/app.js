'use strict';

const $ = (selector) => document.querySelector(selector);
const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;'
}[char]));

let scenarios = [];
let latestResult = null;

// Static demo (GitHub Pages): scripts/build-static.js bundles the same
// deterministic engine into engine.js, so analysis runs fully client-side.
// Served by the Node server without engine.js, the console uses the JSON API.
const localEngine = typeof window !== 'undefined' ? window.AegisOpsEngine : null;

function setScenario(scenario) {
  if (!scenario) return;
  $('#titleInput').value = scenario.input.title;
  $('#serviceInput').value = scenario.input.service;
  $('#environmentInput').value = scenario.input.environment;
  $('#impactInput').value = scenario.input.impact;
  $('#logsInput').value = scenario.input.logs;
}

async function loadScenarios() {
  if (localEngine) {
    scenarios = localEngine.scenarios;
  } else {
    const response = await fetch('/api/scenarios');
    const data = await response.json();
    scenarios = data.scenarios;
  }
  $('#scenarioSelect').innerHTML = scenarios.map((scenario) => (
    `<option value="${escapeHtml(scenario.id)}">${escapeHtml(scenario.label)}</option>`
  )).join('') + '<option value="custom">Custom incident</option>';
  setScenario(scenarios[0]);
}

function renderResult(result) {
  latestResult = result;
  $('#emptyState').classList.add('hidden');
  $('#results').classList.remove('hidden');
  $('#resultSubtitle').textContent = `Generated ${new Date(result.generatedAt).toLocaleTimeString()} · ${result.model.mode}`;
  $('#severityValue').textContent = result.incident.severity;
  $('#severityScore').textContent = `Risk score ${result.incident.severityScore}/100`;
  $('#confidenceValue').textContent = `${Math.round(result.metrics.leadingConfidence * 100)}%`;
  $('#blastValue').textContent = result.incident.blastRadius.replace('-', ' ');
  $('#errorRateValue').textContent = `${result.summary.errorEvents}/${result.summary.totalEvents} error events`;
  $('#headline').textContent = result.summary.headline;

  $('#agentTrail').innerHTML = result.agents.map((agent) => `
    <article class="agent-card">
      <strong>${escapeHtml(agent.name)} <span>${agent.durationMs} ms</span></strong>
      <span>${escapeHtml(agent.role)} · ${escapeHtml(agent.tool)}</span>
      <p>${escapeHtml(agent.output)}</p>
    </article>
  `).join('');

  $('#hypotheses').innerHTML = result.hypotheses.map((item) => `
    <article class="hypothesis">
      <strong>${escapeHtml(item.title)}</strong>
      <div class="meter"><i style="width:${Math.round(item.confidence * 100)}%"></i></div>
      <span class="badge">${Math.round(item.confidence * 100)}% confidence</span>
      <p>${escapeHtml(item.rationale)}</p>
      <p><strong>Next test:</strong> ${escapeHtml(item.nextTest)}</p>
      ${item.evidence.slice(0, 2).map((evidence) => `<div class="evidence">Line ${evidence.line}: ${escapeHtml(evidence.text)}</div>`).join('')}
    </article>
  `).join('');

  $('#timeline').innerHTML = result.timeline.map((item) => `
    <article>
      <span>${escapeHtml(item.label)} · ${escapeHtml(item.time || `line ${item.line}`)}</span>
      <p>${escapeHtml(item.text)}</p>
    </article>
  `).join('');

  $('#graph').innerHTML = result.graph.nodes.map((node, index) => `
    ${index ? '<span class="arrow">→</span>' : ''}
    <span class="node ${escapeHtml(node.type)}">${escapeHtml(node.label)}</span>
  `).join('');

  $('#runbooks').innerHTML = result.runbooks.map((runbook) => `
    <article class="runbook">
      <strong>${escapeHtml(runbook.id)} · ${escapeHtml(runbook.title)}</strong>
      <p>${escapeHtml(runbook.summary)}</p>
      <span class="badge">${Math.round(runbook.relevance * 100)}% relevance</span>
      <span class="badge">Owner: ${escapeHtml(runbook.owner)}</span>
    </article>
  `).join('');

  $('#verifier').innerHTML = `
    <p><span class="badge ${result.verifier.status === 'ready-with-approval-gates' ? '' : 'fail'}">${escapeHtml(result.verifier.status.replaceAll('-', ' '))}</span></p>
    ${result.verifier.checks.map((check) => `
      <article class="check">
        <strong>${check.passed ? '✓' : '!'} ${escapeHtml(check.name)}</strong>
        <p>${escapeHtml(check.detail)}</p>
      </article>
    `).join('')}
  `;

  $('#plan').innerHTML = result.plan.map((item) => `
    <article class="plan-item">
      <strong>${escapeHtml(item.phase)}</strong>
      <p>${escapeHtml(item.action)}<br><small>Owner: ${escapeHtml(item.owner)} · ${escapeHtml(item.expectedSignal)}</small></p>
      <span class="badge ${item.safety === 'approval-required' ? 'approval' : ''}">${escapeHtml(item.safety.replaceAll('-', ' '))}</span>
    </article>
  `).join('');

  $('#internalComms').textContent = result.comms.internal;
  $('#externalComms').textContent = result.comms.external;
  $('#commsWarning').textContent = result.comms.doNotSayYet;
}

async function runIncident(event) {
  event.preventDefault();
  const button = $('#runButton');
  button.disabled = true;
  button.textContent = 'Agents working…';
  $('#formStatus').textContent = 'Sentinel is parsing evidence and the Verifier is checking safety gates.';
  try {
    const input = {
      title: $('#titleInput').value,
      service: $('#serviceInput').value,
      environment: $('#environmentInput').value,
      impact: $('#impactInput').value,
      logs: $('#logsInput').value
    };
    let data;
    if (localEngine) {
      if (!input.logs || input.logs.trim().length < 10) {
        throw new Error('Provide at least a few lines of incident logs.');
      }
      data = localEngine.analyzeIncident(input);
    } else {
      const response = await fetch('/api/analyze', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(input)
      });
      data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Analysis failed');
    }
    renderResult(data);
    $('#formStatus').textContent = 'Analysis complete. Every conclusion links back to evidence or a safety check.';
  } catch (error) {
    $('#formStatus').textContent = error.message;
  } finally {
    button.disabled = false;
    button.textContent = 'Deploy agent team';
  }
}

function download(filename, content, type) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

function markdownReport(result) {
  return `# ${result.incident.title}\n\n` +
    `- Severity: ${result.incident.severity} (${result.incident.severityScore}/100)\n` +
    `- Service: ${result.incident.service}\n` +
    `- Leading hypothesis: ${result.hypotheses[0].title}\n` +
    `- Confidence: ${Math.round(result.hypotheses[0].confidence * 100)}%\n\n` +
    `## Command plan\n\n${result.plan.map((item, index) => `${index + 1}. **${item.phase}:** ${item.action} (${item.safety})`).join('\n')}\n\n` +
    `## External update\n\n${result.comms.external}\n`;
}

async function runEvaluation() {
  const target = $('#evalResults');
  target.innerHTML = '<p>Running labeled scenarios…</p>';
  let data;
  if (localEngine) {
    data = localEngine.runEvaluation();
  } else {
    const response = await fetch('/api/eval');
    data = await response.json();
  }
  target.innerHTML = `
    <article class="eval-card"><strong>${Math.round(data.accuracy * 100)}%</strong><p>Top-hypothesis accuracy across ${data.total} labeled scenarios.</p></article>
    ${data.cases.map((item) => `
      <article class="eval-card">
        <strong>${item.passed ? '✓' : '!'} ${escapeHtml(item.id)}</strong>
        <p>Expected ${escapeHtml(item.expectedHypothesis)} · actual ${escapeHtml(item.actualHypothesis)} · ${escapeHtml(item.severity)}</p>
      </article>
    `).join('')}
  `;
  document.querySelector('#evaluation').scrollIntoView({ behavior: 'smooth' });
}

$('#scenarioSelect').addEventListener('change', (event) => {
  const scenario = scenarios.find((item) => item.id === event.target.value);
  if (scenario) setScenario(scenario);
});
$('#incidentForm').addEventListener('submit', runIncident);
$('#evalButton').addEventListener('click', runEvaluation);
$('#heroEvalButton').addEventListener('click', runEvaluation);
$('#exportJson').addEventListener('click', () => {
  if (latestResult) download('aegisops-incident-report.json', JSON.stringify(latestResult, null, 2), 'application/json');
});
$('#exportMarkdown').addEventListener('click', () => {
  if (latestResult) download('aegisops-incident-report.md', markdownReport(latestResult), 'text/markdown');
});

loadScenarios().catch((error) => {
  $('#formStatus').textContent = `Could not load scenarios: ${error.message}`;
});
