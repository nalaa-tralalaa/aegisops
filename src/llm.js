'use strict';

function llmConfig(env = process.env) {
  return {
    apiKey: env.LLM_API_KEY || '',
    baseUrl: (env.LLM_BASE_URL || '').replace(/\/$/, ''),
    model: env.LLM_MODEL || ''
  };
}

async function enrichWithModel(result, input, env = process.env, fetchImpl = global.fetch) {
  const config = llmConfig(env);
  if (!config.apiKey || !config.baseUrl || !config.model || typeof fetchImpl !== 'function') {
    return {
      ...result,
      model: { mode: 'deterministic-local', status: 'not-configured' }
    };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetchImpl(`${config.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${config.apiKey}`
      },
      signal: controller.signal,
      body: JSON.stringify({
        model: config.model,
        temperature: 0.1,
        response_format: { type: 'json_object' },
        messages: [
          {
            role: 'system',
            content: 'You are an incident commander. Return JSON with executiveSummary, missingEvidence array, and challengeQuestions array. Do not invent facts beyond the supplied incident analysis.'
          },
          {
            role: 'user',
            content: JSON.stringify({
              title: input.title,
              severity: result.incident.severity,
              summary: result.summary,
              hypotheses: result.hypotheses,
              verifier: result.verifier
            })
          }
        ]
      })
    });
    if (!response.ok) throw new Error(`Model endpoint returned ${response.status}`);
    const payload = await response.json();
    const content = payload?.choices?.[0]?.message?.content;
    const parsed = JSON.parse(content);
    if (!parsed.executiveSummary || !Array.isArray(parsed.missingEvidence) || !Array.isArray(parsed.challengeQuestions)) {
      throw new Error('Model returned an invalid structured response');
    }
    return {
      ...result,
      model: {
        mode: 'openai-compatible',
        status: 'enriched',
        name: config.model,
        executiveSummary: String(parsed.executiveSummary),
        missingEvidence: parsed.missingEvidence.map(String).slice(0, 5),
        challengeQuestions: parsed.challengeQuestions.map(String).slice(0, 5)
      }
    };
  } catch (error) {
    return {
      ...result,
      model: {
        mode: 'openai-compatible',
        status: 'fallback',
        name: config.model,
        error: error.name === 'AbortError' ? 'Model request timed out' : error.message
      }
    };
  } finally {
    clearTimeout(timeout);
  }
}

module.exports = { enrichWithModel, llmConfig };
