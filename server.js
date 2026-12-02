'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { analyzeWithOptionalModel } = require('./src/orchestrator');
const { RUNBOOKS } = require('./src/runbooks');
const { SCENARIOS } = require('./src/scenarios');
const { runEvaluation } = require('./src/eval');

const PORT = Number(process.env.PORT || 4173);
const PUBLIC_DIR = path.join(__dirname, 'public');
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png'
};

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(body),
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff'
  });
  res.end(body);
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
      if (body.length > 100000) {
        reject(new Error('Request body too large'));
        req.destroy();
      }
    });
    req.on('end', () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch {
        reject(new Error('Invalid JSON body'));
      }
    });
    req.on('error', reject);
  });
}

function serveStatic(req, res, pathname) {
  const requested = pathname === '/' ? 'index.html' : pathname.replace(/^\//, '');
  const filePath = path.normalize(path.join(PUBLIC_DIR, requested));
  if (!filePath.startsWith(PUBLIC_DIR)) {
    sendJson(res, 403, { error: 'Forbidden' });
    return;
  }
  fs.readFile(filePath, (error, content) => {
    if (error) {
      sendJson(res, 404, { error: 'Not found' });
      return;
    }
    res.writeHead(200, {
      'content-type': MIME[path.extname(filePath)] || 'application/octet-stream',
      'cache-control': 'no-cache',
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'no-referrer'
    });
    res.end(content);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  try {
    if (req.method === 'GET' && url.pathname === '/api/health') {
      sendJson(res, 200, { ok: true, service: 'aegisops', version: '1.0.0' });
      return;
    }
    if (req.method === 'GET' && url.pathname === '/api/scenarios') {
      sendJson(res, 200, { scenarios: SCENARIOS });
      return;
    }
    if (req.method === 'GET' && url.pathname === '/api/runbooks') {
      sendJson(res, 200, { runbooks: RUNBOOKS });
      return;
    }
    if (req.method === 'GET' && url.pathname === '/api/eval') {
      sendJson(res, 200, runEvaluation());
      return;
    }
    if (req.method === 'POST' && url.pathname === '/api/analyze') {
      const input = await readJson(req);
      if (!input.logs || String(input.logs).trim().length < 10) {
        sendJson(res, 400, { error: 'Provide at least a few lines of incident logs.' });
        return;
      }
      const result = await analyzeWithOptionalModel(input);
      sendJson(res, 200, result);
      return;
    }
    if (req.method === 'GET') {
      serveStatic(req, res, url.pathname);
      return;
    }
    sendJson(res, 405, { error: 'Method not allowed' });
  } catch (error) {
    sendJson(res, 500, { error: error.message || 'Internal server error' });
  }
});

if (require.main === module) {
  server.listen(PORT, () => {
    console.log(`AegisOps running at http://localhost:${PORT}`);
  });
}

module.exports = server;
