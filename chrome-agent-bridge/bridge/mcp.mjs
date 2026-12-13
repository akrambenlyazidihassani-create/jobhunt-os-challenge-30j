import readline from 'node:readline';

const BASE_URL = process.env.BRIDGE_URL || 'http://127.0.0.1:3847';

const TOOLS = [
  {
    name: 'chrome_status',
    description: 'Check Chrome extension connection status, active tab, and pause state.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'chrome_list_tabs',
    description: 'List all open tabs in Chrome with their id, title, url, and active status.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'chrome_navigate',
    description: 'Navigate a Chrome tab (or open a new tab) to a URL and wait for load.',
    inputSchema: {
      type: 'object',
      properties: {
        url: { type: 'string', description: 'URL to open' },
        tabId: { type: 'number', description: 'Optional tab ID (defaults to active tab)' },
        newTab: { type: 'boolean', description: 'Open in a new tab instead of reusing active tab' },
      },
      required: ['url'],
    },
  },
  {
    name: 'chrome_get_page',
    description: 'Read current page URL, title, readable text, and numbered interactive elements (data-agent-id).',
    inputSchema: {
      type: 'object',
      properties: {
        tabId: { type: 'number', description: 'Optional tab ID' },
        maxTextLength: { type: 'number', description: 'Max text chars to return (default 12000)' },
      },
    },
  },
  {
    name: 'chrome_click',
    description: 'Human-like scroll-into-view, hover, and click on an element by agentId, CSS selector, or visible text.',
    inputSchema: {
      type: 'object',
      properties: {
        agentId: { type: 'number', description: 'Element agentId from chrome_get_page' },
        selector: { type: 'string', description: 'CSS selector fallback' },
        text: { type: 'string', description: 'Visible text match fallback' },
        tabId: { type: 'number', description: 'Optional tab ID' },
      },
    },
  },
  {
    name: 'chrome_type',
    description: 'Human-like typing into an input/textarea/contenteditable element with realistic keystroke delays.',
    inputSchema: {
      type: 'object',
      properties: {
        agentId: { type: 'number', description: 'Element agentId from chrome_get_page' },
        selector: { type: 'string', description: 'CSS selector fallback' },
        text: { type: 'string', description: 'Text to type' },
        clearFirst: { type: 'boolean', description: 'Clear existing value before typing (default true)' },
        pressEnter: { type: 'boolean', description: 'Press Enter after typing' },
        tabId: { type: 'number', description: 'Optional tab ID' },
      },
      required: ['text'],
    },
  },
  {
    name: 'chrome_scroll',
    description: 'Smoothly scroll the page or a specific scrollable container (e.g. LinkedIn jobs list).',
    inputSchema: {
      type: 'object',
      properties: {
        direction: { type: 'string', enum: ['down', 'up', 'top', 'bottom'], description: 'Scroll direction' },
        amount: { type: 'number', description: 'Pixels to scroll (default 600)' },
        selector: { type: 'string', description: 'Optional container selector' },
        tabId: { type: 'number', description: 'Optional tab ID' },
      },
    },
  },
  {
    name: 'chrome_extract',
    description: 'Extract structured data from LinkedIn (linkedin_jobs, linkedin_job_detail, linkedin_profile) or ReKrute (rekrute_jobs, rekrute_job_detail, rekrute_profile).',
    inputSchema: {
      type: 'object',
      properties: {
        mode: {
          type: 'string',
          enum: ['linkedin_jobs', 'linkedin_job_detail', 'linkedin_profile', 'rekrute_jobs', 'rekrute_job_detail', 'rekrute_profile'],
        },
        tabId: { type: 'number', description: 'Optional tab ID' },
      },
      required: ['mode'],
    },
  },
];

async function callBridge(path, method = 'GET', body = null) {
  const res = await fetch(`${BASE_URL}${path}`, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

async function handleToolCall(name, args = {}) {
  switch (name) {
    case 'chrome_status':
      return callBridge('/status');
    case 'chrome_list_tabs':
      return callBridge('/tabs');
    case 'chrome_navigate':
      return callBridge('/command', 'POST', { action: 'navigate', params: args });
    case 'chrome_get_page':
      return callBridge('/command', 'POST', { action: 'get_page', params: args });
    case 'chrome_click':
      return callBridge('/command', 'POST', { action: 'click', params: args });
    case 'chrome_type':
      return callBridge('/command', 'POST', { action: 'type', params: args });
    case 'chrome_scroll':
      return callBridge('/command', 'POST', { action: 'scroll', params: args });
    case 'chrome_extract':
      return callBridge('/command', 'POST', { action: 'extract', params: args });
    default:
      throw new Error(`Unknown tool: ${name}`);
  }
}

function writeMsg(obj) {
  process.stdout.write(JSON.stringify(obj) + '\n');
}

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
rl.on('line', async (line) => {
  if (!line.trim()) return;
  let req;
  try {
    req = JSON.parse(line);
  } catch {
    return;
  }

  const { id, method, params } = req;
  if (method === 'notifications/initialized') return;

  try {
    if (method === 'initialize') {
      return writeMsg({
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: '2024-11-05',
          capabilities: { tools: {} },
          serverInfo: { name: 'antigravity-chrome-bridge', version: '1.0.0' },
        },
      });
    }
    if (method === 'tools/list') {
      return writeMsg({ jsonrpc: '2.0', id, result: { tools: TOOLS } });
    }
    if (method === 'tools/call') {
      const result = await handleToolCall(params?.name, params?.arguments || {});
      return writeMsg({
        jsonrpc: '2.0',
        id,
        result: { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] },
      });
    }
    if (id !== undefined) {
      writeMsg({ jsonrpc: '2.0', id, error: { code: -32601, message: `Method not found: ${method}` } });
    }
  } catch (err) {
    if (id !== undefined) {
      writeMsg({
        jsonrpc: '2.0',
        id,
        result: { isError: true, content: [{ type: 'text', text: err.message }] },
      });
    }
  }
});
