import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { MASTER_CV, tailorCvToOffer } from './cv-tailor.mjs';
import { initAutopilot, loadState, saveState, scheduleNextScan, runAutopilotScan, getMailPulseDailyBatch } from './autopilot.mjs';
import { loadFeedLeads, runFeedPostsScan } from './feed-scraper.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_WORKSPACE = path.resolve(__dirname, '..');
const PUBLIC_DIR = path.join(__dirname, 'public');
const DATA_DIR = path.join(__dirname, 'data');
const APPS_FILE = path.join(DATA_DIR, 'applications.json');
const MARKET_STATS_FILE = path.join(ROOT_WORKSPACE, 'jobfinder', 'market_stats.json');
const COMPANIES_500_CSV = path.join(ROOT_WORKSPACE, 'maroc-it-500-entreprises.csv');
const COMPANIES_500_HTML = path.join(ROOT_WORKSPACE, 'maroc-it-500-entreprises.html');
const DEEP_LI_FILE = path.join(ROOT_WORKSPACE, 'jobfinder', 'deep_linkedin.json');
const DEEP_PORTALS_FILE = path.join(ROOT_WORKSPACE, 'jobfinder', 'deep_portals.json');
const MAILPULSE_FILE = path.join(ROOT_WORKSPACE, 'email-read-tracker', 'server', 'data', 'emails.json');

const MOROCCO_PORTALS = [
  { name: 'LinkedIn Jobs Maroc', category: 'Tech & Réseau', url: 'https://www.linkedin.com/jobs/search/?keywords=Java%20OR%20Angular%20OR%20React&location=Morocco&geoId=102787409&f_TPR=r604800', tip: 'Filtre Dernière semaine / 24h + Easy Apply' },
  { name: 'ReKrute.com (Informatique)', category: 'Généraliste & Tech', url: 'https://www.rekrute.com/offres.html?s=2&p=1&o=1&sectorId%5B0%5D=24', tip: 'Secteur 24 = Informatique · Profil déjà rempli à 90%' },
  { name: 'Emploi.ma', category: 'Généraliste & Tech', url: 'https://www.emploi.ma/recherche-jobs-maroc', tip: 'Filtrer par Informatique / Nouvelles technologies + Bac+5' },
  { name: 'Dreamjob.ma (Ingénieur)', category: 'Ingénieurs & Cadres', url: 'https://www.dreamjob.ma/fonction/ingenieur/', tip: 'Très actif sur les annonces Bac+5 & concours/recrutements Maroc' },
  { name: 'Jobzyn Maroc', category: 'Tech & Startups', url: 'https://www.jobzyn.com/fr/jobs/maroc', tip: 'Fort sur les startups tech & scale-ups Casablanca/Rabat' },
  { name: 'MarocEmploi.net', category: 'Généraliste & Tech', url: 'https://marocemploi.net/offre/', tip: 'Agrégateur quotidien d’offres Maroc' },
  { name: 'Manpower Maroc (IT)', category: 'Cabinet / ESN', url: 'https://www.manpower-maroc.com/ats/offres?page=1&cle=informatique&domaine=&ville=', tip: 'Missions longues & CDI chez grands comptes' },
  { name: 'Michael Page Africa', category: 'Cabinet Cadres', url: 'https://www.michaelpageafrica.com/fr/jobs/maroc/international', tip: 'Postes ingénieurs & multinationaux' },
  { name: 'Careers in Morocco', category: 'Cadres & Juniors', url: 'https://careersinmorocco.com/offres?q=&contract_id=&localisation_id=&experience_id=1', tip: 'Filtré sur Débutant / Junior (experience_id=1)' },
  { name: 'Best Profil', category: 'Cabinet / Intérim', url: 'https://bestprofil.ma/candidat/', tip: 'CDI, CDD et missions IT' },
  { name: 'PROMAN Maroc', category: 'Cabinet / Intérim', url: 'https://proman.ma/offres-emplois/', tip: 'Offres multi-secteurs dont IT & support' },
  { name: 'Jobsquare.ma', category: 'Généraliste', url: 'https://www.jobsquare.ma/jobs/', tip: 'Portail emploi Maroc' },
  { name: 'JobPortal.ma', category: 'Généraliste', url: 'https://www.jobportal.ma/offres-emploi/', tip: 'Annonces récentes au Maroc' },
  { name: 'Maroc Force Emploi', category: 'Généraliste', url: 'https://www.forcemploi.ma/annonces', tip: 'Annonces nationales' },
  { name: 'Tanmia.ma', category: 'ONG & Institutionnel', url: 'https://tanmia.ma/offres-demploi/', tip: 'Postes IT / Digital dans les ONG & projets de développement' },
  { name: 'Maremploi (Freelance)', category: 'Freelance IT', url: 'https://maremploi.com/freelance-emplois/', tip: 'Missions freelance Web / Full-Stack' },
  { name: 'Apec (Maroc)', category: 'Cadres International', url: 'https://www.apec.fr/candidat/recherche-emploi.html/emploi?q=maroc', tip: 'Postes cadres / ESN françaises au Maroc' },
];
const PORT = Number(process.env.PORT || 3860);
const HOST = process.env.HOST || '127.0.0.1';

fs.mkdirSync(DATA_DIR, { recursive: true });

const TARGET_COMPANIES = [
  { name: 'Groupe OCP / OCP Solutions', sector: 'Entreprise', hub: 'Rabat / Benguerir / Casa', stack: 'Java, Spring Boot, Angular, Cloud', priority: 'Haute' },
  { name: 'Capgemini Morocco', sector: 'ESN / IT', hub: 'Casablanca / Rabat', stack: 'Java, Spring Boot, Angular, Agile', priority: 'Haute' },
  { name: 'CGI Maroc', sector: 'ESN / IT', hub: 'Casablanca / Rabat / Fès', stack: 'Java/JEE, Spring, Angular, DevOps', priority: 'Haute' },
  { name: 'Inetum Maroc', sector: 'ESN / IT', hub: 'Casablanca / Rabat', stack: 'Java, Angular, React, Docker', priority: 'Haute' },
  { name: 'SQLI Maroc', sector: 'ESN / IT', hub: 'Rabat / Casablanca / Oujda', stack: 'Java, Spring, React, Angular', priority: 'Haute' },
  { name: 'Sofrecom Maroc', sector: 'ESN / IT', hub: 'Rabat (Technopolis) / Casa', stack: 'Java, Spring Boot, Angular, CI/CD', priority: 'Haute' },
  { name: 'Atos Maroc', sector: 'ESN / IT', hub: 'Casablanca / Rabat', stack: 'Java, Microservices, Cloud', priority: 'Haute' },
  { name: 'Sopra Steria Maroc', sector: 'ESN / IT', hub: 'Casablanca / Rabat', stack: 'Java, Spring, Angular, Banking', priority: 'Haute' },
  { name: 'NTT DATA Morocco', sector: 'ESN / IT', hub: 'Tétouan / Casablanca', stack: 'Java, Spring Boot, React, Cloud', priority: 'Moyenne' },
  { name: 'Orange Business Maroc', sector: 'ESN / IT', hub: 'Rabat / Casablanca', stack: 'Java, Angular, Cloud, DevOps', priority: 'Haute' },
  { name: 'Theodo Maroc', sector: 'ESN / IT', hub: 'Casablanca', stack: 'React, TypeScript, Node.js, Agile', priority: 'Moyenne' },
  { name: 'HPS', sector: 'Startup / Fintech', hub: 'Casablanca', stack: 'Java, Spring, Microservices, Payment', priority: 'Haute' },
  { name: 'Chari & Chari Money', sector: 'Startup / Fintech', hub: 'Casablanca / Remote', stack: 'Full-Stack, React, Node.js, Cloud', priority: 'Haute' },
  { name: 'Cash Plus', sector: 'Startup / Fintech', hub: 'Casablanca', stack: 'Java, Spring Boot, Angular, APIs', priority: 'Moyenne' },
  { name: 'Naps (M2M Group)', sector: 'Startup / Fintech', hub: 'Casablanca', stack: 'Java, Spring Security, Payment APIs', priority: 'Moyenne' },
  { name: 'PayTic', sector: 'Startup / Fintech', hub: 'Rabat / Remote', stack: 'Full-Stack, Cloud, Security', priority: 'Moyenne' },
  { name: 'Attijariwafa Bank (DSI)', sector: 'Banque', hub: 'Casablanca', stack: 'Java/JEE, Spring Boot, Angular', priority: 'Haute' },
  { name: 'CIH Bank', sector: 'Banque', hub: 'Casablanca', stack: 'Java, Spring, Digital Banking', priority: 'Haute' },
  { name: 'Société Générale Maroc (SG ABS)', sector: 'Banque', hub: 'Casablanca', stack: 'Java, Spring Boot, Angular, Docker', priority: 'Haute' },
  { name: 'Bank of Africa (BMCE)', sector: 'Banque', hub: 'Casablanca', stack: 'Java, Microservices, React/Angular', priority: 'Moyenne' },
  { name: 'BCP (Banque Populaire)', sector: 'Banque', hub: 'Casablanca', stack: 'Java/JEE, PostgreSQL, Web', priority: 'Moyenne' },
  { name: 'CDG / CDG Capital DSI', sector: 'Banque', hub: 'Rabat (Hay Riad)', stack: 'Java, Spring Boot, Angular, SI', priority: 'Haute' },
  { name: 'Wafa Assurance', sector: 'Assurance', hub: 'Casablanca', stack: 'Java/J2EE, Spring Boot, Angular', priority: 'Haute' },
  { name: 'AXA Services / AXA Maroc', sector: 'Assurance', hub: 'Rabat (Technopolis) / Casa', stack: 'Java, React, Cloud, Agile', priority: 'Haute' },
  { name: 'RMA Assurance', sector: 'Assurance', hub: 'Casablanca', stack: 'Java, Full-Stack, Digital SI', priority: 'Moyenne' },
  { name: 'Sanlam Maroc', sector: 'Assurance', hub: 'Casablanca', stack: 'Java, Angular, APIs', priority: 'Moyenne' },
  { name: 'AtlantaSanad', sector: 'Assurance', hub: 'Casablanca', stack: 'Java, Spring, Web Portals', priority: 'Moyenne' },
  { name: 'Maroc Telecom / Orange / Inwi', sector: 'Entreprise', hub: 'Rabat / Casablanca', stack: 'Java, Microservices, Cloud, Data', priority: 'Moyenne' },
];

const DEFAULT_APPS = [
  {
    id: 'seed-1',
    company: 'Wafa Assurance',
    role: 'Ingénieur Études & Développement JAVA/J2EE',
    city: 'Casablanca',
    source: 'LinkedIn',
    status: 'À postuler',
    matchScore: 91,
    url: 'https://www.linkedin.com/jobs/search-results/?keywords=Wafa%20Assurance%20Java&geoId=102787409',
    notes: 'Offre détectée via JobFinder Alerts — très bon fit Java/Spring + portails web.',
    appliedAt: new Date().toISOString().slice(0, 10),
    followUpAt: '',
  },
  {
    id: 'seed-2',
    company: 'Inetum',
    role: 'Développeur Java - Angular (H/F)',
    city: 'Casablanca / Mechouar',
    source: 'LinkedIn',
    status: 'À postuler',
    matchScore: 94,
    url: 'https://www.linkedin.com/jobs/view/4492092641/',
    notes: 'Stack exacte du PFE OCP (Java + Angular).',
    appliedAt: new Date().toISOString().slice(0, 10),
    followUpAt: '',
  },
];

function loadApps() {
  try {
    if (fs.existsSync(APPS_FILE)) {
      return JSON.parse(fs.readFileSync(APPS_FILE, 'utf8'));
    }
  } catch {
    // ignore
  }
  fs.writeFileSync(APPS_FILE, JSON.stringify(DEFAULT_APPS, null, 2), 'utf8');
  return DEFAULT_APPS;
}

function saveApps(apps) {
  fs.writeFileSync(APPS_FILE, JSON.stringify(apps, null, 2), 'utf8');
}

function readMailPulseEmails() {
  try {
    if (fs.existsSync(MAILPULSE_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(MAILPULSE_FILE, 'utf8'));
      return parsed.emails || [];
    }
  } catch {
    // ignore
  }
  return [];
}

async function pingService(url) {
  try {
    const controller = new AbortController();
    const t = setTimeout(() => controller.abort(), 1200);
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(t);
    return { online: res.ok, status: res.status };
  } catch {
    return { online: false, status: 0 };
  }
}

function sendJson(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  });
  res.end(JSON.stringify(data, null, 2));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

function serveStatic(res, filePath) {
  if (!fs.existsSync(filePath)) {
    res.writeHead(404);
    return res.end('Not found');
  }
  const ext = path.extname(filePath).toLowerCase();
  const types = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
  };
  res.writeHead(200, { 'Content-Type': types[ext] || 'application/octet-stream' });
  fs.createReadStream(filePath).pipe(res);
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    });
    return res.end();
  }

  const url = new URL(req.url || '/', `http://${HOST}:${PORT}`);

  try {
    // Applications API
    if (req.method === 'GET' && url.pathname === '/api/applications') {
      return sendJson(res, 200, { ok: true, applications: loadApps() });
    }

    if (req.method === 'GET' && url.pathname === '/api/applications/export.csv') {
      const apps = loadApps();
      const headers = ['id', 'company', 'role', 'city', 'source', 'status', 'matchScore', 'appliedAt', 'followUpAt', 'url', 'notes'];
      const csvRows = [
        headers.join(','),
        ...apps.map((a) =>
          headers.map((h) => `"${String(a[h] ?? '').replace(/"/g, '""')}"`).join(',')
        ),
      ];
      res.writeHead(200, {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': 'attachment; filename="candidatures_akram.csv"',
      });
      return res.end(csvRows.join('\n'));
    }

    if (req.method === 'POST' && url.pathname === '/api/applications') {
      const body = await readBody(req);
      const apps = loadApps();
      const item = {
        id: crypto.randomUUID(),
        company: body.company || 'Entreprise',
        role: body.role || 'Ingénieur IT Junior',
        city: body.city || 'Rabat / Casablanca',
        source: body.source || 'LinkedIn',
        status: body.status || 'À postuler',
        matchScore: Number(body.matchScore || 80),
        url: body.url || '',
        notes: body.notes || '',
        appliedAt: body.appliedAt || new Date().toISOString().slice(0, 10),
        followUpAt: body.followUpAt || '',
      };
      apps.unshift(item);
      saveApps(apps);
      return sendJson(res, 201, { ok: true, application: item });
    }

    if (req.method === 'PATCH' && url.pathname.startsWith('/api/applications/')) {
      const id = url.pathname.slice('/api/applications/'.length);
      const body = await readBody(req);
      const apps = loadApps();
      const idx = apps.findIndex((a) => a.id === id);
      if (idx === -1) return sendJson(res, 404, { ok: false, error: 'Application not found' });
      apps[idx] = { ...apps[idx], ...body, id };
      saveApps(apps);
      return sendJson(res, 200, { ok: true, application: apps[idx] });
    }

    if (req.method === 'DELETE' && url.pathname.startsWith('/api/applications/')) {
      const id = url.pathname.slice('/api/applications/'.length);
      const apps = loadApps().filter((a) => a.id !== id);
      saveApps(apps);
      return sendJson(res, 200, { ok: true });
    }

    // Master CV & Smart Tailor API
    if (req.method === 'GET' && url.pathname === '/api/cv/master') {
      return sendJson(res, 200, { ok: true, cv: MASTER_CV });
    }

    if (req.method === 'POST' && url.pathname === '/api/cv/tailor') {
      const body = await readBody(req);
      const result = tailorCvToOffer(body);
      return sendJson(res, 200, { ok: true, ...result });
    }

    // Target Companies API (500 companies from maroc-it-500-entreprises.csv + curated fallback)
    if (req.method === 'GET' && url.pathname === '/api/companies') {
      let companies = [];
      try {
        if (fs.existsSync(COMPANIES_500_CSV)) {
          const raw = fs.readFileSync(COMPANIES_500_CSV, 'utf8').replace(/^\uFEFF/, '');
          const lines = raw.split(/\r?\n/).filter((l) => l.trim());
          for (const line of lines.slice(1)) {
            const cols = line.split(';');
            if (cols.length < 2) continue;
            companies.push({
              rank: cols[0]?.trim() || '',
              name: cols[1]?.trim() || '',
              city: cols[2]?.trim() || 'Maroc',
              category: cols[3]?.trim() || 'IT',
              sectorDetail: cols[4]?.trim() || '',
              sampleRole: cols[5]?.trim() || '',
              email: cols[6]?.trim() || '',
              linkedinSearch: cols[7]?.trim() || '',
              source: cols[8]?.trim() || '',
              link: cols[9]?.trim() || '',
            });
          }
        }
      } catch (err) {
        console.warn('[jobhunt-hub] CSV parse failed:', err.message);
      }
      if (!companies.length) {
        companies = TARGET_COMPANIES.map((c, idx) => ({
          rank: String(idx + 1),
          name: c.name,
          city: c.hub,
          category: c.sector,
          sectorDetail: c.stack,
          sampleRole: 'Ingénieur IT Junior',
          email: '',
          linkedinSearch: `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(c.name + ' Talent Acquisition Maroc')}`,
          source: 'Curated',
          link: '',
        }));
      }
      return sendJson(res, 200, { ok: true, total: companies.length, companies });
    }

    if (req.method === 'GET' && url.pathname === '/500-entreprises.html') {
      return serveStatic(res, COMPANIES_500_HTML);
    }

    // Market Analysis Stats API (150/336 real jobs)
    if (req.method === 'GET' && url.pathname === '/api/market/stats') {
      let stats = null;
      try {
        if (fs.existsSync(MARKET_STATS_FILE)) {
          stats = JSON.parse(fs.readFileSync(MARKET_STATS_FILE, 'utf8'));
        }
      } catch {}
      return sendJson(res, 200, { ok: Boolean(stats), stats });
    }

    // Full Normalized Jobs API for live multi-filtering
    if (req.method === 'GET' && url.pathname === '/api/market/jobs') {
      const DAYS = ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'];
      const posRe = [/java/i, /spring/i, /angular/i, /react/i, /full[\s-]?stack/i, /typescript/i, /docker/i, /postgres|mysql/i, /junior|débutant|1 à 3|0 à 2|stage/i, /rabat|casablanca/i];
      const penRe = [/senior|sénior|lead|\+5|\+7|7 ans|8 ans|10 ans|architect/i];
      const li = fs.existsSync(DEEP_LI_FILE) ? JSON.parse(fs.readFileSync(DEEP_LI_FILE, 'utf8')) : [];
      const pt = fs.existsSync(DEEP_PORTALS_FILE) ? JSON.parse(fs.readFileSync(DEEP_PORTALS_FILE, 'utf8')) : [];

      const rawAll = [
        ...li.map((j) => ({
          source: 'LinkedIn',
          title: j.title,
          company: j.company || 'Entreprise LinkedIn',
          location: j.location || 'Morocco',
          postedDate: j.postedIso || j.postedDate || null,
          postedIso: j.postedIso || null,
          emails: j.emails || [],
          url: j.url,
          rawText: `${j.title} ${j.company || ''} ${j.location || ''} ${j.descriptionSnippet || ''}`,
        })),
        ...pt.map((j) => {
          const dMatch = (j.raw || '').match(/(\d{2})\/(\d{2})\/(\d{4})/);
          const rkDate = dMatch ? `${dMatch[3]}-${dMatch[2]}-${dMatch[1]}` : null;
          return {
            source: j.source,
            title: j.title,
            company: j.company || j.source,
            location: 'Maroc',
            postedDate: j.postedIso || rkDate || null,
            postedIso: j.postedIso || null,
            emails: j.emails || [],
            url: j.url,
            rawText: `${j.title} ${j.company || ''} ${(j.details || []).join(' ')} ${j.raw || ''} ${j.descriptionSnippet || ''}`,
          };
        }),
      ];

      const normalized = rawAll.map((j) => {
        const t = j.rawText;
        let city = 'Autre / Maroc';
        if (/casablanca|mechouar|mohammedia|bouskoura|nouaceur/i.test(t)) city = 'Casablanca / Settat';
        else if (/rabat|salé|sale|kénitra|kenitra|technopolis|temara/i.test(t)) city = 'Rabat / Salé / Kénitra';
        else if (/tanger|tangier|tétouan|tetouan/i.test(t)) city = 'Tanger / Tétouan';
        else if (/marrakech|agadir/i.test(t)) city = 'Marrakech / Agadir';
        else if (/fès|fes|meknès|meknes|oujda/i.test(t)) city = 'Fès / Meknès / Oujda';

        let workMode = 'Non précisé';
        if (/hybrid|hybride/i.test(t)) workMode = 'Hybrid';
        else if (/remote|télétravail|full remote/i.test(t)) workMode = 'Remote';
        else if (/on-site|sur site|présentiel/i.test(t)) workMode = 'On-site';

        let seniority = 'Non spécifié';
        if (/junior|débutant|stage|pfe|pfa|0 à 2|1 à 3|première expérience|entry/i.test(t)) seniority = 'Junior / Débutant / Stage (0-2 ans)';
        else if (/senior|sénior|lead|architect|\+5|\+7|5 ans|6 ans|7 ans|8 ans|10 ans|principal|expert/i.test(t)) seniority = 'Senior / Lead / Architecte (5+ ans)';
        else if (/confirmé|intermédiaire|3 à 5|2 à 5|3 ans|4 ans/i.test(t)) seniority = 'Confirmé (2-5 ans)';

        let dayName = '';
        let hourBucket = '';
        const dtStr = j.postedIso || j.postedDate;
        if (dtStr) {
          const d = new Date(dtStr);
          if (!isNaN(d.getTime())) {
            const ma = new Date(d.getTime() + 3600 * 1000);
            dayName = DAYS[ma.getUTCDay()];
            if (j.postedIso && j.postedIso.includes('T')) {
              const h = ma.getUTCHours();
              if (h < 8) hourBucket = '00h–07h (Nuit/Tôt)';
              else if (h <= 10) hourBucket = '08h–10h (Matin pic 1)';
              else if (h <= 13) hourBucket = '11h–13h (Fin matinée)';
              else if (h <= 16) hourBucket = '14h–16h (Après-midi pic 2)';
              else if (h <= 19) hourBucket = '17h–19h (Fin journée)';
              else hourBucket = '20h–23h (Soir)';
            }
          }
        }

        let score = 50;
        for (const r of posRe) if (r.test(t)) score += 8;
        for (const r of penRe) if (r.test(t)) score -= 22;
        score = Math.max(20, Math.min(98, score));

        return {
          source: j.source,
          title: j.title,
          company: j.company,
          location: j.location,
          city,
          workMode,
          seniority,
          dayName,
          hourBucket,
          postedDate: j.postedDate,
          emails: j.emails,
          score,
          url: j.url,
          searchText: t.toLowerCase(),
        };
      });

      return sendJson(res, 200, { ok: true, jobs: normalized });
    }

    // Moroccan Recruitment Portals API
    if (req.method === 'GET' && url.pathname === '/api/portals') {
      return sendJson(res, 200, { ok: true, portals: MOROCCO_PORTALS });
    }

    // Consolidated Tools & MailPulse Status API
    if (req.method === 'GET' && url.pathname === '/api/tools/status') {
      const [bridge, mailpulse] = await Promise.all([
        pingService('http://127.0.0.1:3847/status'),
        pingService('http://127.0.0.1:3849/api/health'),
      ]);
      const trackedEmails = readMailPulseEmails();
      return sendJson(res, 200, {
        ok: true,
        services: {
          chromeBridge: { ...bridge, port: 3847, path: 'chrome-agent-bridge/' },
          mailPulse: { ...mailpulse, port: 3849, path: 'email-read-tracker/' },
          jobFinderAlerts: { online: true, type: 'Chrome Extension', path: 'jobfinder-alerts/' },
          masterCv: { exists: fs.existsSync(path.join(ROOT_WORKSPACE, 'CV_Ingenieur_IT_Junior_OCP.docx')), file: 'CV_Ingenieur_IT_Junior_OCP.docx' },
        },
        trackedEmails,
      });
    }

    // Google AI Studio (Gemini 2.5 Flash TTS) Status & Voice-Over API
    if (req.method === 'GET' && url.pathname === '/api/tts/status') {
      const envFile = path.join(__dirname, '.env');
      let hasEnvKey = Boolean(process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY);
      if (!hasEnvKey && fs.existsSync(envFile)) {
        hasEnvKey = /GEMINI_API_KEY\s*=\s*\S+/.test(fs.readFileSync(envFile, 'utf8'));
      }
      return sendJson(res, 200, { ok: true, configured: hasEnvKey });
    }

    if (req.method === 'POST' && url.pathname === '/api/tts/gemini') {
      const body = await readBody(req);
      const text = String(body.text || '').trim();
      const voiceName = String(body.voice || 'Puck').trim();
      const stylePrompt = String(body.stylePrompt || 'Lis ce script de capsule vidéo avec une énergie dynamique, rapide et captivante style MrBeast en français naturel :').trim();
      let envKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || '';
      if (!envKey) {
        const envFile = path.join(__dirname, '.env');
        if (fs.existsSync(envFile)) {
          const m = fs.readFileSync(envFile, 'utf8').match(/GEMINI_API_KEY\s*=\s*(\S+)/);
          if (m) envKey = m[1].trim();
        }
      }
      const apiKey = String(body.apiKey || envKey).trim();
      if (!text) return sendJson(res, 400, { ok: false, error: 'Texte manquant.' });
      if (!apiKey) return sendJson(res, 400, { ok: false, error: 'Clé API Google AI Studio manquante (colle ta clé gratuite depuis aistudio.google.com/apikey).' });

      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-tts:generateContent?key=${encodeURIComponent(apiKey)}`;
      const gRes = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: `${stylePrompt}\n\n${text}` }] }],
          generationConfig: {
            responseModalities: ['AUDIO'],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName },
              },
            },
          },
        }),
      });
      const gData = await gRes.json();
      if (!gRes.ok) {
        return sendJson(res, gRes.status, { ok: false, error: gData?.error?.message || 'Erreur Google AI Studio TTS' });
      }
      const part = gData?.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data);
      if (!part) return sendJson(res, 500, { ok: false, error: 'Aucun flux audio renvoyé par Gemini TTS.' });

      const mime = part.inlineData.mimeType || 'audio/L16;codec=pcm;rate=24000';
      const rawBuf = Buffer.from(part.inlineData.data, 'base64');
      let outBuf = rawBuf;
      let outMime = mime;

      if (/pcm|L16/i.test(mime)) {
        const rateMatch = mime.match(/rate=(\d+)/i);
        const sampleRate = rateMatch ? Number(rateMatch[1]) : 24000;
        const header = Buffer.alloc(44);
        header.write('RIFF', 0);
        header.writeUInt32LE(36 + rawBuf.length, 4);
        header.write('WAVE', 8);
        header.write('fmt ', 12);
        header.writeUInt32LE(16, 16);
        header.writeUInt16LE(1, 20);
        header.writeUInt16LE(1, 22);
        header.writeUInt32LE(sampleRate, 24);
        header.writeUInt32LE(sampleRate * 2, 28);
        header.writeUInt16LE(2, 32);
        header.writeUInt16LE(16, 34);
        header.write('data', 36);
        header.writeUInt32LE(rawBuf.length, 40);
        outBuf = Buffer.concat([header, rawBuf]);
        outMime = 'audio/wav';
      }

      res.writeHead(200, {
        'Content-Type': outMime,
        'Content-Length': outBuf.length,
        'Cache-Control': 'no-store',
      });
      return res.end(outBuf);
    }

    // Autopilot 30-Min Global Automation API
    if (req.method === 'GET' && url.pathname === '/api/autopilot/status') {
      const st = loadState();
      return sendJson(res, 200, {
        ok: true,
        state: st,
        mailPulseBatch: getMailPulseDailyBatch(st.maxMailPulsePerDay || 5),
      });
    }

    if (req.method === 'POST' && url.pathname === '/api/autopilot/config') {
      const body = await readBody(req);
      const st = loadState();
      if (typeof body.enabled === 'boolean') st.enabled = body.enabled;
      if (body.mode === 'autopilot_safe' || body.mode === 'semi_auto') st.mode = body.mode;
      if (body.atsMode === 'clean_ats' || body.atsMode === 'inject_1pt') st.atsMode = body.atsMode;
      if (Number.isFinite(Number(body.minAutoScore))) st.minAutoScore = Math.max(20, Math.min(98, Number(body.minAutoScore)));
      if (Number.isFinite(Number(body.maxLinkedInPerDay))) st.maxLinkedInPerDay = Math.max(1, Math.min(25, Number(body.maxLinkedInPerDay)));
      if (Number.isFinite(Number(body.maxReKrutePerDay))) st.maxReKrutePerDay = Math.max(1, Math.min(20, Number(body.maxReKrutePerDay)));
      if (body.resetCircuitBreaker) st.circuitBreaker = { tripped: false, reason: '' };
      saveState(st);
      scheduleNextScan();
      return sendJson(res, 200, { ok: true, state: loadState() });
    }

    if (req.method === 'POST' && url.pathname === '/api/autopilot/scan-now') {
      const result = await runAutopilotScan({ manual: true });
      return sendJson(res, 200, { ...result, state: loadState() });
    }

    if (req.method === 'POST' && url.pathname === '/api/autopilot/mailpulse-sent') {
      const body = await readBody(req);
      const st = loadState();
      const email = String(body.email || '').trim().toLowerCase();
      if (email && !st.mailPulseSentEmails.includes(email)) {
        st.mailPulseSentEmails.push(email);
        st.countsToday.mailpulse += 1;
        saveState(st);
      }
      return sendJson(res, 200, { ok: true, state: st, mailPulseBatch: getMailPulseDailyBatch(st.maxMailPulsePerDay || 5) });
    }

    // LinkedIn Recent Feed & Hiring Posts Scraper API
    if (req.method === 'GET' && url.pathname === '/api/feed/leads') {
      const store = loadFeedLeads();
      return sendJson(res, 200, {
        ok: true,
        ...store,
        total: (store.leads || []).length,
        withEmail: (store.leads || []).filter((l) => (l.emails || []).length > 0).length,
      });
    }

    if (req.method === 'POST' && url.pathname === '/api/feed/scan') {
      const body = await readBody(req);
      const result = await runFeedPostsScan({ customKeywords: body.keywords || '', maxAgeMinutes: body.maxAgeMinutes || 60 });
      return sendJson(res, result.ok ? 200 : 500, result);
    }

    // Static files
    const reqPath = url.pathname === '/' ? '/index.html' : url.pathname;
    const safePath = path.normalize(reqPath).replace(/^(\.\.[/\\])+/, '');
    return serveStatic(res, path.join(PUBLIC_DIR, safePath));
  } catch (err) {
    return sendJson(res, 500, { ok: false, error: err.message });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`[jobhunt-hub] JobHunt OS listening on http://${HOST}:${PORT}`);
  initAutopilot();
});
