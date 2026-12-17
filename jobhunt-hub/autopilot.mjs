import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runFeedPostsScan } from './feed-scraper.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(__dirname, 'data');
const STATE_FILE = path.join(DATA_DIR, 'autopilot_state.json');
const APPS_FILE = path.join(DATA_DIR, 'applications.json');
const ROOT_DIR = path.resolve(__dirname, '..');
const COMPANIES_CSV = path.join(ROOT_DIR, 'maroc-it-500-entreprises.csv');

const BRIDGE_URL = 'http://127.0.0.1:3847';
const MAILPULSE_URL = 'http://127.0.0.1:3849';

const BLACKLIST_RE = /\b(directeur|director|vp|chief|pfe\s*2027|stagiaire|stage\s*pfe|commercial|technico-commercial|comptable|chauffeur|médecin|infirmier|juriste|ressources\s*humaines|rh|recruteur|vendeur|magasinier|hôtesse|cuisine|nettoyage)\b/i;
const IT_DISCIPLINE_RE = /\b(informatique|it|si\b|syst[èe]me|software|d[ée]velopp|develop|ing[ée]nieur|engineer|full[\s-]*stack|java|spring|angular|react|node|python|django|\.net|c#|php|symfony|web|mobile|cloud|devops|data|bi\b|sql|ia\b|ai\b|cyber|s[ée]curit[ée]|r[ée]seau|infra|erp|sap|odoo|salesforce|servicenow|qa\b|test|automation|support\s*n[12]|exploitation|digital|tech)\b/i;
const POSITIVE_TERMS = [
  { re: /\b(java|spring\s*boot|j2ee|jee)\b/i, pts: 18 },
  { re: /\b(angular|typescript|javascript)\b/i, pts: 15 },
  { re: /\b(react|next\.?js|node\.?js|nestjs|vue)\b/i, pts: 14 },
  { re: /\b(full[\s-]*stack|software\s*engineer|d[ée]veloppeur|ing[ée]nieur\s*informatique|ing[ée]nieur\s*[ée]tudes)\b/i, pts: 15 },
  { re: /\b(informatique|syst[èe]me\s*d'information|\bsi\b|\bit\b|digital|logiciel)\b/i, pts: 12 },
  { re: /\b(junior|d[ée]butant|jeune\s*dipl[ôo]m[ée]|0\s*[-à]\s*2|1\s*[-à]\s*3)\b/i, pts: 14 },
  { re: /\b(docker|kubernetes|ci\/cd|devops|cloud|aws|azure|gcp|linux|infra|r[ée]seau)\b/i, pts: 12 },
  { re: /\b(python|django|fastapi|ia|ai|llm|data|bi\b|sql|cyber|s[ée]curit[ée]|qa|test|erp|odoo|salesforce|servicenow|\.net|php)\b/i, pts: 12 },
  { re: /\b(casablanca|rabat|sal[ée]|t[ée]mara|maroc|morocco|hybrid|remote)\b/i, pts: 8 },
];

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
}

function todayStr() {
  return new Date().toISOString().slice(0, 10);
}

function defaultState() {
  return {
    enabled: true,
    mode: 'autopilot_safe', // autopilot_safe | semi_auto
    atsMode: 'inject_1pt', // clean_ats | inject_1pt
    minAutoScore: 30,
    minQueueScore: 25,
    windowStartHour: 8.5, // 08:30
    windowEndHour: 19.5,  // 19:30
    intervalMin: 30,
    maxLinkedInPerDay: 15,
    maxReKrutePerDay: 10,
    maxMailPulsePerDay: 5,
    today: todayStr(),
    countsToday: { linkedin: 0, rekrute: 0, mailpulse: 0, scans: 0 },
    circuitBreaker: { tripped: false, reason: '' },
    running: false,
    lastScanAt: null,
    nextScanAt: null,
    logs: [],
    queue: [],
    mailPulseSentEmails: [],
  };
}

export function loadState() {
  ensureDataDir();
  let st = defaultState();
  if (fs.existsSync(STATE_FILE)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
      st = { ...st, ...parsed, countsToday: { ...st.countsToday, ...(parsed.countsToday || {}) } };
    } catch {}
  }
  if (st.today !== todayStr()) {
    st.today = todayStr();
    st.countsToday = { linkedin: 0, rekrute: 0, mailpulse: 0, scans: 0 };
    st.circuitBreaker = { tripped: false, reason: '' };
  }
  return st;
}

export function saveState(st) {
  ensureDataDir();
  if (st.logs.length > 80) st.logs = st.logs.slice(0, 80);
  fs.writeFileSync(STATE_FILE, JSON.stringify(st, null, 2), 'utf8');
}

function addLog(st, level, message) {
  st.logs.unshift({
    at: new Date().toISOString(),
    level,
    message,
  });
  saveState(st);
}

function isWithinMoroccoWindow(st) {
  // Morocco UTC+1
  const now = new Date();
  const ma = new Date(now.getTime() + 3600 * 1000);
  const h = ma.getUTCHours() + ma.getUTCMinutes() / 60;
  return h >= st.windowStartHour && h <= st.windowEndHour;
}

export function scoreJob(title, company, text = '') {
  const hay = `${title || ''} ${company || ''} ${text || ''}`;
  if (BLACKLIST_RE.test(title || '')) return 10;
  if (!IT_DISCIPLINE_RE.test(hay)) return 15;
  let score = 32;
  for (const item of POSITIVE_TERMS) {
    if (item.re.test(hay)) score += item.pts;
  }
  return Math.max(30, Math.min(98, score));
}

function getExistingUrlsAndIds() {
  const urls = new Set();
  const ids = new Set();
  if (fs.existsSync(APPS_FILE)) {
    try {
      const apps = JSON.parse(fs.readFileSync(APPS_FILE, 'utf8'));
      for (const a of apps) {
        if (a.url) {
          urls.add(a.url.split('?')[0]);
          const li = a.url.match(/\/view\/(\d+)/);
          if (li) ids.add(`li:${li[1]}`);
          const rk = a.url.match(/-(\d+)\.html/);
          if (rk) ids.add(`rk:${rk[1]}`);
        }
      }
    } catch {}
  }
  return { urls, ids };
}

function appendApplication(app) {
  let apps = [];
  if (fs.existsSync(APPS_FILE)) {
    try { apps = JSON.parse(fs.readFileSync(APPS_FILE, 'utf8')); } catch {}
  }
  apps.unshift({
    id: `auto-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    followUpAt: '',
    ...app,
  });
  fs.writeFileSync(APPS_FILE, JSON.stringify(apps, null, 2), 'utf8');
}

async function bridgeCmd(action, tabId, params = {}) {
  const res = await fetch(`${BRIDGE_URL}/command`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, tabId, params }),
  });
  return res.json();
}

async function getActiveBridgeTab() {
  try {
    const res = await fetch(`${BRIDGE_URL}/tabs`);
    if (!res.ok) return null;
    const data = await res.json();
    const tabs = data.result || [];
    // Prefer an active http(s) tab that is NOT JobHunt OS (3860) so we don't overwrite the user's dashboard
    const activeOther = tabs.find((t) => t.active && /^https?:/i.test(t.url || '') && !(t.url || '').includes('127.0.0.1:3860'));
    const anyLiRk = tabs.find((t) => (t.url || '').includes('linkedin.com') || (t.url || '').includes('rekrute.com'));
    return activeOther || anyLiRk || tabs.find((t) => t.active) || tabs[0] || null;
  } catch {
    return null;
  }
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function humanDelay() {
  return sleep(1800 + Math.floor(Math.random() * 1800));
}

async function scanLinkedInFresh(tabId) {
  await bridgeCmd('focus_tab', tabId, {});
  await sleep(500);
  const windows = [
    { label: '1h', tpr: 'r3600' },
    { label: '24h', tpr: 'r86400' },
    { label: '7j', tpr: 'r604800' },
  ];
    const found = [];
    const seen = new Set();
    for (const w of windows) {
      const searchUrl = `https://www.linkedin.com/jobs/search/?location=Morocco&geoId=102787409&f_AL=true&f_TPR=${w.tpr}&sortBy=DD`;
      await bridgeCmd('navigate', tabId, { url: searchUrl });
      await sleep(4200);
      const page = await bridgeCmd('get_page', tabId);
      const txt = page.result?.text || '';
      if (/security verification|captcha|unusual activity|checkpoint/i.test(txt)) {
        return { tripped: true, reason: 'LinkedIn security checkpoint détecté — pause anti-ban activée.' };
      }
      const els = page.result?.elements || [];
      for (const e of els) {
        if (e.tag !== 'a' || !e.href) continue;
        const m = e.href.match(/\/jobs\/view\/(\d+)/) || e.href.match(/currentJobId=(\d+)/);
        if (!m) continue;
        const label = (e.label || '').replace(/\s+/g, ' ').trim();
        if (!label || /activate premium|voir plus|lancer 4k|how promoted|how ai/i.test(label)) continue;
        if (seen.has(m[1])) continue;
        seen.add(m[1]);
        found.push({
          id: m[1],
          key: `li:${m[1]}`,
          source: 'LinkedIn',
          title: label.slice(0, 90),
          company: 'LinkedIn Easy Apply',
          city: 'Maroc',
          url: `https://www.linkedin.com/jobs/view/${m[1]}/`,
          score: scoreJob(label, '', label),
        });
      }
      // Support new LinkedIn Jobs UI where cards are div[role="button"] without <a href>
      const cardDivs = els.filter(
        (e) =>
          e.tag === 'div' &&
          e.type === 'button' &&
          (e.label || '').length > 20 &&
          !/\b(Applied|Candidature envoyée|Activate Premium|Sort by)\b/i.test(e.label || '') &&
          scoreJob(e.label || '', '', e.label || '') >= 30
      );
      for (const card of cardDivs.slice(0, 5)) {
        await bridgeCmd('click', tabId, { agentId: card.agentId }).catch(() => {});
        await sleep(1400);
        const cur = await bridgeCmd('get_page', tabId).catch(() => null);
        const curUrl = cur?.result?.url || '';
        const m = curUrl.match(/currentJobId=(\d+)/) || curUrl.match(/\/jobs\/view\/(\d+)/);
        if (m && !seen.has(m[1])) {
          seen.add(m[1]);
          const label = (card.label || '').replace(/\s+/g, ' ').trim();
          found.push({
            id: m[1],
            key: `li:${m[1]}`,
            source: 'LinkedIn',
            title: label.slice(0, 90),
            company: 'LinkedIn Easy Apply',
            city: 'Maroc',
            url: `https://www.linkedin.com/jobs/view/${m[1]}/`,
            score: scoreJob(label, '', label),
          });
        }
      }
      if (found.length >= 5) return { tripped: false, window: w.label, jobs: found };
    }
    return { tripped: false, window: '7j', jobs: found };
}

async function scanReKruteFresh(tabId) {
  await bridgeCmd('focus_tab', tabId, {});
  await sleep(400);
  const queries = [
    'https://www.rekrute.com/offres.html?s=1&p=1&o=1&keyword=informatique',
    'https://www.rekrute.com/offres.html?s=1&p=1&o=1&keyword=ingenieur',
    'https://www.rekrute.com/offres.html?s=1&p=1&o=1&keyword=developpeur',
  ];
  const found = [];
  const seen = new Set();
  for (const url of queries) {
    await bridgeCmd('navigate', tabId, { url });
    await sleep(3600);
    const page = await bridgeCmd('get_page', tabId);
    const txt = page.result?.text || '';
    if (/CDbException|CDbConnection failed/i.test(txt)) {
      return { down: true, jobs: found };
    }
    const els = page.result?.elements || [];
    for (const e of els) {
      if (e.tag !== 'a' || !e.href) continue;
      const m = e.href.match(/offre-emploi-.*-(\d+)\.html/);
      if (!m) continue;
      const label = (e.label || '').replace(/\s+/g, ' ').trim();
      if (!label || /lancer 4k/i.test(label)) continue;
      if (seen.has(m[1])) continue;
      seen.add(m[1]);
      found.push({
        id: m[1],
        key: `rk:${m[1]}`,
        source: 'ReKrute',
        title: label.slice(0, 95),
        company: 'ReKrute IT',
        city: 'Maroc',
        url: e.href.split('?')[0],
        score: scoreJob(label, '', label),
      });
    }
  }
  return { down: false, jobs: found };
}

async function autoApplyLinkedIn(tabId, job) {
  await bridgeCmd('navigate', tabId, { url: job.url });
  await sleep(3500);
  const pre = await bridgeCmd('get_page', tabId);
  const preTxt = pre.result?.text || '';
  if (/Application submitted|Applied\b|Candidature envoyée/i.test(preTxt.slice(0, 1200))) return 'already';
  const easyBtn = (pre.result?.elements || []).find((e) => e.tag === 'button' && /^(Easy Apply|Candidature simplifiée)$/i.test((e.label || '').trim()));
  if (!easyBtn) return 'no_button';
  await bridgeCmd('click', tabId, { agentId: easyBtn.agentId });
  await humanDelay();

  for (let step = 1; step <= 9; step++) {
    const p = await bridgeCmd('get_page', tabId);
    const txt = p.result?.text || '';
    const els = p.result?.elements || [];
    if (/Your application was sent|Application submitted|Candidature envoyée/i.test(txt)) return 'submitted';

    for (const e of els) {
      if (e.tag === 'input' && (e.type === 'text' || e.type === 'number') && !e.value && !/search/i.test(e.label || '')) {
        const val = /salaire|salary|prétention/i.test(txt) ? '10000' : '1';
        await bridgeCmd('type', tabId, { agentId: e.agentId, text: val });
        await sleep(250);
      }
      if (e.tag === 'select' && (!e.value || /select an option|sélectionner/i.test(e.value))) {
        const val = /fran/i.test(e.label || '') ? 'Natif ou bilingue' : (/anglais|english/i.test(e.label || '') ? 'Professionnel' : 'Yes');
        await bridgeCmd('select', tabId, { agentId: e.agentId, value: val });
        await sleep(250);
      }
    }
    if (/J'accepte|avis de confidentialité|privacy/i.test(txt)) {
      await bridgeCmd('click', tabId, { selector: 'input[type="checkbox"]' });
      await sleep(250);
    }

    const sub = els.find((e) => e.tag === 'button' && /^(Submit application|Envoyer la candidature)$/i.test((e.label || '').trim()));
    if (sub) { await bridgeCmd('click', tabId, { agentId: sub.agentId }); await sleep(3200); continue; }
    const rev = els.find((e) => e.tag === 'button' && /^(Review|Vérifier)$/i.test((e.label || '').trim()));
    if (rev) { await bridgeCmd('click', tabId, { agentId: rev.agentId }); await humanDelay(); continue; }
    const nxt = els.find((e) => e.tag === 'button' && /^(Next|Suivant)$/i.test((e.label || '').trim()));
    if (nxt) { await bridgeCmd('click', tabId, { agentId: nxt.agentId }); await humanDelay(); continue; }
    return 'needs_review';
  }
  return 'needs_review';
}

async function autoApplyReKrute(tabId, job) {
  await bridgeCmd('navigate', tabId, { url: job.url });
  await sleep(3200);
  const pre = await bridgeCmd('get_page', tabId);
  const txt = pre.result?.text || '';
  if (/QUESTIONS DU RECRUTEUR/i.test(txt)) return 'needs_review';
  const btn = (pre.result?.elements || []).find((e) => e.tag === 'input' && /Envoyer mon CV/i.test(e.value || e.label || ''));
  if (!btn) return /Déjà postulé|Candidature envoyée/i.test(txt) ? 'already' : 'no_button';
  await bridgeCmd('click', tabId, { agentId: btn.agentId });
  await sleep(3200);
  const post = await bridgeCmd('get_page', tabId);
  const still = (post.result?.elements || []).some((e) => e.tag === 'input' && /Envoyer mon CV/i.test(e.value || e.label || ''));
  return still ? 'needs_review' : 'submitted';
}

export function getMailPulseDailyBatch(limit = 5) {
  const st = loadState();
  if (!fs.existsSync(COMPANIES_CSV)) return [];
  const raw = fs.readFileSync(COMPANIES_CSV, 'utf8').split(/\r?\n/).filter(Boolean);
  const sentSet = new Set(st.mailPulseSentEmails || []);
  const out = [];
  for (let i = 1; i < raw.length && out.length < limit; i++) {
    const cols = raw[i].split(';').length > 3 ? raw[i].split(';') : raw[i].split(',');
    const line = raw[i];
    const emailMatch = line.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
    if (!emailMatch) continue;
    const email = emailMatch[0].toLowerCase();
    if (sentSet.has(email)) continue;
    const company = (cols[1] || cols[0] || 'Entreprise IT').replace(/^"|"$/g, '').trim();
    const city = (cols[3] || 'Casablanca / Rabat').replace(/^"|"$/g, '').trim();
    out.push({
      company,
      city,
      email,
      subject: `Candidature Ingénieur d'État IT Full-Stack (Java / Angular / React · Ex-OCP) — Akram Benlyazidi Hassani`,
      body: `Bonjour l'équipe recrutement ${company},\n\nIngénieur d'État en Informatique diplômé de l'EMSI (stages PFE & PFA chez OCP Group en Java / Spring Boot, Angular, React, Docker & CI/CD), je suis très intéressé par les projets technologiques de ${company}.\n\nJe suis disponible immédiatement en CDI (${city}) et serais ravi d'échanger avec vous.\n\nBien cordialement,\nAkram Benlyazidi Hassani\n+212 6 79 28 89 93\nLinkedIn : https://www.linkedin.com/in/akram-benlyazidihassani-639820455/\nGitHub : https://github.com/akrambenlyazidihassani-create`,
    });
  }
  return out;
}

let schedulerTimer = null;

export function scheduleNextScan() {
  clearTimeout(schedulerTimer);
  const st = loadState();
  if (!st.enabled) {
    st.nextScanAt = null;
    saveState(st);
    return;
  }
  // Jitter between 27 and 34 minutes (anti-ban)
  const jitterMin = Math.max(10, (st.intervalMin || 30) - 3 + Math.floor(Math.random() * 8));
  const ms = jitterMin * 60 * 1000;
  st.nextScanAt = new Date(Date.now() + ms).toISOString();
  saveState(st);
  schedulerTimer = setTimeout(() => {
    runAutopilotScan({ manual: false }).catch(() => {});
  }, ms);
}

export async function runAutopilotScan({ manual = false } = {}) {
  const st = loadState();
  if (st.running) return { ok: false, error: 'Un scan est déjà en cours.' };
  if (st.circuitBreaker?.tripped && !manual) {
    return { ok: false, error: `Coupe-circuit actif : ${st.circuitBreaker.reason}` };
  }
  if (!manual && !isWithinMoroccoWindow(st)) {
    addLog(st, 'info', 'Hors plage horaire Maroc (08h30–19h30) — scan reporté automatiquement.');
    scheduleNextScan();
    return { ok: true, skipped: 'outside_window' };
  }

  st.running = true;
  st.lastScanAt = new Date().toISOString();
  st.countsToday.scans += 1;
  if (manual) st.circuitBreaker = { tripped: false, reason: '' };
  addLog(st, 'info', `Démarrage scan #${st.countsToday.scans} (${manual ? 'Manuel' : 'Auto 30 min'}) — Mode ${st.mode}`);

  try {
    const tab = await getActiveBridgeTab();
    if (!tab) {
      addLog(st, 'warn', 'Chrome Bridge (3847) non connecté — aucun onglet détecté. Rechargez l’extension Chrome.');
      return { ok: false, error: 'Chrome Bridge non connecté.' };
    }

    const { urls, ids } = getExistingUrlsAndIds();
    const discovered = [];

    // 1. LinkedIn fresh scan (last 1h, Easy Apply)
    if (st.countsToday.linkedin < st.maxLinkedInPerDay) {
      const liRes = await scanLinkedInFresh(tab.id);
      if (liRes.tripped) {
        st.circuitBreaker = { tripped: true, reason: liRes.reason };
        addLog(st, 'error', liRes.reason);
      } else {
        addLog(st, 'info', `LinkedIn (1h Easy Apply) : ${liRes.jobs.length} offres trouvées.`);
        discovered.push(...liRes.jobs);
      }
    } else {
      addLog(st, 'info', `Plafond LinkedIn atteint (${st.countsToday.linkedin}/${st.maxLinkedInPerDay}).`);
    }

    // 2. ReKrute fresh scan
    if (!st.circuitBreaker.tripped && st.countsToday.rekrute < st.maxReKrutePerDay) {
      const rkRes = await scanReKruteFresh(tab.id);
      if (rkRes.down) {
        addLog(st, 'warn', 'ReKrute.com temporairement indisponible (CDbException) — réessai au prochain cycle.');
      } else {
        addLog(st, 'info', `ReKrute IT : ${rkRes.jobs.length} offres analysées.`);
        discovered.push(...rkRes.jobs);
      }
    }

    // 3. Deduplicate, score & route
    let autoApplied = 0;
    let queued = 0;
    for (const job of discovered) {
      if (ids.has(job.key) || urls.has(job.url)) continue;
      const floor = st.mode === 'autopilot_safe' ? Math.min(st.minAutoScore, st.minQueueScore) : st.minQueueScore;
      if (job.score < floor) continue;

      const canAuto = st.mode === 'autopilot_safe' && job.score >= st.minAutoScore;
      if (canAuto && job.source === 'LinkedIn' && st.countsToday.linkedin < st.maxLinkedInPerDay) {
        const res = await autoApplyLinkedIn(tab.id, job);
        if (res === 'submitted') {
          st.countsToday.linkedin += 1;
          autoApplied += 1;
          ids.add(job.key);
          appendApplication({
            company: job.company,
            role: job.title,
            city: job.city,
            source: 'LinkedIn',
            status: 'Postulé',
            matchScore: job.score,
            url: job.url,
            notes: `Autopilot 30 min (${st.atsMode}) · Soumis automatiquement`,
            appliedAt: todayStr(),
          });
          addLog(st, 'success', `[AUTO] LinkedIn Postulé : ${job.title} (score ${job.score})`);
        } else if (res === 'needs_review') {
          st.queue.unshift({ ...job, reason: 'Question spécifique détectée' });
          queued += 1;
        }
      } else if (canAuto && job.source === 'ReKrute' && st.countsToday.rekrute < st.maxReKrutePerDay) {
        const res = await autoApplyReKrute(tab.id, job);
        if (res === 'submitted') {
          st.countsToday.rekrute += 1;
          autoApplied += 1;
          ids.add(job.key);
          appendApplication({
            company: job.company,
            role: job.title,
            city: job.city,
            source: 'ReKrute',
            status: 'Postulé',
            matchScore: job.score,
            url: job.url,
            notes: `Autopilot 30 min (${st.atsMode}) · Soumis sur ReKrute`,
            appliedAt: todayStr(),
          });
          addLog(st, 'success', `[AUTO] ReKrute Postulé : ${job.title} (score ${job.score})`);
        } else if (res === 'needs_review') {
          st.queue.unshift({ ...job, reason: 'Questions recruteur sur ReKrute' });
          queued += 1;
        }
      } else {
        if (!st.queue.some((q) => q.key === job.key)) {
          st.queue.unshift({ ...job, reason: `Score ${job.score} (validation 1-clic)` });
          queued += 1;
        }
      }
    }

    if (st.queue.length > 40) st.queue = st.queue.slice(0, 40);
    addLog(st, 'info', `Fin scan : ${autoApplied} auto-postulée(s), ${queued} ajoutée(s) en file d’attente.`);

    // 4. LinkedIn Recent Feed & Posts scan (trié par Récent)
    let feedNew = 0;
    if (!st.circuitBreaker.tripped) {
      try {
        const feedRes = await runFeedPostsScan();
        if (feedRes?.ok) {
          feedNew = feedRes.newFound || 0;
          addLog(st, feedNew > 0 ? 'success' : 'info', `Fil d’actualité (Récent) : ${feedNew} nouveau(x) post(s) RH IT (${feedRes.withEmail || 0} avec email au total).`);
        }
      } catch (e) {
        addLog(st, 'warn', `Fil d’actualité (Récent) : ${e.message}`);
      }
    }

    return { ok: true, autoApplied, queued, discovered: discovered.length, feedNew };
  } catch (err) {
    addLog(st, 'error', `Erreur scan : ${err.message}`);
    return { ok: false, error: err.message };
  } finally {
    st.running = false;
    saveState(st);
    scheduleNextScan();
  }
}

export function initAutopilot() {
  const st = loadState();
  st.running = false;
  saveState(st);
  if (st.enabled) scheduleNextScan();
}
