import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(__dirname, 'data');
const LEADS_FILE = path.join(DATA_DIR, 'feed_leads.json');
const BRIDGE_URL = 'http://127.0.0.1:3847';

const HIRING_RE = /\b(recrute|recrutons|recrutement|hiring|we are hiring|nous recherchons|on recherche|opportunit[ée]|offre d'emploi|poste [àa] pourvoir|cdi|envoyez votre cv|postulez|candidature|rejoignez|talent acquisition)\b/i;

const CV_SKILLS = [
  { name: 'Java / Spring Boot', re: /\b(java|spring\s*boot|j2ee|jee|hibernate)\b/i, pts: 16 },
  { name: 'Angular / TS', re: /\b(angular|typescript)\b/i, pts: 14 },
  { name: 'React / Node.js', re: /\b(react|next\.?js|node\.?js|nestjs|vue)\b/i, pts: 14 },
  { name: 'Full-Stack / Software', re: /\b(full[\s-]*stack|software\s*engineer|d[ée]veloppeur|ing[ée]nieur\s*informatique|ing[ée]nieur\s*[ée]tudes)\b/i, pts: 14 },
  { name: 'Cloud / DevOps / Docker', re: /\b(docker|kubernetes|k8s|ci\/cd|devops|cloud|aws|azure|gcp|linux)\b/i, pts: 12 },
  { name: 'Python / IA / Data', re: /\b(python|django|fastapi|rag|llm|ia\b|ai\b|data|bi\b|sql|postgresql|mysql)\b/i, pts: 12 },
  { name: 'IT / SI / QA / ERP', re: /\b(informatique|\bit\b|\bsi\b|qa\b|test|automation|cyber|r[ée]seau|infra|erp|odoo|salesforce|servicenow|\.net|php)\b/i, pts: 10 },
  { name: 'Junior / Maroc', re: /\b(junior|d[ée]butant|jeune\s*dipl[ôo]m[ée]|casablanca|rabat|maroc|morocco|hybrid|remote)\b/i, pts: 8 },
];

function ensureDir() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
}

export function loadFeedLeads() {
  ensureDir();
  if (!fs.existsSync(LEADS_FILE)) {
    return { lastScrapedAt: null, leads: [] };
  }
  try {
    return JSON.parse(fs.readFileSync(LEADS_FILE, 'utf8'));
  } catch {
    return { lastScrapedAt: null, leads: [] };
  }
}

export function saveFeedLeads(store) {
  ensureDir();
  fs.writeFileSync(LEADS_FILE, JSON.stringify(store, null, 2), 'utf8');
}

function scorePostAgainstCv(text) {
  let score = 22;
  const matchedSkills = [];
  for (const s of CV_SKILLS) {
    if (s.re.test(text)) {
      score += s.pts;
      matchedSkills.push(s.name);
    }
  }
  if (matchedSkills.filter((s) => s !== 'Junior / Maroc').length === 0) return { score: 15, matchedSkills: [] };
  return { score: Math.min(98, score), matchedSkills };
}

function extractEmails(text) {
  const matches = text.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g) || [];
  return [...new Set(matches.map((e) => e.toLowerCase()).filter((e) => !/linkedin\.com|example\.com/i.test(e)))];
}

function parseAgeMinutes(postedAgo) {
  const s = (postedAgo || '').toLowerCase().trim();
  if (!s) return null;
  if (/^(just now|now|à l'instant|0\s*m)/.test(s)) return 0;
  let m = s.match(/(\d+)\s*(?:m|min)\b/);
  if (m) return parseInt(m[1], 10);
  m = s.match(/(\d+)\s*(?:h|hr)\b/);
  if (m) return parseInt(m[1], 10) * 60;
  m = s.match(/(\d+)\s*(?:d|j)\b/);
  if (m) return parseInt(m[1], 10) * 1440;
  m = s.match(/(\d+)\s*(?:w|sem)\b/);
  if (m) return parseInt(m[1], 10) * 10080;
  m = s.match(/(\d+)\s*mo\b/);
  if (m) return parseInt(m[1], 10) * 43200;
  return null;
}

function hasDirectPostsOlderThan(rawText, maxMinutes = 60) {
  const chunks = (rawText || '')
    .split(/(?=\bFeed post(?:\s+number)?\b|\bPublication du fil\b)/i)
    .map((c) => c.replace(/\s+/g, ' ').trim())
    .filter((c) => c.length > 90);
  if (chunks.length < 4) return false;
  const tailChunks = chunks.slice(-4);
  let olderDirect = 0;
  for (const chunk of tailChunks) {
    if (REACTION_RE.test(chunk.slice(0, 220))) continue; // ignore old original posts surfaced by a recent reaction
    const tm = chunk.match(/\b(\d+\s*(?:m|min|h|hr|d|j|w|sem|mo)\b|just now|now|à l'instant)/i);
    if (!tm) continue;
    const mins = parseAgeMinutes(tm[0]);
    if (mins !== null && mins > maxMinutes) olderDirect += 1;
  }
  return olderDirect >= 2;
}

const REACTION_RE = /\b(likes?\s+this|loves?\s+this|reposted(?:\s+this)?|supports?\s+this|commented\s+on\s+this|celebrates?\s+this|finds?\s+this\s+insightful|a\s+aim[ée]|a\s+ador[ée]|a\s+republi[ée]|soutient|a\s+comment[ée])\b/i;

function parsePostsFromPageText(rawText, sourceLabel, defaultUrl, maxAgeMinutes = 30, allowRecentReactions = false) {
  const leads = [];
  const chunks = (rawText || '')
    .split(/(?=\bFeed post(?:\s+number)?\b|\bPublication du fil\b)/i)
    .map((c) => c.replace(/\s+/g, ' ').trim())
    .filter((c) => c.length > 90);

  for (const chunk of chunks) {
    if (!HIRING_RE.test(chunk)) continue;
    const { score, matchedSkills } = scorePostAgainstCv(chunk);
    if (score < 30) continue;

    const isReaction = REACTION_RE.test(chunk.slice(0, 220));
    const timeMatch = chunk.match(/\b(\d+\s*(?:m|min|h|hr|d|j|w|sem|mo)\b|just now|now|à l'instant|il y a \d+\s*(?:min|h|j|sem))/i);
    const postedAgo = timeMatch ? timeMatch[0] : '';
    const ageMinutes = parseAgeMinutes(postedAgo);

    if (maxAgeMinutes) {
      if (allowRecentReactions && isReaction) {
        if (ageMinutes !== null && ageMinutes > 10080) continue; // cap reactions to <= 7 days
      } else if (ageMinutes === null || ageMinutes > maxAgeMinutes) {
        continue;
      }
    }

    const emails = extractEmails(chunk);
    const cleaned = chunk.replace(/^(Feed post(?:\s+number\s*\d+)?|Publication du fil|Follow|Suivre)\s*/i, '').trim();
    const authorMatch = cleaned.match(/^([A-ZÀ-Ÿ][a-zà-ÿ'-]+(?:\s+[A-ZÀ-Ÿa-zà-ÿ'-]+){0,3})/);
    const author = authorMatch ? authorMatch[1].trim() : 'Recruteur LinkedIn';
    const snippet = cleaned.slice(0, 460);
    const hash = crypto.createHash('sha1').update(snippet.slice(0, 140).toLowerCase()).digest('hex').slice(0, 12);

    leads.push({
      id: `post-${hash}`,
      source: isReaction ? `${sourceLabel} · Réaction` : sourceLabel,
      author,
      postedAgo: isReaction ? `Réaction (${postedAgo || 'récent'})` : (postedAgo || 'Récent'),
      ageMinutes: isReaction ? 0 : ageMinutes,
      score,
      matchedSkills,
      emails,
      snippet,
      url: defaultUrl,
      scrapedAt: new Date().toISOString(),
    });
  }
  return leads;
}

async function bridgeCmd(action, tabId, params = {}) {
  const res = await fetch(`${BRIDGE_URL}/command`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, tabId, params }),
  });
  return res.json();
}

async function getLinkedInTab() {
  const res = await fetch(`${BRIDGE_URL}/tabs`);
  if (!res.ok) return null;
  const tabs = (await res.json()).result || [];
  return (
    tabs.find((t) => t.active && (t.url || '').includes('linkedin.com')) ||
    tabs.find((t) => (t.url || '').includes('linkedin.com')) ||
    tabs.find((t) => t.active && !(t.url || '').includes('127.0.0.1:3860')) ||
    tabs[0] ||
    null
  );
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function ensureFeedSortedRecent(tabId) {
  const p = await bridgeCmd('get_page', tabId, { maxTextLength: 12000 });
  const txt = p.result?.text || '';
  if (/Sort by:\s*Recent|Trier par\s*:\s*R[ée]cents/i.test(txt)) return true;

  const sortEl = (p.result?.elements || []).find((e) => /Sort by:|Trier par/i.test(e.label || ''));
  if (sortEl) {
    await bridgeCmd('click', tabId, { agentId: sortEl.agentId }).catch(() => {});
  } else {
    await bridgeCmd('click', tabId, { text: 'Sort by: Top' }).catch(() => {});
  }
  await sleep(900);
  const clickRecent = await bridgeCmd('click', tabId, { text: 'Recent' }).catch(() => ({}));
  if (!clickRecent?.ok) {
    await bridgeCmd('click', tabId, { text: 'Récents' }).catch(() => {});
  }
  await sleep(3200);
  const pAfter = await bridgeCmd('get_page', tabId, { maxTextLength: 12000 });
  return /Sort by:\s*Recent|Trier par\s*:\s*R[ée]cents/i.test(pAfter.result?.text || '');
}

export async function runFeedPostsScan({ customKeywords, maxAgeMinutes = 60 } = {}) {
  const tab = await getLinkedInTab();
  if (!tab) return { ok: false, error: 'Chrome Bridge (3847) non connecté.' };

  await bridgeCmd('focus_tab', tab.id, {}).catch(() => {});
  await sleep(400);

  const kw =
    customKeywords ||
    'recrutement informatique maroc';
  const searchPostsUrl = `https://www.linkedin.com/search/results/content/?keywords=${encodeURIComponent(kw)}&sortBy=%22date_posted%22`;
  const recentFeedUrl = 'https://www.linkedin.com/feed/?sortBy=CHRONOLOGICAL';

  const freshLeads = [];

  // 1. Personal LinkedIn Feed explicitly sorted by Recent & deep-scrolled up to 60 min limit
  await bridgeCmd('navigate', tab.id, { url: recentFeedUrl });
  await sleep(4200);
  await ensureFeedSortedRecent(tab.id);

  let bestFeedPage = await bridgeCmd('get_page', tab.id, { maxTextLength: 90000 });
  for (let step = 0; step < 18; step++) {
    const curText = bestFeedPage.result?.text || '';
    if (step >= 5 && hasDirectPostsOlderThan(curText, maxAgeMinutes)) break;
    await bridgeCmd('scroll', tab.id, { y: 1400 }).catch(() => {});
    await sleep(1500);
    bestFeedPage = await bridgeCmd('get_page', tab.id, { maxTextLength: 90000 });
  }
  const postLinks2 = (bestFeedPage.result?.elements || []).filter((e) => e.tag === 'a' && /\/posts\/|\/feed\/update\//i.test(e.href || '')).map((e) => e.href);
  const parsed2 = parsePostsFromPageText(bestFeedPage.result?.text || '', `Fil Actualité (≤ ${maxAgeMinutes} min)`, recentFeedUrl, maxAgeMinutes, true);
  parsed2.forEach((item, idx) => {
    if (postLinks2[idx]) item.url = postLinks2[idx].split('?')[0];
  });
  freshLeads.push(...parsed2);

  // 2. LinkedIn Content Search sorted by Most Recent (date_posted, ≤ maxAgeMinutes) with multi-scroll
  await bridgeCmd('navigate', tab.id, { url: searchPostsUrl });
  await sleep(4000);
  for (let s = 0; s < 4; s++) {
    await bridgeCmd('scroll', tab.id, { y: 1400 }).catch(() => {});
    await sleep(1300);
  }
  const p1 = await bridgeCmd('get_page', tab.id, { maxTextLength: 90000 });
  const postLinks1 = (p1.result?.elements || []).filter((e) => e.tag === 'a' && /\/posts\/|\/feed\/update\//i.test(e.href || '')).map((e) => e.href);
  const parsed1 = parsePostsFromPageText(p1.result?.text || '', `LinkedIn Posts (≤ ${maxAgeMinutes} min)`, searchPostsUrl, maxAgeMinutes);
  parsed1.forEach((item, idx) => {
    if (postLinks1[idx]) item.url = postLinks1[idx].split('?')[0];
  });
  freshLeads.push(...parsed1);

  // Keep only fresh leads (<= maxAgeMinutes) in store or merge keeping newest first
  const store = loadFeedLeads();
  const map = new Map();
  for (const l of [...freshLeads, ...(store.leads || []).filter((x) => {
    const m = x.ageMinutes ?? parseAgeMinutes(x.postedAgo);
    return m !== null && m <= maxAgeMinutes;
  })]) {
    if (!map.has(l.id)) map.set(l.id, l);
  }
  const merged = [...map.values()].slice(0, 120);
  const nextStore = {
    lastScrapedAt: new Date().toISOString(),
    leads: merged,
  };
  saveFeedLeads(nextStore);

  return {
    ok: true,
    newFound: freshLeads.length,
    total: merged.length,
    withEmail: merged.filter((x) => (x.emails || []).length > 0).length,
    ...nextStore,
  };
}
