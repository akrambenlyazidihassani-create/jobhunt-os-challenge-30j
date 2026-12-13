const DEFAULT_SERVER_URL = 'http://127.0.0.1:3849';

async function getServerUrl() {
  const { serverUrl } = await chrome.storage.local.get(['serverUrl']);
  return (serverUrl || DEFAULT_SERVER_URL).replace(/\/+$/, '');
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  (async () => {
    const baseUrl = await getServerUrl();

    if (msg.type === 'get_config') {
      return { ok: true, serverUrl: baseUrl };
    }

    if (msg.type === 'set_config') {
      const cleaned = (msg.serverUrl || DEFAULT_SERVER_URL).trim().replace(/\/+$/, '');
      await chrome.storage.local.set({ serverUrl: cleaned });
      return { ok: true, serverUrl: cleaned };
    }

    if (msg.type === 'register_email') {
      const res = await fetch(`${baseUrl}/api/emails`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: msg.id,
          to: msg.to,
          subject: msg.subject,
        }),
      });
      return { ok: res.ok };
    }

    if (msg.type === 'list_emails') {
      const res = await fetch(`${baseUrl}/api/emails`);
      const data = await res.json();
      return { ok: true, emails: data.emails || [], serverUrl: baseUrl };
    }

    if (msg.type === 'delete_email') {
      const res = await fetch(`${baseUrl}/api/emails/${encodeURIComponent(msg.id)}`, {
        method: 'DELETE',
      });
      return { ok: res.ok };
    }

    return { ok: false, error: 'Unknown message type' };
  })()
    .then((result) => sendResponse(result))
    .catch((err) => sendResponse({ ok: false, error: err.message }));

  return true;
});
