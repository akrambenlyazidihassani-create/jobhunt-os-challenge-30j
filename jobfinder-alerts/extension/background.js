const DEFAULT_CONFIG = {
  enabled: true,
  intervalMinutes: 10,
  timeRange: 'r86400',
  keywords: 'Java OR Angular OR React OR Full-Stack OR Développeur OR Informatique',
  location: 'Morocco',
  candidate: {
    fullName: 'Akram Benlyazidi Hassani',
    firstName: 'Akram',
    lastName: 'Benlyazidi Hassani',
    email: 'akrambenlyazidihassani@gmail.com',
    phone: '0679288993',
    city: 'Rabat',
    linkedin: 'https://www.linkedin.com/in/akram-benlyazidihassani-639820455/',
    github: 'https://github.com/akrambenlyazidihassani-create',
  },
};

const CV_KEYWORDS = [
  'java', 'spring', 'spring boot', 'angular', 'react', 'typescript',
  'postgresql', 'mysql', 'docker', 'ci/cd', 'full-stack', 'fullstack',
  'junior', 'développeur', 'ingénieur', 'software', 'informatique',
  'rabat', 'casablanca', 'scrum', 'rest', 'microservices', 'cloud',
];

function scoreJob(job) {
  const haystack = `${job.title || ''} ${job.company || ''} ${job.location || ''} ${job.snippet || ''}`.toLowerCase();
  let hits = 0;
  for (const kw of CV_KEYWORDS) {
    if (haystack.includes(kw)) hits += 1;
  }
  return Math.min(99, 45 + hits * 9);
}

async function getConfig() {
  const { config } = await chrome.storage.local.get(['config']);
  return { ...DEFAULT_CONFIG, ...(config || {}) };
}

async function scheduleAlarm() {
  const cfg = await getConfig();
  await chrome.alarms.clear('jobfinder-scan');
  if (cfg.enabled) {
    chrome.alarms.create('jobfinder-scan', {
      periodInMinutes: Math.max(5, Number(cfg.intervalMinutes || 10)),
    });
  }
}

function waitForTabLoad(tabId, timeoutMs = 10000) {
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      chrome.tabs.onUpdated.removeListener(onUpdated);
      resolve();
    }, timeoutMs);

    function onUpdated(id, info) {
      if (id === tabId && info.status === 'complete') {
        clearTimeout(timer);
        chrome.tabs.onUpdated.removeListener(onUpdated);
        setTimeout(resolve, 1500);
      }
    }
    chrome.tabs.onUpdated.addListener(onUpdated);
  });
}

function decodeHtml(str) {
  return String(str || '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

async function scanLinkedInViaTab(cfg) {
  const timeRange = cfg.timeRange || 'r86400';
  const searchUrl =
    `https://www.linkedin.com/jobs/search/?keywords=${encodeURIComponent(cfg.keywords)}` +
    `&location=${encodeURIComponent(cfg.location)}&geoId=102787409&f_TPR=${encodeURIComponent(timeRange)}&sortBy=DD`;
  let tab = null;
  try {
    tab = await chrome.tabs.create({ url: searchUrl, active: false });
    await waitForTabLoad(tab.id, 10000);
    try {
      await chrome.tabs.sendMessage(tab.id, { type: 'ping' });
    } catch {
      await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['content.js'] });
    }
    const res = await chrome.tabs.sendMessage(tab.id, { type: 'extract_jobs', source: 'LinkedIn' });
    return { jobs: res?.jobs || [], error: null };
  } catch (err) {
    console.warn('[jobfinder] LinkedIn tab fallback failed:', err.message);
    return { jobs: [], error: `Tab fallback: ${err.message}` };
  } finally {
    if (tab?.id) {
      try { await chrome.tabs.remove(tab.id); } catch {}
    }
  }
}

async function fetchLinkedInJobs(cfg) {
  const timeRange = cfg.timeRange || 'r86400';
  const apiUrl =
    `https://www.linkedin.com/jobs-guest/jobs/api/seeMoreJobPostings/search` +
    `?keywords=${encodeURIComponent(cfg.keywords)}` +
    `&location=${encodeURIComponent(cfg.location)}` +
    `&geoId=102787409&f_TPR=${encodeURIComponent(timeRange)}&sortBy=DD&start=0`;

  try {
    const res = await fetch(apiUrl, { credentials: 'omit', redirect: 'follow' });
    if (!res.ok) {
      // Guest API rate-limited (e.g. HTTP 429) -> use logged-in Chrome tab fallback
      return scanLinkedInViaTab(cfg);
    }
    const html = await res.text();
    const blocks = html.split(/<div[^>]*class="[^"]*base-card[^"]*"/).slice(1);
    const jobs = [];
    const seen = new Set();

    for (const block of blocks) {
      const titleMatch = block.match(/base-search-card__title[^>]*>([\s\S]*?)<\/h3>/);
      const companyMatch = block.match(/base-search-card__subtitle[^>]*>([\s\S]*?)<\/h4>/);
      const locMatch = block.match(/job-search-card__location[^>]*>([\s\S]*?)<\/span>/);
      const linkMatch = block.match(/href="(https:\/\/[^"]*linkedin\.com\/jobs\/view\/[^"]+)"/);
      const timeTagMatch = block.match(/<time([^>]*)>([\s\S]*?)<\/time>/);
      const dtAttr = timeTagMatch?.[1]?.match(/datetime="(\d{4}-\d{2}-\d{2})/)?.[1] || '';

      if (!linkMatch || !titleMatch) continue;
      const rawUrl = linkMatch[1].split('?')[0];
      const idMatch = rawUrl.match(/(\d+)(?:\/)?$/);
      const url = idMatch ? `https://www.linkedin.com/jobs/view/${idMatch[1]}/` : rawUrl;
      if (seen.has(url)) continue;
      seen.add(url);

      const title = decodeHtml(titleMatch[1].replace(/<[^>]+>/g, ''));
      const company = decodeHtml((companyMatch?.[1] || 'Company on LinkedIn').replace(/<[^>]+>/g, ''));
      const location = decodeHtml((locMatch?.[1] || 'Morocco').replace(/<[^>]+>/g, ''));
      const posted = decodeHtml((timeTagMatch?.[2] || '').replace(/<[^>]+>/g, ''));
      const postedDate = dtAttr || new Date().toISOString().slice(0, 10);

      jobs.push({
        source: 'LinkedIn',
        title,
        company,
        location: posted ? `${location} · ${posted}` : location,
        postedDate,
        postedText: posted || postedDate,
        easyApply: true,
        url,
        snippet: `${title} ${company} ${location}`,
      });
    }
    if (jobs.length === 0) {
      return scanLinkedInViaTab(cfg);
    }
    return { jobs, error: null };
  } catch (err) {
    console.warn('[jobfinder] LinkedIn fetch failed:', err.message);
    return scanLinkedInViaTab(cfg);
  }
}

async function scanReKruteViaTab() {
  let tab = null;
  try {
    tab = await chrome.tabs.create({ url: 'https://www.rekrute.com/offres-emploi-informatique-24.html', active: false });
    await waitForTabLoad(tab.id);
    try {
      await chrome.tabs.sendMessage(tab.id, { type: 'ping' });
    } catch {
      await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['content.js'] });
    }
    const res = await chrome.tabs.sendMessage(tab.id, { type: 'extract_jobs', source: 'ReKrute' });
    return res?.jobs || [];
  } catch (err) {
    console.warn('[jobfinder] ReKrute tab scan failed:', err.message);
    return [];
  } finally {
    if (tab?.id) {
      try { await chrome.tabs.remove(tab.id); } catch {}
    }
  }
}

async function fetchReKruteJobs() {
  try {
    const res = await fetch('https://www.rekrute.com/offres-emploi-informatique-24.html');
    if (!res.ok) return scanReKruteViaTab();
    const html = await res.text();
    const matches = [...html.matchAll(/<a[^>]*href="([^"]*offre-emploi[^"]+)"[^>]*>([\s\S]*?)<\/a>/g)];
    const jobs = [];
    const seen = new Set();
    for (const m of matches) {
      if (jobs.length >= 20) break;
      const href = m[1].startsWith('http') ? m[1] : `https://www.rekrute.com${m[1]}`;
      const title = decodeHtml(m[2].replace(/<[^>]+>/g, ''));
      if (!title || title.length < 6 || /lancer 4k/i.test(title) || seen.has(href)) continue;
      seen.add(href);
      const around = html.slice(m.index || 0, (m.index || 0) + 900);
      const dm = around.match(/(\d{2})\/(\d{2})\/(\d{4})/);
      const postedDate = dm ? `${dm[3]}-${dm[2]}-${dm[1]}` : new Date().toISOString().slice(0, 10);
      jobs.push({
        source: 'ReKrute',
        title,
        company: 'ReKrute Maroc',
        location: 'Morocco',
        postedDate,
        postedText: dm ? dm[0] : postedDate,
        easyApply: true,
        url: href.split('?')[0],
        snippet: title,
      });
    }
    return jobs.length ? jobs : scanReKruteViaTab();
  } catch {
    return scanReKruteViaTab();
  }
}

async function runScan() {
  const cfg = await getConfig();
  const timeRange = cfg.timeRange || 'r86400';
  const timeLabels = { r3600: 'Last Hour', r86400: 'Today (24h)', r604800: 'This Week' };
  const timeLabel = timeLabels[timeRange] || 'Today (24h)';

  const [liResult, rkJobs] = await Promise.all([
    fetchLinkedInJobs(cfg),
    fetchReKruteJobs(),
  ]);
  const liJobs = liResult.jobs || [];

  const incoming = [...liJobs, ...rkJobs].map((j) => ({
    ...j,
    score: scoreJob(j),
    discoveredAt: new Date().toISOString(),
  }));

  const data = await chrome.storage.local.get(['jobs', 'seenUrls']);
  const existingJobs = data.jobs || [];
  const seen = new Set(data.seenUrls || []);
  const newlyFound = [];

  for (const job of incoming) {
    if (!job.url || seen.has(job.url)) continue;
    seen.add(job.url);
    newlyFound.push(job);
  }

  const merged = [...newlyFound, ...existingJobs].slice(0, 80);
  await chrome.storage.local.set({
    jobs: merged,
    seenUrls: Array.from(seen).slice(-500),
    lastScanAt: new Date().toISOString(),
    unreadCount: (data.unreadCount || 0) + newlyFound.length,
  });

  if (newlyFound.length > 0) {
    chrome.action.setBadgeText({ text: String(Math.min(99, newlyFound.length)) });
    chrome.action.setBadgeBackgroundColor({ color: '#dc2626' });

    const top = newlyFound[0];
    chrome.notifications.create(`jf-${Date.now()}`, {
      type: 'basic',
      iconUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
      title: `${newlyFound.length} New IT Job(s) in Morocco (${timeLabel})`,
      message: `${top.title} @ ${top.company || top.source} (${top.score}% match)`,
      priority: 2,
    });
  }

  return {
    ok: true,
    found: incoming.length,
    liCount: liJobs.length,
    liError: liResult.error || null,
    rkCount: rkJobs.length,
    newCount: newlyFound.length,
    jobs: merged,
  };
}

async function startAssistedApply(jobUrl) {
  const cfg = await getConfig();
  const tab = await chrome.tabs.create({ url: jobUrl, active: true });
  await waitForTabLoad(tab.id);
  try {
    await chrome.tabs.sendMessage(tab.id, { type: 'ping' });
  } catch {
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['content.js'] });
  }
  return chrome.tabs.sendMessage(tab.id, {
    type: 'assisted_apply',
    candidate: cfg.candidate,
  });
}

chrome.runtime.onInstalled.addListener(() => {
  scheduleAlarm();
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === 'jobfinder-scan') {
    runScan();
  }
});

chrome.notifications.onClicked.addListener(async () => {
  const { jobs = [] } = await chrome.storage.local.get(['jobs']);
  if (jobs[0]?.url) {
    chrome.tabs.create({ url: jobs[0].url, active: true });
  }
});

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  (async () => {
    if (msg.type === 'get_state') {
      const cfg = await getConfig();
      const data = await chrome.storage.local.get(['jobs', 'lastScanAt', 'unreadCount']);
      chrome.action.setBadgeText({ text: '' });
      await chrome.storage.local.set({ unreadCount: 0 });
      return { ok: true, config: cfg, jobs: data.jobs || [], lastScanAt: data.lastScanAt || null };
    }
    if (msg.type === 'save_config') {
      const cfg = { ...(await getConfig()), ...(msg.config || {}) };
      await chrome.storage.local.set({ config: cfg });
      await scheduleAlarm();
      return { ok: true, config: cfg };
    }
    if (msg.type === 'scan_now') {
      if (msg.config) {
        const cfg = { ...(await getConfig()), ...msg.config };
        await chrome.storage.local.set({ config: cfg });
        await scheduleAlarm();
      }
      return runScan();
    }
    if (msg.type === 'apply_job') {
      return startAssistedApply(msg.url);
    }
    if (msg.type === 'clear_jobs') {
      await chrome.storage.local.set({ jobs: [], seenUrls: [], unreadCount: 0 });
      return { ok: true };
    }
    return { ok: false, error: 'Unknown message' };
  })()
    .then((res) => sendResponse(res))
    .catch((err) => sendResponse({ ok: false, error: err.message }));
  return true;
});
