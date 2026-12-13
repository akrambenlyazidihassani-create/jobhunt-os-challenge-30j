const DEFAULT_WS_URL = 'ws://127.0.0.1:3847/ws?version=1.0.0';

let ws = null;
let reconnectTimer = null;
let isPaused = false;
let lastStatus = 'disconnected';
let actionLogs = [];

function pushLog(entry) {
  actionLogs.unshift({ ts: new Date().toISOString(), ...entry });
  if (actionLogs.length > 50) actionLogs.length = 50;
  chrome.storage.local.set({ actionLogs, lastStatus, isPaused });
}

async function getWsUrl() {
  const data = await chrome.storage.local.get(['wsUrl']);
  return data.wsUrl || DEFAULT_WS_URL;
}

async function connect() {
  if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) {
    return;
  }

  const url = await getWsUrl();
  try {
    ws = new WebSocket(url);
  } catch (err) {
    lastStatus = `error: ${err.message}`;
    scheduleReconnect();
    return;
  }

  ws.onopen = () => {
    lastStatus = 'connected';
    pushLog({ type: 'system', text: 'Connected to Antigravity Bridge' });
    updateBadge();
  };

  ws.onmessage = async (event) => {
    let msg;
    try {
      msg = JSON.parse(event.data);
    } catch {
      return;
    }

    if (msg.type === 'bridge_state') {
      isPaused = Boolean(msg.paused);
      updateBadge();
      chrome.storage.local.set({ isPaused });
      return;
    }

    if (msg.type === 'command') {
      const { id, action, params } = msg;
      try {
        if (isPaused && action !== 'get_state') {
          throw new Error('Paused by user in Chrome extension');
        }
        const result = await handleCommand(action, params || {});
        pushLog({ type: 'cmd', action, ok: true });
        ws.send(JSON.stringify({ type: 'response', id, ok: true, result }));
      } catch (err) {
        pushLog({ type: 'cmd', action, ok: false, error: err.message });
        ws.send(JSON.stringify({ type: 'response', id, ok: false, error: err.message }));
      }
    }
  };

  ws.onclose = () => {
    lastStatus = 'disconnected';
    ws = null;
    updateBadge();
    scheduleReconnect();
  };

  ws.onerror = () => {
    lastStatus = 'disconnected';
    updateBadge();
  };
}

function scheduleReconnect() {
  if (reconnectTimer) return;
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    connect();
  }, 3000);
}

function updateBadge() {
  if (isPaused) {
    chrome.action.setBadgeText({ text: 'PAUSE' });
    chrome.action.setBadgeBackgroundColor({ color: '#d97706' });
  } else if (lastStatus === 'connected') {
    chrome.action.setBadgeText({ text: 'ON' });
    chrome.action.setBadgeBackgroundColor({ color: '#16a34a' });
  } else {
    chrome.action.setBadgeText({ text: 'OFF' });
    chrome.action.setBadgeBackgroundColor({ color: '#dc2626' });
  }
}

async function resolveTab(tabId) {
  if (tabId) {
    return chrome.tabs.get(tabId);
  }
  const [active] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  if (!active) throw new Error('No active Chrome tab found');
  return active;
}

async function ensureContentScript(tabId) {
  try {
    await chrome.tabs.sendMessage(tabId, { type: 'ping' });
  } catch {
    await chrome.scripting.executeScript({
      target: { tabId },
      files: ['content.js'],
    });
  }
}

function waitForTabComplete(tabId, timeoutMs = 20000) {
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      chrome.tabs.onUpdated.removeListener(listener);
      resolve({ timedOut: true });
    }, timeoutMs);

    function listener(updatedId, info) {
      if (updatedId === tabId && info.status === 'complete') {
        clearTimeout(timer);
        chrome.tabs.onUpdated.removeListener(listener);
        resolve({ timedOut: false });
      }
    }
    chrome.tabs.onUpdated.addListener(listener);
  });
}

async function handleCommand(action, params) {
  if (action === 'get_state') {
    const [active] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    return {
      status: lastStatus,
      paused: isPaused,
      activeTab: active ? { id: active.id, title: active.title, url: active.url } : null,
    };
  }

  if (action === 'list_tabs') {
    const tabs = await chrome.tabs.query({});
    return tabs.map((t) => ({
      id: t.id,
      windowId: t.windowId,
      active: t.active,
      title: t.title,
      url: t.url,
    }));
  }

  if (action === 'switch_tab') {
    const tab = await resolveTab(params.tabId);
    await chrome.tabs.update(tab.id, { active: true });
    await chrome.windows.update(tab.windowId, { focused: true });
    return { id: tab.id, title: tab.title, url: tab.url };
  }

  if (action === 'navigate') {
    if (!params.url) throw new Error('navigate requires params.url');
    let tab;
    if (params.newTab) {
      tab = await chrome.tabs.create({ url: params.url, active: true });
    } else {
      const target = await resolveTab(params.tabId);
      tab = await chrome.tabs.update(target.id, { url: params.url, active: true });
    }
    await waitForTabComplete(tab.id);
    const updated = await chrome.tabs.get(tab.id);
    return { id: updated.id, title: updated.title, url: updated.url };
  }

  if (action === 'screenshot') {
    const tab = await resolveTab(params.tabId);
    await chrome.tabs.update(tab.id, { active: true });
    const dataUrl = await chrome.tabs.captureVisibleTab(tab.windowId, { format: 'png' });
    return { tabId: tab.id, url: tab.url, dataUrl };
  }

  // All DOM/human actions run in the target tab's content script
  const tab = await resolveTab(params.tabId);
  await ensureContentScript(tab.id);
  const response = await chrome.tabs.sendMessage(tab.id, {
    type: 'dom_command',
    action,
    params,
  });
  if (!response || !response.ok) {
    throw new Error(response?.error || `Content script failed on "${action}"`);
  }
  return response.result;
}

// Keep service worker alive & connected
chrome.alarms.create('ag-keepalive', { periodInMinutes: 0.4 });
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === 'ag-keepalive') {
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      connect();
    } else {
      try {
        ws.send(JSON.stringify({ type: 'ping', ts: Date.now() }));
      } catch {
        connect();
      }
    }
  }
});

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg.type === 'popup_status') {
    sendResponse({ status: lastStatus, paused: isPaused, actionLogs });
    return true;
  }
  if (msg.type === 'popup_toggle_pause') {
    isPaused = !isPaused;
    updateBadge();
    chrome.storage.local.set({ isPaused });
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'user_pause', paused: isPaused }));
    }
    sendResponse({ paused: isPaused });
    return true;
  }
  if (msg.type === 'popup_reconnect') {
    if (ws) {
      try { ws.close(); } catch {}
    }
    connect();
    sendResponse({ ok: true });
    return true;
  }
  return false;
});

connect();
