const scanBtn = document.getElementById('scanBtn');
const saveCfgBtn = document.getElementById('saveCfgBtn');
const clearBtn = document.getElementById('clearBtn');
const filterAll = document.getElementById('filterAll');
const filterLi = document.getElementById('filterLi');
const filterRk = document.getElementById('filterRk');
const keywordsInput = document.getElementById('keywordsInput');
const timeRangeSelect = document.getElementById('timeRangeSelect');
const intervalSelect = document.getElementById('intervalSelect');
const autoToggle = document.getElementById('autoToggle');
const lastScanEl = document.getElementById('lastScan');
const jobList = document.getElementById('jobList');
const datePreset = document.getElementById('datePreset');
const dateFilter = document.getElementById('dateFilter');
const sortSelect = document.getElementById('sortSelect');

let allJobs = [];
let activeSource = 'All';

function getJobIsoDate(j) {
  if (j.postedDate && /^\d{4}-\d{2}-\d{2}$/.test(j.postedDate)) return j.postedDate;
  if (j.foundAt) return String(j.foundAt).slice(0, 10);
  return new Date().toISOString().slice(0, 10);
}

function matchesDateFilter(j) {
  const iso = getJobIsoDate(j);
  const exact = dateFilter?.value || '';
  if (exact) return iso === exact;
  const preset = datePreset?.value || 'all';
  if (preset === 'all') return true;
  const now = new Date();
  const today = now.toISOString().slice(0, 10);
  if (preset === 'today') return iso === today;
  const diffDays = Math.floor((new Date(today) - new Date(iso)) / 86400000);
  if (preset === 'yesterday') return diffDays === 1;
  if (preset === '3d') return diffDays >= 0 && diffDays <= 3;
  if (preset === '7d') return diffDays >= 0 && diffDays <= 7;
  return true;
}

function setFilter(src) {
  activeSource = src;
  [filterAll, filterLi, filterRk].forEach((b) => b.classList.remove('primary'));
  if (src === 'LinkedIn') filterLi.classList.add('primary');
  else if (src === 'ReKrute') filterRk.classList.add('primary');
  else filterAll.classList.add('primary');
  renderJobs(allJobs);
}

function esc(s) {
  return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function renderJobs(jobs) {
  allJobs = jobs || [];
  let filtered = allJobs.filter((j) => (activeSource === 'All' || j.source === activeSource) && matchesDateFilter(j));
  const sortBy = sortSelect?.value || 'date';
  filtered.sort((a, b) => {
    if (sortBy === 'score') return (b.score || 0) - (a.score || 0);
    return getJobIsoDate(b).localeCompare(getJobIsoDate(a)) || (b.score || 0) - (a.score || 0);
  });
  if (!filtered.length) {
    jobList.innerHTML = `<div class="empty">Aucune offre pour ce filtre (${activeSource} · ${dateFilter?.value || datePreset?.value || 'toutes dates'}). Cliquez sur "Scan Now".</div>`;
    return;
  }

  jobList.innerHTML = filtered
    .map((j) => {
      const srcCls = j.source === 'ReKrute' ? 'rk' : 'li';
      const dt = getJobIsoDate(j);
      return `
        <div class="card">
          <div class="card-top">
            <div class="job-title">${esc(j.title)}</div>
            <div class="badges">
              <span class="badge dt">📅 ${esc(dt)}</span>
              <span class="badge ${srcCls}">${esc(j.source)}</span>
              <span class="badge score">${j.score || 70}%</span>
            </div>
          </div>
          <div class="meta">${esc(j.company)} · ${esc(j.location)}</div>
          <div class="actions">
            <button class="open-btn" data-url="${esc(j.url)}">Open</button>
            <button class="apply apply-btn" data-url="${esc(j.url)}">Postuler (Auto-Fill)</button>
          </div>
        </div>
      `;
    })
    .join('');

  jobList.querySelectorAll('.open-btn').forEach((btn) => {
    btn.addEventListener('click', () => chrome.tabs.create({ url: btn.dataset.url, active: true }));
  });

  jobList.querySelectorAll('.apply-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      btn.disabled = true;
      btn.textContent = 'Opening…';
      chrome.runtime.sendMessage({ type: 'apply_job', url: btn.dataset.url }, () => {
        btn.disabled = false;
        btn.textContent = 'Postuler (Auto-Fill)';
      });
    });
  });
}

function loadState() {
  chrome.runtime.sendMessage({ type: 'get_state' }, (res) => {
    if (!res?.ok) return;
    keywordsInput.value = res.config.keywords || '';
    timeRangeSelect.value = res.config.timeRange || 'r3600';
    intervalSelect.value = String(res.config.intervalMinutes || 10);
    autoToggle.checked = Boolean(res.config.enabled);
    if (res.lastScanAt) {
      lastScanEl.textContent = `Last scan: ${res.lastScanAt.replace('T', ' ').slice(0, 16)} UTC`;
    }
    renderJobs(res.jobs);
  });
}

scanBtn.addEventListener('click', () => {
  scanBtn.disabled = true;
  scanBtn.textContent = 'Scanning…';
  const liveConfig = {
    keywords: keywordsInput.value.trim() || 'Java OR Angular OR React OR Informatique',
    timeRange: timeRangeSelect.value,
    intervalMinutes: Number(intervalSelect.value),
    enabled: autoToggle.checked,
  };
  chrome.runtime.sendMessage({ type: 'scan_now', config: liveConfig }, (res) => {
    scanBtn.disabled = false;
    scanBtn.textContent = 'Scan Now';
    if (chrome.runtime.lastError) {
      lastScanEl.textContent = `Error: ${chrome.runtime.lastError.message}`;
      return;
    }
    if (res?.ok) {
      const liInfo = res.liError ? `LinkedIn: ${res.liError}` : `LinkedIn: ${res.liCount ?? 0}`;
      lastScanEl.textContent = `${liInfo} · ReKrute: ${res.rkCount ?? 0} (${res.newCount} new)`;
      renderJobs(res.jobs);
    } else {
      lastScanEl.textContent = `Scan failed: ${res?.error || 'unknown'}`;
    }
  });
});

filterAll.addEventListener('click', () => setFilter('All'));
filterLi.addEventListener('click', () => setFilter('LinkedIn'));
filterRk.addEventListener('click', () => setFilter('ReKrute'));
datePreset?.addEventListener('change', () => { if (dateFilter) dateFilter.value = ''; renderJobs(allJobs); });
dateFilter?.addEventListener('change', () => { if (datePreset && dateFilter.value) datePreset.value = 'all'; renderJobs(allJobs); });
sortSelect?.addEventListener('change', () => renderJobs(allJobs));

saveCfgBtn.addEventListener('click', () => {
  chrome.runtime.sendMessage(
    {
      type: 'save_config',
      config: {
        keywords: keywordsInput.value.trim(),
        timeRange: timeRangeSelect.value,
        intervalMinutes: Number(intervalSelect.value),
        enabled: autoToggle.checked,
      },
    },
    () => loadState()
  );
});

autoToggle.addEventListener('change', () => saveCfgBtn.click());
timeRangeSelect.addEventListener('change', () => saveCfgBtn.click());

clearBtn.addEventListener('click', () => {
  chrome.runtime.sendMessage({ type: 'clear_jobs' }, () => loadState());
});

loadState();
