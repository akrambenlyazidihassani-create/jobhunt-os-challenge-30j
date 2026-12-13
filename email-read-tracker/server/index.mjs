import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(__dirname, 'data');
const DATA_FILE = path.join(DATA_DIR, 'emails.json');
const PORT = Number(process.env.PORT || 3849);
const HOST = process.env.HOST || '127.0.0.1';

// Valid 1x1 transparent PNG
const PIXEL_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64'
);

fs.mkdirSync(DATA_DIR, { recursive: true });

function loadStore() {
  try {
    if (fs.existsSync(DATA_FILE)) {
      return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
    }
  } catch {
    // ignore corrupt file
  }
  return { emails: [] };
}

function saveStore(store) {
  fs.writeFileSync(DATA_FILE, JSON.stringify(store, null, 2), 'utf8');
}

function sendJson(res, status, payload) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  });
  res.end(JSON.stringify(payload, null, 2));
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    });
    return res.end();
  }

  const url = new URL(req.url || '/', `http://${HOST}:${PORT}`);

  // 1x1 tracking pixel endpoint: /track/<id>.png
  if (req.method === 'GET' && url.pathname.startsWith('/track/')) {
    const rawId = url.pathname.slice('/track/'.length).replace(/\.png$/i, '');
    if (rawId) {
      const store = loadStore();
      const now = new Date().toISOString();
      let record = store.emails.find((e) => e.id === rawId);
      if (!record) {
        record = {
          id: rawId,
          to: 'Unknown recipient',
          subject: '(Tracked email)',
          createdAt: now,
          readCount: 0,
          firstReadAt: null,
          lastReadAt: null,
          opens: [],
        };
        store.emails.unshift(record);
      }

      // Ignore immediate self-fetch within 4 seconds of creation if flagged, or record open
      const ageMs = Date.now() - new Date(record.createdAt).getTime();
      if (ageMs > 3000 || record.readCount > 0) {
        record.readCount += 1;
        if (!record.firstReadAt) record.firstReadAt = now;
        record.lastReadAt = now;
        record.opens.unshift({
          ts: now,
          ua: (req.headers['user-agent'] || '').slice(0, 120),
        });
        if (record.opens.length > 20) record.opens.length = 20;
        saveStore(store);
        console.log(`[tracker] READ (${record.readCount}x): ${record.subject} -> ${record.to}`);
      }
    }

    res.writeHead(200, {
      'Content-Type': 'image/png',
      'Content-Length': PIXEL_PNG.length,
      'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
      Pragma: 'no-cache',
      Expires: '0',
      'Access-Control-Allow-Origin': '*',
    });
    return res.end(PIXEL_PNG);
  }

  if (req.method === 'GET' && url.pathname === '/api/health') {
    return sendJson(res, 200, { ok: true, port: PORT });
  }

  if (req.method === 'GET' && url.pathname === '/api/emails') {
    const store = loadStore();
    return sendJson(res, 200, { ok: true, emails: store.emails });
  }

  if (req.method === 'POST' && url.pathname === '/api/emails') {
    try {
      const body = await readJsonBody(req);
      if (!body.id) return sendJson(res, 400, { ok: false, error: 'Missing id' });
      const store = loadStore();
      if (!store.emails.some((e) => e.id === body.id)) {
        store.emails.unshift({
          id: body.id,
          to: body.to || 'Unknown recipient',
          subject: body.subject || '(No subject)',
          createdAt: new Date().toISOString(),
          readCount: 0,
          firstReadAt: null,
          lastReadAt: null,
          opens: [],
        });
        if (store.emails.length > 200) store.emails.length = 200;
        saveStore(store);
      }
      return sendJson(res, 200, { ok: true });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  if (req.method === 'DELETE' && url.pathname.startsWith('/api/emails/')) {
    const id = url.pathname.slice('/api/emails/'.length);
    const store = loadStore();
    store.emails = store.emails.filter((e) => e.id !== id);
    saveStore(store);
    return sendJson(res, 200, { ok: true });
  }

  return sendJson(res, 404, { ok: false, error: 'Not found' });
});

server.listen(PORT, HOST, () => {
  console.log(`[tracker] Email Read Tracker listening on http://${HOST}:${PORT}`);
  console.log(`[tracker] Pixel URL format: http://${HOST}:${PORT}/track/<id>.png`);
});
