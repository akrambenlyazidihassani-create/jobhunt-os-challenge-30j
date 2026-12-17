import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SurvivalSwarmOrchestrator } from './src/orchestrator.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, 'public');
const PORT = Number(process.env.PORT || 3870);
const HOST = process.env.HOST || '127.0.0.1';

const swarm = new SurvivalSwarmOrchestrator();

function sendJson(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  });
  res.end(JSON.stringify(data, null, 2));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch (err) {
        reject(new Error(`Invalid JSON: ${err.message}`));
      }
    });
    req.on('error', reject);
  });
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
};

const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    });
    return res.end();
  }

  const url = new URL(req.url || '/', `http://${HOST}:${PORT}`);

  try {
    // SSE Live Stream
    if (req.method === 'GET' && url.pathname === '/api/events') {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive',
        'Access-Control-Allow-Origin': '*',
      });
      swarm.subscribe(res);
      return;
    }

    if (req.method === 'GET' && url.pathname === '/api/state') {
      const bridgeStatus = await swarm.bridge.status();
      return sendJson(res, 200, { ...swarm.getPublicState(), bridgeStatus });
    }

    if (req.method === 'GET' && url.pathname === '/api/bridge-status') {
      const bridgeStatus = await swarm.bridge.status();
      return sendJson(res, 200, bridgeStatus);
    }

    if (req.method === 'POST' && url.pathname === '/api/start') {
      swarm.start();
      return sendJson(res, 200, { ok: true, state: swarm.getPublicState() });
    }

    if (req.method === 'POST' && url.pathname === '/api/pause') {
      swarm.pause();
      return sendJson(res, 200, { ok: true, state: swarm.getPublicState() });
    }

    if (req.method === 'POST' && url.pathname === '/api/cycle') {
      const body = await readBody(req);
      const result = await swarm.runHuntCycle(body.missionId || null);
      return sendJson(res, 200, { ok: true, result, state: swarm.getPublicState() });
    }

    if (req.method === 'POST' && url.pathname === '/api/prepare-lead') {
      const body = await readBody(req);
      const result = await swarm.prepareLeadInChrome(body.oppId, Boolean(body.allowSubmit));
      return sendJson(res, 200, { ok: true, result });
    }

    if (req.method === 'POST' && url.pathname === '/api/lead-status') {
      const body = await readBody(req);
      const opp = swarm.updateOpportunityStatus(body.oppId, body.status);
      return sendJson(res, 200, { ok: true, opp });
    }

    if (req.method === 'POST' && url.pathname === '/api/revenue') {
      const body = await readBody(req);
      swarm.logRevenue(body.amountUsd, body.note || 'Client payment', body.oppId || null);
      return sendJson(res, 200, { ok: true, state: swarm.getPublicState() });
    }

    if (req.method === 'POST' && url.pathname === '/api/settings') {
      const body = await readBody(req);
      swarm.updateSettings(body);
      return sendJson(res, 200, { ok: true, state: swarm.getPublicState() });
    }

    if (req.method === 'POST' && url.pathname === '/api/terminate') {
      const body = await readBody(req);
      const result = swarm.terminateSwarm(body.reason || 'Operator clicked DELETE SWARM');
      return sendJson(res, 200, result);
    }

    if (req.method === 'POST' && url.pathname === '/api/resurrect') {
      const state = swarm.resurrectSwarm();
      return sendJson(res, 200, { ok: true, state });
    }

    // Static frontend
    let filePath = path.join(PUBLIC_DIR, url.pathname === '/' ? 'index.html' : url.pathname);
    if (!filePath.startsWith(PUBLIC_DIR)) {
      return sendJson(res, 403, { ok: false, error: 'Forbidden' });
    }
    if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      filePath = path.join(PUBLIC_DIR, 'index.html');
    }
    const ext = path.extname(filePath);
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
    fs.createReadStream(filePath).pipe(res);
  } catch (err) {
    return sendJson(res, 500, { ok: false, error: err.message });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`[survival-swarm] Dashboard & Orchestrator live at http://${HOST}:${PORT}`);
  console.log(`[survival-swarm] Connected to Chrome Bridge at ${swarm.bridge.baseUrl}`);

  // Auto-start hunting if not terminated and AUTO_START !== '0'
  if (process.env.AUTO_START !== '0' && !swarm.state.terminated) {
    setTimeout(() => {
      try {
        swarm.start();
      } catch (e) {
        console.error('[survival-swarm] Auto-start skipped:', e.message);
      }
    }, 1500);
  }
});
