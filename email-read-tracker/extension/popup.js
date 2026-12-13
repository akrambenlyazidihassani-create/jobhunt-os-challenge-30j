const serverUrlInput = document.getElementById('serverUrlInput');
const saveUrlBtn = document.getElementById('saveUrlBtn');
const refreshBtn = document.getElementById('refreshBtn');
const emailList = document.getElementById('emailList');

function escapeHtml(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function formatTime(iso) {
  if (!iso) return '';
  return iso.replace('T', ' ').slice(0, 16);
}

function render(emails) {
  if (!emails || !emails.length) {
    emailList.innerHTML = '<div class="empty">No tracked emails yet. Compose in Gmail with Track: ON.</div>';
    return;
  }

  emailList.innerHTML = emails
    .map((em) => {
      const isRead = em.readCount > 0;
      const badge = isRead
        ? `<span class="badge read">✓✓ Read (${em.readCount}x)</span>`
        : `<span class="badge unread">✓ Unread</span>`;
      const timeText = isRead ? `Read: ${formatTime(em.lastReadAt)}` : `Sent: ${formatTime(em.createdAt)}`;
      return `
        <div class="card">
          <div class="card-top">
            <div class="subject" title="${escapeHtml(em.subject)}">${escapeHtml(em.subject)}</div>
            ${badge}
          </div>
          <div class="meta">
            <span>To: ${escapeHtml(em.to)} · ${timeText}</span>
            <button class="del" data-id="${escapeHtml(em.id)}" title="Remove">×</button>
          </div>
        </div>
      `;
    })
    .join('');

  emailList.querySelectorAll('.del').forEach((btn) => {
    btn.addEventListener('click', () => {
      chrome.runtime.sendMessage({ type: 'delete_email', id: btn.dataset.id }, () => loadEmails());
    });
  });
}

function loadEmails() {
  chrome.runtime.sendMessage({ type: 'list_emails' }, (res) => {
    if (!res || !res.ok) {
      emailList.innerHTML = `<div class="empty">Tracker server offline. Start it with: node server/index.mjs</div>`;
      return;
    }
    if (res.serverUrl && !serverUrlInput.value) {
      serverUrlInput.value = res.serverUrl;
    }
    render(res.emails);
  });
}

chrome.runtime.sendMessage({ type: 'get_config' }, (res) => {
  if (res?.serverUrl) serverUrlInput.value = res.serverUrl;
  loadEmails();
});

saveUrlBtn.addEventListener('click', () => {
  chrome.runtime.sendMessage({ type: 'set_config', serverUrl: serverUrlInput.value }, () => loadEmails());
});

refreshBtn.addEventListener('click', loadEmails);
