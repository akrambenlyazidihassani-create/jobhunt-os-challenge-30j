(() => {
  if (window.__mailPulseLoaded) return;
  window.__mailPulseLoaded = true;

  let cachedServerUrl = 'http://127.0.0.1:3849';
  let trackedCache = [];

  function refreshConfig() {
    chrome.runtime.sendMessage({ type: 'get_config' }, (res) => {
      if (res?.serverUrl) cachedServerUrl = res.serverUrl;
    });
  }

  function refreshTrackedList() {
    chrome.runtime.sendMessage({ type: 'list_emails' }, (res) => {
      if (res?.ok) {
        trackedCache = res.emails || [];
        if (res.serverUrl) cachedServerUrl = res.serverUrl;
        decorateSentRows();
      }
    });
  }

  function findSendButton(dialog) {
    return dialog.querySelector(
      '[role="button"][data-tooltip*="Send"], [role="button"][aria-label*="Send"], [role="button"][data-tooltip*="Envoyer"], [role="button"][aria-label*="Envoyer"]'
    );
  }

  function findBody(dialog) {
    return dialog.querySelector(
      'div[aria-label="Message Body"], div[aria-label="Corps du message"], div[g_editable="true"][contenteditable="true"]'
    );
  }

  function readComposeMeta(dialog) {
    const subjectEl = dialog.querySelector('input[name="subjectbox"]');
    const toChips = Array.from(dialog.querySelectorAll('span[email], div[data-hovercard-id]'))
      .map((el) => el.getAttribute('email') || el.getAttribute('data-hovercard-id') || el.textContent)
      .filter(Boolean);
    const toInput = dialog.querySelector('input[aria-label*="To"], input[aria-label*="À"], textarea[name="to"]');
    const to = toChips.length ? [...new Set(toChips)].join(', ') : (toInput?.value || 'Unknown recipient');
    const subject = subjectEl?.value || '(No subject)';
    return { to, subject };
  }

  function injectPixel(dialog) {
    if (dialog.dataset.mailpulseTracked === 'false') return;
    if (dialog.dataset.mailpulseInjected === 'true') return;

    const body = findBody(dialog);
    if (!body) return;

    const trackingId = crypto.randomUUID();
    const pixelUrl = `${cachedServerUrl}/track/${trackingId}.png`;

    const img = document.createElement('img');
    img.src = pixelUrl;
    img.width = 1;
    img.height = 1;
    img.alt = '';
    img.style.cssText = 'width:1px;height:1px;border:0;margin:0;padding:0;';
    img.setAttribute('data-mailpulse-id', trackingId);
    body.appendChild(img);

    dialog.dataset.mailpulseInjected = 'true';
    const { to, subject } = readComposeMeta(dialog);

    chrome.runtime.sendMessage({
      type: 'register_email',
      id: trackingId,
      to,
      subject,
    });
  }

  function enhanceComposeDialog(dialog) {
    const sendBtn = findSendButton(dialog);
    if (!sendBtn || sendBtn.dataset.mailpulseBound === 'true') return;

    sendBtn.dataset.mailpulseBound = 'true';
    dialog.dataset.mailpulseEnhanced = 'true';
    dialog.dataset.mailpulseTracked = 'true';

    const pill = document.createElement('button');
    pill.type = 'button';
    pill.textContent = 'Track: ON';
    pill.title = 'MailPulse Read Tracking';
    pill.style.cssText = [
      'margin-left:8px',
      'padding:4px 10px',
      'border-radius:999px',
      'border:1px solid #16a34a',
      'background:#dcfce7',
      'color:#15803d',
      'font-size:12px',
      'font-weight:600',
      'cursor:pointer',
    ].join(';');

    pill.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const on = dialog.dataset.mailpulseTracked !== 'false';
      dialog.dataset.mailpulseTracked = on ? 'false' : 'true';
      pill.textContent = on ? 'Track: OFF' : 'Track: ON';
      pill.style.background = on ? '#f1f5f9' : '#dcfce7';
      pill.style.color = on ? '#64748b' : '#15803d';
      pill.style.borderColor = on ? '#cbd5e1' : '#16a34a';
    });

    sendBtn.parentElement?.appendChild(pill);

    sendBtn.addEventListener(
      'click',
      () => {
        injectPixel(dialog);
        setTimeout(refreshTrackedList, 1500);
      },
      true
    );

    dialog.addEventListener(
      'keydown',
      (e) => {
        if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
          injectPixel(dialog);
          setTimeout(refreshTrackedList, 1500);
        }
      },
      true
    );
  }

  function decorateSentRows() {
    if (!trackedCache.length) return;
    const rows = document.querySelectorAll('tr.zA');
    for (const row of rows) {
      if (row.querySelector('.mailpulse-badge')) continue;
      const subjectEl = row.querySelector('.bog, .bqe');
      if (!subjectEl) continue;
      const subjText = (subjectEl.textContent || '').trim();
      if (!subjText) continue;

      const match = trackedCache.find(
        (e) => e.subject && e.subject !== '(No subject)' && subjText.includes(e.subject)
      );
      if (!match) continue;

      const badge = document.createElement('span');
      badge.className = 'mailpulse-badge';
      const isRead = match.readCount > 0;
      badge.textContent = isRead ? `✓✓ Read (${match.readCount}x)` : '✓ Unread';
      badge.title = isRead
        ? `First read: ${match.firstReadAt}\nLast read: ${match.lastReadAt}`
        : 'Waiting for recipient to open';
      badge.style.cssText = [
        'display:inline-block',
        'margin-right:6px',
        'padding:1px 6px',
        'border-radius:4px',
        'font-size:11px',
        'font-weight:600',
        isRead ? 'background:#dcfce7;color:#15803d;' : 'background:#f1f5f9;color:#64748b;',
      ].join('');

      subjectEl.prepend(badge);
    }
  }

  const observer = new MutationObserver(() => {
    document.querySelectorAll('div[role="dialog"], div.M9').forEach(enhanceComposeDialog);
    decorateSentRows();
  });

  observer.observe(document.body, { childList: true, subtree: true });
  refreshConfig();
  refreshTrackedList();
  setInterval(refreshTrackedList, 15000);
})();
