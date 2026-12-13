import http from 'node:http';
import crypto from 'node:crypto';
import { acceptWebSocket } from './ws-lite.mjs';

const PORT = Number(process.env.PORT || 3847);
const HOST = process.env.HOST || '127.0.0.1';

let activeClient = null;
let clientInfo = { connectedAt: null, extensionVersion: null, userAgent: null };
let paused = false;
const pending = new Map();
const history = [];

function addHistory(entry) {
  history.unshift({ ts: new Date().toISOString(), ...entry });
  if (history.length > 100) history.length = 100;
}

function sendJson(res, status, data) {
  const body = JSON.stringify(data, null, 2);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  });
  res.end(body);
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
        reject(new Error(`Invalid JSON body: ${err.message}`));
      }
    });
    req.on('error', reject);
  });
}

export function sendCommandToExtension(action, params = {}, timeoutMs = 45000) {
  if (!activeClient || activeClient.closed) {
    return Promise.reject(
      new Error('Chrome extension is not connected. Open Chrome and ensure the Antigravity Browser Bridge extension is enabled.')
    );
  }
  if (paused && action !== 'ping' && action !== 'get_state') {
    return Promise.reject(new Error('Automation is PAUSED by user in the extension popup/bridge.'));
  }

  const id = crypto.randomUUID();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pending.delete(id);
      addHistory({ id, action, ok: false, error: `Timeout after ${timeoutMs}ms` });
      reject(new Error(`Command "${action}" timed out after ${timeoutMs}ms`));
    }, timeoutMs);

    pending.set(id, { resolve, reject, timer, action, startedAt: Date.now() });
    activeClient.send(JSON.stringify({ type: 'command', id, action, params }));
  });
}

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
    if (req.method === 'GET' && url.pathname === '/status') {
      let extState = null;
      if (activeClient && !activeClient.closed) {
        try {
          extState = await sendCommandToExtension('get_state', {}, 5000);
        } catch {
          extState = null;
        }
      }
      return sendJson(res, 200, {
        bridge: 'online',
        port: PORT,
        connected: Boolean(activeClient && !activeClient.closed),
        paused,
        clientInfo,
        extensionState: extState,
      });
    }

    if (req.method === 'GET' && url.pathname === '/tabs') {
      const result = await sendCommandToExtension('list_tabs', {}, 10000);
      return sendJson(res, 200, { ok: true, result });
    }

    if (req.method === 'GET' && url.pathname === '/history') {
      return sendJson(res, 200, { ok: true, history });
    }

    if (req.method === 'POST' && url.pathname === '/pause') {
      paused = true;
      if (activeClient && !activeClient.closed) {
        activeClient.send(JSON.stringify({ type: 'bridge_state', paused: true }));
      }
      return sendJson(res, 200, { ok: true, paused });
    }

    if (req.method === 'POST' && url.pathname === '/resume') {
      paused = false;
      if (activeClient && !activeClient.closed) {
        activeClient.send(JSON.stringify({ type: 'bridge_state', paused: false }));
      }
      return sendJson(res, 200, { ok: true, paused });
    }

    if (req.method === 'POST' && url.pathname === '/command') {
      const body = await readBody(req);
      const { action, params = {}, timeoutMs = 45000 } = body;
      if (!action) {
        return sendJson(res, 400, { ok: false, error: 'Missing "action" field' });
      }
      const result = await sendCommandToExtension(action, params, timeoutMs);
      return sendJson(res, 200, { ok: true, result });
    }

    return sendJson(res, 404, { ok: false, error: `Unknown endpoint: ${req.method} ${url.pathname}` });
  } catch (err) {
    return sendJson(res, 500, { ok: false, error: err.message });
  }
});

server.on('upgrade', (req, socket) => {
  const url = new URL(req.url || '/', `http://${HOST}:${PORT}`);
  if (url.pathname !== '/ws') {
    socket.destroy();
    return;
  }

  const ws = acceptWebSocket(req, socket);
  if (!ws) return;

  if (activeClient && !activeClient.closed) {
    try {
      activeClient.close();
    } catch {
      // ignore
    }
  }

  activeClient = ws;
  clientInfo = {
    connectedAt: new Date().toISOString(),
    extensionVersion: url.searchParams.get('version') || 'unknown',
    userAgent: req.headers['user-agent'] || 'Chrome',
  };
  console.log(`[bridge] Chrome extension connected (v${clientInfo.extensionVersion})`);

  ws.send(JSON.stringify({ type: 'bridge_state', paused }));

  ws.on('message', (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      return;
    }

    if (msg.type === 'ping') {
      ws.send(JSON.stringify({ type: 'pong', ts: Date.now() }));
      return;
    }

    if (msg.type === 'user_pause') {
      paused = Boolean(msg.paused);
      console.log(`[bridge] User set paused=${paused}`);
      return;
    }

    if (msg.type === 'response' && msg.id) {
      const entry = pending.get(msg.id);
      if (!entry) return;
      clearTimeout(entry.timer);
      pending.delete(msg.id);
      const durationMs = Date.now() - entry.startedAt;
      if (msg.ok) {
        addHistory({ id: msg.id, action: entry.action, ok: true, durationMs });
        entry.resolve(msg.result);
      } else {
        addHistory({ id: msg.id, action: entry.action, ok: false, durationMs, error: msg.error });
        entry.reject(new Error(msg.error || 'Extension command failed'));
      }
    }
  });

  ws.on('close', () => {
    if (activeClient === ws) {
      activeClient = null;
      console.log('[bridge] Chrome extension disconnected');
      for (const [id, entry] of pending.entries()) {
        clearTimeout(entry.timer);
        entry.reject(new Error('Chrome extension disconnected during command'));
        pending.delete(id);
      }
    }
  });

  ws.on('error', (err) => {
    console.error('[bridge] WebSocket error:', err.message);
  });
});

setInterval(() => {
  if (activeClient && !activeClient.closed) {
    try {
      activeClient.ping();
    } catch {
      // ignore
    }
  }
}, 15000);

server.listen(PORT, HOST, () => {
  console.log(`[bridge] Antigravity Chrome Bridge listening on http://${HOST}:${PORT}`);
  console.log(`[bridge] WebSocket endpoint: ws://${HOST}:${PORT}/ws`);
});
