const badge = document.getElementById('statusBadge');
const pauseBtn = document.getElementById('pauseBtn');
const reconnectBtn = document.getElementById('reconnectBtn');
const logList = document.getElementById('logList');

function render(state) {
  const { status, paused, actionLogs = [] } = state;

  if (paused) {
    badge.textContent = 'PAUSED';
    badge.className = 'badge paused';
    pauseBtn.textContent = 'Resume AI';
    pauseBtn.className = 'primary';
  } else if (status === 'connected') {
    badge.textContent = 'CONNECTED';
    badge.className = 'badge connected';
    pauseBtn.textContent = 'Pause AI';
    pauseBtn.className = 'danger';
  } else {
    badge.textContent = 'DISCONNECTED';
    badge.className = 'badge disconnected';
    pauseBtn.textContent = 'Pause AI';
    pauseBtn.className = 'danger';
  }

  if (!actionLogs.length) {
    logList.innerHTML = '<div class="muted">No actions yet.</div>';
    return;
  }

  logList.innerHTML = actionLogs
    .slice(0, 20)
    .map((item) => {
      const time = item.ts ? item.ts.slice(11, 19) : '';
      if (item.type === 'system') {
        return `<div class="log-item"><span class="sys">${item.text}</span><span class="muted">${time}</span></div>`;
      }
      const cls = item.ok ? 'ok' : 'err';
      const label = item.ok ? item.action : `${item.action}: ${item.error || 'err'}`;
      return `<div class="log-item"><span class="${cls}">${label}</span><span class="muted">${time}</span></div>`;
    })
    .join('');
}

function refresh() {
  chrome.runtime.sendMessage({ type: 'popup_status' }, (res) => {
    if (res) render(res);
  });
}

pauseBtn.addEventListener('click', () => {
  chrome.runtime.sendMessage({ type: 'popup_toggle_pause' }, () => refresh());
});

reconnectBtn.addEventListener('click', () => {
  chrome.runtime.sendMessage({ type: 'popup_reconnect' }, () => setTimeout(refresh, 400));
});

refresh();
setInterval(refresh, 1500);
