const navBtns = document.querySelectorAll('.nav-btn');
const tabs = document.querySelectorAll('.tab');

let cachedApps = [];
let cachedCompanies = [];
let lastTailorResult = null;

function esc(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

navBtns.forEach((btn) => {
  btn.addEventListener('click', () => {
    navBtns.forEach((b) => b.classList.remove('active'));
    tabs.forEach((t) => t.classList.remove('active'));
    btn.classList.add('active');
    document.getElementById(`tab-${btn.dataset.tab}`).classList.add('active');
  });
});

// --- TAB 1: APPLICATIONS ---
async function loadApplications() {
  const res = await fetch('/api/applications');
  const data = await res.json();
  cachedApps = data.applications || [];
  renderApplications();
}

function renderApplications() {
  const filter = document.getElementById('statusFilter').value;
  const srcFilter = document.getElementById('appSourceFilter').value;
  const q = (document.getElementById('appSearch').value || '').trim().toLowerCase();
  const rows = cachedApps.filter((a) => {
    if (filter !== 'ALL' && a.status !== filter) return false;
    if (srcFilter !== 'ALL' && a.source !== srcFilter) return false;
    if (q && !`${a.company} ${a.role} ${a.city} ${a.notes}`.toLowerCase().includes(q)) return false;
    return true;
  });

  document.getElementById('kpiTotal').textContent = cachedApps.length;
  document.getElementById('kpiApplied').textContent = cachedApps.filter((a) =>
    ['Postulé', 'Vue / Lu', 'Entretien', 'Offre'].includes(a.status)
  ).length;
  document.getElementById('kpiInterviews').textContent = cachedApps.filter((a) =>
    ['Entretien', 'Offre'].includes(a.status)
  ).length;

  const tbody = document.getElementById('appsTableBody');
  if (!rows.length) {
    tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;color:#64748b;">Aucune candidature dans ce filtre.</td></tr>';
    return;
  }

  const statuses = ['À postuler', 'Postulé', 'Vue / Lu', 'Entretien', 'Offre', 'Refusé'];
  tbody.innerHTML = rows
    .map(
      (a) => `
    <tr>
      <td>
        <strong>${esc(a.company)}</strong><br/>
        <span style="color:#93c5fd;">${esc(a.role)}</span>
      </td>
      <td><span class="badge blue">${esc(a.source)}</span><br/><small style="color:#94a3b8;">${esc(a.city)}</small></td>
      <td><span class="badge green">${a.matchScore || 80}%</span></td>
      <td>
        <select class="status-select" data-id="${esc(a.id)}" style="width:130px;padding:5px;">
          ${statuses.map((st) => `<option ${st === a.status ? 'selected' : ''}>${st}</option>`).join('')}
        </select>
      </td>
      <td><small>${esc(a.appliedAt)}</small></td>
      <td><small style="color:#cbd5e1;">${esc(a.notes)}</small></td>
      <td style="white-space:nowrap;">
        ${a.url ? `<a class="btn" href="${esc(a.url)}" target="_blank" style="text-decoration:none;padding:4px 8px;">Ouvrir</a>` : ''}
        <button class="btn danger del-app" data-id="${esc(a.id)}" style="padding:4px 8px;">×</button>
      </td>
    </tr>`
    )
    .join('');

  tbody.querySelectorAll('.status-select').forEach((sel) => {
    sel.addEventListener('change', async () => {
      await fetch(`/api/applications/${encodeURIComponent(sel.dataset.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: sel.value }),
      });
      loadApplications();
    });
  });

  tbody.querySelectorAll('.del-app').forEach((btn) => {
    btn.addEventListener('click', async () => {
      await fetch(`/api/applications/${encodeURIComponent(btn.dataset.id)}`, { method: 'DELETE' });
      loadApplications();
    });
  });
}

document.getElementById('statusFilter').addEventListener('change', renderApplications);
document.getElementById('appSourceFilter').addEventListener('change', renderApplications);
document.getElementById('appSearch').addEventListener('input', renderApplications);

document.getElementById('addAppForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  await fetch('/api/applications', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      company: document.getElementById('appCompany').value.trim(),
      role: document.getElementById('appRole').value.trim(),
      city: document.getElementById('appCity').value.trim(),
      source: document.getElementById('appSource').value,
      status: document.getElementById('appStatus').value,
      url: document.getElementById('appUrl').value.trim(),
      notes: document.getElementById('appNotes').value.trim(),
    }),
  });
  e.target.reset();
  document.getElementById('appCity').value = 'Rabat / Casablanca';
  loadApplications();
});

// --- TAB 2: SMART CV TAILOR ---
function renderCvSheet(cv) {
  document.getElementById('cvPreview').innerHTML = `
    <div class="cv-name">${esc(cv.fullName)}</div>
    <div class="cv-title">${esc(cv.title)}</div>
    <div class="cv-contact">${esc(cv.location)} · ${esc(cv.phone)} · ${esc(cv.email)} · ${esc(cv.linkedin)} · ${esc(cv.github)}</div>
    <h3>Profil Professionnel</h3>
    <p style="margin:4px 0;">${esc(cv.summary)}</p>
    <h3>Compétences Clés</h3>
    <p style="margin:4px 0;">${cv.skills.map((s) => esc(s)).join(' · ')}</p>
    <h3>Expériences Professionnelles</h3>
    ${cv.experiences
      .map(
        (exp) => `
      <div style="margin-bottom:8px;">
        <strong>${esc(exp.role)}</strong> — ${esc(exp.company)} <span style="float:right;color:#475569;">${esc(exp.period)}</span>
        <ul>${exp.bullets.map((b) => `<li>${esc(b)}</li>`).join('')}</ul>
      </div>`
      )
      .join('')}
    <h3>Formation Académique</h3>
    <ul>${cv.education.map((ed) => `<li>${esc(ed)}</li>`).join('')}</ul>
    <h3>Langues</h3>
    <p style="margin:4px 0;">${esc(cv.languages)}</p>
  `;
}

async function loadMasterCv() {
  const res = await fetch('/api/cv/master');
  const data = await res.json();
  if (data.cv) {
    renderCvSheet({
      ...data.cv,
      skills: data.cv.skills.map((s) => s.name),
      experiences: data.cv.experiences.map((e) => ({ ...e, bullets: e.bullets.map((b) => b.text) })),
    });
  }
}

document.getElementById('runTailorBtn').addEventListener('click', async () => {
  const jobTitle = document.getElementById('tailorRole').value.trim();
  const company = document.getElementById('tailorCompany').value.trim();
  const jobDescription = document.getElementById('tailorDesc').value.trim();
  const language = document.getElementById('tailorLang').value;

  const res = await fetch('/api/cv/tailor', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jobTitle, company, jobDescription, language }),
  });
  const data = await res.json();
  lastTailorResult = { ...data, jobTitle, company };

  document.getElementById('atsBox').style.display = 'block';
  document.getElementById('atsScoreBadge').textContent = `${data.matchScore}% ATS`;
  document.getElementById('matchedChips').innerHTML =
    data.matchedSkills.map((s) => `<span class="chip match">✓ ${esc(s)}</span>`).join('') ||
    '<span style="color:#64748b;font-size:12px;">Colle plus de détails techniques de l’offre.</span>';
  document.getElementById('missingChips').innerHTML =
    data.missingKeywords.map((s) => `<span class="chip miss">+ ${esc(s)}</span>`).join('') ||
    '<span style="color:#86efac;font-size:12px;">Aucun manque majeur détecté !</span>';
  document.getElementById('tailorRecs').innerHTML = data.recommendations.map((r) => `• ${esc(r)}`).join('<br/>');
  document.getElementById('coverMsgBox').value = data.coverMessage;

  renderCvSheet(data.tailoredCv);
});

document.getElementById('copyCoverBtn').addEventListener('click', () => {
  navigator.clipboard.writeText(document.getElementById('coverMsgBox').value);
  document.getElementById('copyCoverBtn').textContent = '✅ Copié !';
  setTimeout(() => (document.getElementById('copyCoverBtn').textContent = '📋 Copier le message'), 1500);
});

document.getElementById('printCvBtn').addEventListener('click', () => window.print());

document.getElementById('saveTailoredToTrackerBtn').addEventListener('click', async () => {
  const role = document.getElementById('tailorRole').value.trim() || 'Ingénieur IT Junior';
  const company = document.getElementById('tailorCompany').value.trim() || 'Entreprise Cible';
  const score = lastTailorResult?.matchScore || 85;
  await fetch('/api/applications', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      company,
      role,
      source: 'LinkedIn',
      status: 'À postuler',
      matchScore: score,
      notes: `CV adapté via JobHunt OS (Score ATS: ${score}%)`,
    }),
  });
  await loadApplications();
  document.querySelector('[data-tab="tracker"]').click();
});

// --- TAB 3: TARGET COMPANIES (500+) ---
async function loadCompanies() {
  const res = await fetch('/api/companies');
  const data = await res.json();
  cachedCompanies = data.companies || [];

  const cats = [...new Set(cachedCompanies.map((c) => c.category).filter(Boolean))].sort();
  document.getElementById('sectorFilter').innerHTML =
    '<option value="ALL">Catégorie : Toutes</option>' + cats.map((c) => `<option>${esc(c)}</option>`).join('');

  const cities = [...new Set(cachedCompanies.map((c) => c.city).filter(Boolean))].sort();
  document.getElementById('companyCityFilter').innerHTML =
    '<option value="ALL">Ville : Toutes</option>' + cities.map((c) => `<option>${esc(c)}</option>`).join('');

  const sources = [...new Set(cachedCompanies.map((c) => c.source).filter(Boolean))].sort();
  document.getElementById('companySourceFilter').innerHTML =
    '<option value="ALL">Source : Toutes</option>' + sources.map((s) => `<option>${esc(s)}</option>`).join('');

  const withEmailCount = cachedCompanies.filter((c) => c.email).length;
  document.getElementById('companiesKpis').innerHTML = `
    <div class="kpi"><div class="kpi-label">Total Entreprises IT</div><div class="kpi-val">${cachedCompanies.length}</div></div>
    <div class="kpi"><div class="kpi-label">Emails Recrutement Publics</div><div class="kpi-val">${withEmailCount}</div></div>
    <div class="kpi"><div class="kpi-label">Catégories</div><div class="kpi-val">${cats.length}</div></div>
    <div class="kpi"><div class="kpi-label">Villes Couvertes</div><div class="kpi-val">${cities.length}</div></div>
  `;

  renderCompanies();
}

function renderCompanies() {
  const cat = document.getElementById('sectorFilter').value;
  const city = document.getElementById('companyCityFilter').value;
  const src = document.getElementById('companySourceFilter').value;
  const onlyEm = document.getElementById('companyOnlyEmail').checked;
  const q = (document.getElementById('companySearch').value || '').trim().toLowerCase();

  const list = cachedCompanies.filter((c) => {
    if (cat !== 'ALL' && c.category !== cat) return false;
    if (city !== 'ALL' && c.city !== city) return false;
    if (src !== 'ALL' && c.source !== src) return false;
    if (onlyEm && !c.email) return false;
    if (q && !`${c.name} ${c.city} ${c.category} ${c.sectorDetail} ${c.sampleRole} ${c.email}`.toLowerCase().includes(q)) return false;
    return true;
  });

  document.getElementById('companiesCountBadge').textContent = `${list.length} / ${cachedCompanies.length} entreprises`;
  const tbody = document.getElementById('companiesTableBody');
  const shown = list.slice(0, 150);

  tbody.innerHTML = shown.length
    ? shown
        .map(
          (c) => `
    <tr>
      <td><small style="color:#64748b;">${esc(c.rank)}</small></td>
      <td>
        <strong>${esc(c.name)}</strong><br/>
        <small style="color:#94a3b8;">${esc(c.sectorDetail)}</small>
      </td>
      <td>
        <span class="badge blue">${esc(c.category)}</span><br/>
        <small style="color:#cbd5e1;">${esc(c.city)}</small>
      </td>
      <td><small style="color:#e2e8f0;">${esc(c.sampleRole || 'Ingénieur IT / Bac+5')}</small></td>
      <td>
        ${
          c.email
            ? `<strong style="color:#86efac;font-size:12px;">${esc(c.email)}</strong><br/>
               <button class="btn copy-comp-em" data-email="${esc(c.email)}" style="padding:2px 6px;font-size:11px;margin-top:3px;">📋 Copier</button>
               <a class="btn primary" target="_blank" style="text-decoration:none;padding:2px 6px;font-size:11px;margin-top:3px;" href="https://mail.google.com/mail/?view=cm&to=${encodeURIComponent(c.email)}&su=${encodeURIComponent('Candidature Spontanée Ingénieur IT Junior – ' + c.name)}">✉️ Gmail</a>`
            : '<small style="color:#64748b;">Via LinkedIn / Portail</small>'
        }
      </td>
      <td style="white-space:nowrap;">
        ${c.linkedinSearch ? `<a class="btn" target="_blank" style="text-decoration:none;padding:4px 8px;" href="${esc(c.linkedinSearch)}">👥 RH LinkedIn</a>` : ''}
        ${c.link ? `<a class="btn" target="_blank" style="text-decoration:none;padding:4px 8px;" href="${esc(c.link)}">🔗 Offre</a>` : ''}
        <button class="btn primary add-comp-btn" data-name="${esc(c.name)}" data-hub="${esc(c.city)}" data-role="${esc(c.sampleRole || 'Ingénieur IT / Full-Stack Junior')}" data-url="${esc(c.link || c.linkedinSearch)}" style="padding:4px 8px;">+ Suivi</button>
      </td>
    </tr>`
        )
        .join('')
    : '<tr><td colspan="6" style="text-align:center;color:#64748b;">Aucune entreprise trouvée pour ce filtre.</td></tr>';

  if (list.length > 150) {
    tbody.innerHTML += `<tr><td colspan="6" style="text-align:center;color:#94a3b8;font-size:12px;">Affichage des 150 premiers résultats sur ${list.length}. Affine les filtres ci-dessus pour cibler précisément.</td></tr>`;
  }

  tbody.querySelectorAll('.copy-comp-em').forEach((btn) => {
    btn.addEventListener('click', () => {
      navigator.clipboard.writeText(btn.dataset.email);
      btn.textContent = '✅';
      setTimeout(() => (btn.textContent = '📋 Copier'), 1500);
    });
  });

  tbody.querySelectorAll('.add-comp-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      await fetch('/api/applications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          company: btn.dataset.name,
          role: btn.dataset.role,
          city: btn.dataset.hub,
          source: 'LinkedIn',
          status: 'À postuler',
          matchScore: 86,
          url: btn.dataset.url || '',
        }),
      });
      await loadApplications();
      btn.textContent = '✓ Ajouté';
    });
  });
}

document.getElementById('sectorFilter').addEventListener('change', renderCompanies);
document.getElementById('companyCityFilter').addEventListener('change', renderCompanies);
document.getElementById('companySourceFilter').addEventListener('change', renderCompanies);
document.getElementById('companyOnlyEmail').addEventListener('change', renderCompanies);
document.getElementById('companySearch').addEventListener('input', renderCompanies);

// --- TAB 4: TOOLS & MAILPULSE ---
async function loadToolsStatus() {
  const res = await fetch('/api/tools/status');
  const data = await res.json();
  const s = data.services || {};
  const emails = data.trackedEmails || [];

  const readCount = emails.filter((e) => e.readCount > 0).length;
  document.getElementById('kpiEmailsRead').textContent = `${readCount}/${emails.length}`;

  document.getElementById('toolsGrid').innerHTML = `
    <div class="kpi">
      <div class="kpi-label">Antigravity Chrome Bridge (:3847)</div>
      <div class="kpi-val" style="font-size:18px;">${s.chromeBridge?.online ? '<span class="badge green">ONLINE</span>' : '<span class="badge red">OFFLINE</span>'}</div>
    </div>
    <div class="kpi">
      <div class="kpi-label">MailPulse Email Tracker (:3849)</div>
      <div class="kpi-val" style="font-size:18px;">${s.mailPulse?.online ? '<span class="badge green">ONLINE</span>' : '<span class="badge red">OFFLINE</span>'}</div>
    </div>
    <div class="kpi">
      <div class="kpi-label">JobFinder Alerts Extension</div>
      <div class="kpi-val" style="font-size:18px;"><span class="badge blue">CHROME MV3</span></div>
    </div>
    <div class="kpi">
      <div class="kpi-label">CV Master (.docx)</div>
      <div class="kpi-val" style="font-size:15px;">${s.masterCv?.exists ? '<span class="badge green">PRÊT</span>' : '<span class="badge red">ABSENT</span>'}</div>
    </div>
  `;

  const mpBody = document.getElementById('mailPulseBody');
  if (!emails.length) {
    mpBody.innerHTML = '<tr><td colspan="5" style="text-align:center;color:#64748b;">Aucun email suivi pour le moment.</td></tr>';
  } else {
    mpBody.innerHTML = emails
      .map(
        (em) => `
      <tr>
        <td>${esc(em.to)}</td>
        <td><strong>${esc(em.subject)}</strong></td>
        <td>${em.readCount > 0 ? `<span class="badge green">✓✓ Lu (${em.readCount}x)</span>` : '<span class="badge gray">✓ Non lu</span>'}</td>
        <td><small>${esc((em.createdAt || '').replace('T', ' ').slice(0, 16))}</small></td>
        <td><small>${esc((em.lastReadAt || '-').replace('T', ' ').slice(0, 16))}</small></td>
      </tr>`
      )
      .join('');
  }
}

document.getElementById('refreshToolsBtn').addEventListener('click', loadToolsStatus);

function renderPsCommands() {
  const cmds = [
    {
      title: '🚀 Tout lancer en 1 clic (3 serveurs + Portail)',
      cmd: `powershell -ExecutionPolicy Bypass -File "c:\\Users\\Legion\\Downloads\\Challenge finding job\\start-all.ps1"`,
    },
    {
      title: '📊 JobHunt OS Portal (port 3860)',
      cmd: `cd "c:\\Users\\Legion\\Downloads\\Challenge finding job\\jobhunt-hub"; node server.mjs`,
    },
    {
      title: '🤖 Antigravity Chrome Bridge (port 3847)',
      cmd: `cd "c:\\Users\\Legion\\Downloads\\Challenge finding job\\chrome-agent-bridge"; node bridge/server.mjs`,
    },
    {
      title: '✉️ MailPulse Read Tracker Server (port 3849)',
      cmd: `cd "c:\\Users\\Legion\\Downloads\\Challenge finding job\\email-read-tracker"; node server/index.mjs`,
    },
    {
      title: '🌐 Tunnel HTTPS gratuit pour MailPulse (recruteurs externes)',
      cmd: `ssh -T -o StrictHostKeyChecking=no -R 80:127.0.0.1:3849 nokey@localhost.run`,
    },
  ];

  const container = document.getElementById('psCommandsList');
  if (!container) return;
  container.innerHTML = cmds
    .map(
      (c, i) => `
    <div style="background:#0f172a;border:1px solid #334155;border-radius:8px;padding:8px 10px;">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;">
        <strong style="font-size:12px;color:#93c5fd;">${esc(c.title)}</strong>
        <button class="btn copy-ps-btn" data-idx="${i}" style="padding:3px 8px;font-size:11px;">📋 Copier</button>
      </div>
      <code style="font-size:11.5px;color:#e2e8f0;word-break:break-all;">${esc(c.cmd)}</code>
    </div>`
    )
    .join('');

  container.querySelectorAll('.copy-ps-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      navigator.clipboard.writeText(cmds[Number(btn.dataset.idx)].cmd);
      btn.textContent = '✅ Copié';
      setTimeout(() => (btn.textContent = '📋 Copier'), 1500);
    });
  });
}

// --- TAB: MARKET ANALYSIS (60 DAYS) ---
function renderBars(elId, entries, total, warnFn = () => false) {
  const el = document.getElementById(elId);
  if (!el) return;
  el.innerHTML = entries
    .map(([label, val, tag]) => {
      const pct = total ? Math.round((val / total) * 100) : 0;
      const isWarn = warnFn(label, tag);
      return `
      <div class="bar-row">
        <div class="bar-label">
          <span>${esc(label)} ${tag ? `<small style="color:${isWarn ? '#fbbf24' : '#4ade80'};">(${esc(tag)})</small>` : ''}</span>
          <strong>${val} (${pct}%)</strong>
        </div>
        <div class="bar-track"><div class="bar-fill ${isWarn ? 'warn' : ''}" style="width:${Math.max(3, pct)}%"></div></div>
      </div>`;
    })
    .join('');
}

let allMarketJobs = [];
let staticMarketStats = null;

async function loadMarketStats() {
  const [statsRes, jobsRes] = await Promise.all([fetch('/api/market/stats'), fetch('/api/market/jobs')]);
  const statsData = await statsRes.json();
  const jobsData = await jobsRes.json();
  staticMarketStats = statsData.stats || {};
  allMarketJobs = jobsData.jobs || [];
  applyMarketFilters();
}

function applyMarketFilters() {
  const q = (document.getElementById('mSearch').value || '').trim().toLowerCase();
  const src = document.getElementById('mSource').value;
  const city = document.getElementById('mCity').value;
  const mode = document.getElementById('mWorkMode').value;
  const sen = document.getElementById('mSeniority').value;
  const tech = document.getElementById('mTech').value;
  const day = document.getElementById('mDay').value;
  const onlyEmail = document.getElementById('mOnlyEmail').checked;

  const filtered = allMarketJobs.filter((j) => {
    if (src !== 'ALL' && j.source !== src) return false;
    if (city !== 'ALL' && j.city !== city) return false;
    if (mode !== 'ALL' && j.workMode !== mode) return false;
    if (sen !== 'ALL' && j.seniority !== sen) return false;
    if (day !== 'ALL' && j.dayName !== day) return false;
    if (onlyEmail && (!j.emails || j.emails.length === 0)) return false;
    if (tech !== 'ALL' && !j.searchText.includes(tech)) return false;
    if (q && !j.searchText.includes(q) && !j.emails.join(' ').toLowerCase().includes(q)) return false;
    return true;
  });

  const total = filtered.length;
  const dayCounts = { Lundi: 0, Mardi: 0, Mercredi: 0, Jeudi: 0, Vendredi: 0, Samedi: 0, Dimanche: 0 };
  const hourBuckets = {
    '00h–07h (Nuit/Tôt)': 0,
    '08h–10h (Matin pic 1)': 0,
    '11h–13h (Fin matinée)': 0,
    '14h–16h (Après-midi pic 2)': 0,
    '17h–19h (Fin journée)': 0,
    '20h–23h (Soir)': 0,
  };
  const sourceCounts = {};
  const cityCounts = {};
  const workModes = {};
  const seniorityCounts = {};
  let datedCount = 0;
  let hourlyCount = 0;

  for (const j of filtered) {
    sourceCounts[j.source] = (sourceCounts[j.source] || 0) + 1;
    cityCounts[j.city] = (cityCounts[j.city] || 0) + 1;
    workModes[j.workMode] = (workModes[j.workMode] || 0) + 1;
    seniorityCounts[j.seniority] = (seniorityCounts[j.seniority] || 0) + 1;
    if (j.dayName && dayCounts[j.dayName] !== undefined) {
      dayCounts[j.dayName]++;
      datedCount++;
    }
    if (j.hourBucket && hourBuckets[j.hourBucket] !== undefined) {
      hourBuckets[j.hourBucket]++;
      hourlyCount++;
    }
  }

  const skillsDef = [
    { name: 'Java / JEE', re: /\bjava\b|j2ee|jee/i, inCv: true },
    { name: 'Angular', re: /\bangular\b/i, inCv: true },
    { name: 'React / React.js', re: /\breact\b|reactjs/i, inCv: true },
    { name: 'Spring / Spring Boot', re: /\bspring\b|spring boot/i, inCv: true },
    { name: 'TypeScript / JS', re: /typescript|javascript|\bjs\b/i, inCv: true },
    { name: 'Full-Stack', re: /full[\s-]?stack/i, inCv: true },
    { name: 'DevOps / CI-CD', re: /devops|ci\/cd|jenkins|gitlab/i, inCv: true },
    { name: 'Cloud (AWS / Azure / GCP)', re: /\baws\b|azure|\bgcp\b|cloud/i, inCv: true },
    { name: 'Docker / Kubernetes', re: /docker|kubernetes|k8s/i, inCv: true },
    { name: 'SQL / PostgreSQL / MySQL', re: /postgres|mysql|\bsql\b|oracle/i, inCv: true },
    { name: 'IA / Data / ML', re: /\bia\b|\bai\b|data|machine learning|llm/i, inCv: false },
    { name: 'Python', re: /\bpython\b/i, inCv: false },
    { name: 'C# / .NET', re: /c#|\.net|dotnet/i, inCv: true },
  ];
  const skillStats = skillsDef
    .map((sk) => ({ ...sk, count: filtered.filter((j) => sk.re.test(j.searchText)).length }))
    .sort((a, b) => b.count - a.count);

  const bestDay = Object.entries(dayCounts).sort((a, b) => b[1] - a[1])[0] || ['Jeudi', 0];
  const bestHour = Object.entries(hourBuckets).sort((a, b) => b[1] - a[1])[0] || ['17h–19h (Fin journée)', 0];
  const hrEmails = [];
  const seenEm = new Set();
  for (const j of filtered) {
    for (const em of j.emails || []) {
      const k = `${em.toLowerCase()}::${j.title.slice(0, 20)}`;
      if (seenEm.has(k)) continue;
      seenEm.add(k);
      hrEmails.push({ email: em, company: j.company, title: j.title, source: j.source, url: j.url });
    }
  }

  document.getElementById('marketBadge').textContent = `${total} / ${allMarketJobs.length} Offres affichées`;
  document.getElementById('marketKpis').innerHTML = `
    <div class="kpi"><div class="kpi-label">Offres Filtrées</div><div class="kpi-val">${total}</div></div>
    <div class="kpi"><div class="kpi-label">Meilleur Jour</div><div class="kpi-val" style="font-size:20px;">${esc(bestDay[0])} (${bestDay[1]})</div></div>
    <div class="kpi"><div class="kpi-label">Pic Horaire (Maroc)</div><div class="kpi-val" style="font-size:17px;">${esc(bestHour[0])}</div></div>
    <div class="kpi"><div class="kpi-label">Emails Recruteurs</div><div class="kpi-val">${hrEmails.length}</div></div>
  `;

  document.getElementById('bestTimingBox').innerHTML =
    `💡 <strong>Stratégie optimale :</strong> Les recruteurs publient le plus le <strong>${esc(bestDay[0])}</strong> et entre <strong>${esc(bestHour[0])}</strong>. Postule dans les 60 premières minutes !`;

  renderBars('chartDays', Object.entries(dayCounts), datedCount || 1);
  renderBars('chartHours', Object.entries(hourBuckets), hourlyCount || 1);
  renderBars('chartSources', Object.entries(sourceCounts), total || 1);
  renderBars('chartCities', Object.entries(cityCounts).sort((a, b) => b[1] - a[1]), total || 1);
  renderBars('chartWorkModes', Object.entries(workModes).sort((a, b) => b[1] - a[1]), total || 1);
  renderBars('chartSeniority', Object.entries(seniorityCounts).sort((a, b) => b[1] - a[1]), total || 1);
  renderBars(
    'chartSkills',
    skillStats.map((sk) => [sk.name, sk.count, sk.inCv ? '✅ Dans CV' : '⚠️ Gap']),
    total || 1,
    (_l, tag) => tag.includes('Gap')
  );

  document.getElementById('hrEmailsBody').innerHTML = hrEmails.length
    ? hrEmails
        .map(
          (em) => `
      <tr>
        <td><strong style="color:#86efac;">${esc(em.email)}</strong></td>
        <td>${esc(em.company)}<br/><span class="badge blue">${esc(em.source)}</span></td>
        <td><small>${esc(em.title)}</small></td>
        <td style="white-space:nowrap;">
          <button class="btn copy-em-btn" data-email="${esc(em.email)}" style="padding:4px 8px;">📋 Copier</button>
          <a class="btn primary" target="_blank" style="text-decoration:none;padding:4px 8px;" href="https://mail.google.com/mail/?view=cm&to=${encodeURIComponent(em.email)}&su=${encodeURIComponent('Candidature Ingénieur IT Junior – ' + em.title)}">✉️ Gmail</a>
          <a class="btn" target="_blank" style="text-decoration:none;padding:4px 8px;" href="${esc(em.url)}">Offre</a>
        </td>
      </tr>`
        )
        .join('')
    : '<tr><td colspan="4" style="color:#64748b;">Aucun email direct dans ce filtre.</td></tr>';

  document.querySelectorAll('.copy-em-btn').forEach((b) => {
    b.addEventListener('click', () => {
      navigator.clipboard.writeText(b.dataset.email);
      b.textContent = '✅';
      setTimeout(() => (b.textContent = '📋 Copier'), 1500);
    });
  });

  const cleanCompanies = (staticMarketStats?.topCompanies || []).filter(
    ([name]) => !/Akram Benlyazidi|Activate Premium/i.test(name)
  );
  document.getElementById('topCompaniesChips').innerHTML = cleanCompanies
    .map(([name, count]) => `<span class="chip match">${esc(name)} · ${count} offres</span>`)
    .join('');

  const topList = [...filtered].sort((a, b) => b.score - a.score).slice(0, 35);
  document.getElementById('marketTopJobsBody').innerHTML = topList.length
    ? topList
        .map(
          (j) => `
    <tr>
      <td><span class="badge green">${j.score}%</span></td>
      <td><span class="badge blue">${esc(j.source)}</span></td>
      <td><strong>${esc(j.title)}</strong>${j.emails?.length ? `<br/><small style="color:#86efac;">✉️ ${esc(j.emails.join(', '))}</small>` : ''}</td>
      <td><small style="color:#cbd5e1;">${esc(j.company)} · ${esc(j.city)}<br/>📅 ${esc((j.postedDate || 'Récent').slice(0, 16).replace('T', ' '))} ${j.dayName ? `(${esc(j.dayName)})` : ''}</small></td>
      <td style="white-space:nowrap;">
        <a class="btn" href="${esc(j.url)}" target="_blank" style="text-decoration:none;padding:4px 8px;">Ouvrir</a>
        <button class="btn primary add-market-job" data-title="${esc(j.title)}" data-comp="${esc(j.company)}" data-url="${esc(j.url)}" data-score="${j.score}" style="padding:4px 8px;">+ Suivi</button>
      </td>
    </tr>`
        )
        .join('')
    : '<tr><td colspan="5" style="text-align:center;color:#64748b;">Aucune offre ne correspond à ces filtres.</td></tr>';

  document.querySelectorAll('.add-market-job').forEach((btn) => {
    btn.addEventListener('click', async () => {
      await fetch('/api/applications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          company: btn.dataset.comp,
          role: btn.dataset.title,
          source: 'LinkedIn',
          status: 'À postuler',
          matchScore: Number(btn.dataset.score),
          url: btn.dataset.url,
          notes: 'Ajouté depuis Analyse Marché (60j)',
        }),
      });
      await loadApplications();
      btn.textContent = '✓ Ajouté';
    });
  });
}

['mSearch', 'mSource', 'mCity', 'mWorkMode', 'mSeniority', 'mTech', 'mDay', 'mOnlyEmail'].forEach((id) => {
  const el = document.getElementById(id);
  el.addEventListener(id === 'mSearch' ? 'input' : 'change', applyMarketFilters);
});

document.getElementById('mResetBtn').addEventListener('click', () => {
  document.getElementById('mSearch').value = '';
  ['mSource', 'mCity', 'mWorkMode', 'mSeniority', 'mTech', 'mDay'].forEach((id) => (document.getElementById(id).value = 'ALL'));
  document.getElementById('mOnlyEmail').checked = false;
  applyMarketFilters();
});

// --- TAB: MOROCCAN PORTALS ---
let cachedPortals = [];
async function loadPortals() {
  const res = await fetch('/api/portals');
  const data = await res.json();
  cachedPortals = data.portals || [];
  const cats = [...new Set(cachedPortals.map((p) => p.category))];
  const catSel = document.getElementById('portalCatFilter');
  catSel.innerHTML = '<option value="ALL">Toutes catégories</option>' + cats.map((c) => `<option>${esc(c)}</option>`).join('');
  renderPortals();
}

function renderPortals() {
  const cat = document.getElementById('portalCatFilter').value;
  const q = (document.getElementById('portalSearch').value || '').trim().toLowerCase();
  const list = cachedPortals.filter((p) => {
    if (cat !== 'ALL' && p.category !== cat) return false;
    if (q && !`${p.name} ${p.category} ${p.tip}`.toLowerCase().includes(q)) return false;
    return true;
  });
  document.getElementById('portalsGrid').innerHTML = list
    .map(
      (p) => `
    <div class="portal-card">
      <div>
        <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:6px;">
          <strong style="font-size:14px;color:#fff;">${esc(p.name)}</strong>
          <span class="badge blue">${esc(p.category)}</span>
        </div>
        <div style="font-size:12px;color:#94a3b8;">${esc(p.tip)}</div>
      </div>
      <div style="display:flex;gap:8px;margin-top:6px;">
        <a class="btn primary" href="${esc(p.url)}" target="_blank" style="text-decoration:none;flex:1;text-align:center;">Ouvrir le site ↗</a>
      </div>
    </div>`
    )
    .join('');
}

document.getElementById('portalCatFilter').addEventListener('change', renderPortals);
document.getElementById('portalSearch').addEventListener('input', renderPortals);

document.getElementById('openAllTopPortalsBtn')?.addEventListener('click', () => {
  cachedPortals.slice(0, 5).forEach((p) => window.open(p.url, '_blank'));
});

// --- TAB 6B: AUTOPILOT 30 MIN ---
let cachedAutopilot = null;

async function loadAutopilot() {
  try {
    const res = await fetch('/api/autopilot/status');
    const data = await res.json();
    if (!data.ok) return;
    cachedAutopilot = data.state;
    renderAutopilot(data.state, data.mailPulseBatch || []);
  } catch {}
}

function renderAutopilot(st, mpBatch) {
  const toggleBtn = document.getElementById('apToggleBtn');
  if (!toggleBtn) return;
  toggleBtn.textContent = st.enabled ? 'Autopilot : ON ✓' : 'Autopilot : OFF';
  toggleBtn.className = st.enabled ? 'btn primary' : 'btn';

  document.getElementById('apLiCount').textContent = `${st.countsToday?.linkedin || 0} / ${st.maxLinkedInPerDay || 15}`;
  document.getElementById('apRkCount').textContent = `${st.countsToday?.rekrute || 0} / ${st.maxReKrutePerDay || 10}`;
  document.getElementById('apMpCount').textContent = `${st.countsToday?.mailpulse || 0} / ${st.maxMailPulsePerDay || 5}`;
  document.getElementById('apNextScan').textContent = st.running
    ? 'Scan en cours...'
    : (st.nextScanAt ? new Date(st.nextScanAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : 'En pause');

  document.getElementById('apModeSelect').value = st.mode || 'autopilot_safe';
  document.getElementById('apAtsSelect').value = st.atsMode || 'clean_ats';
  document.getElementById('apMinScore').value = st.minAutoScore || 85;

  const br = document.getElementById('apBreakerAlert');
  if (st.circuitBreaker?.tripped) {
    br.style.display = 'block';
    br.textContent = `🚨 Coupe-circuit anti-ban déclenché : ${st.circuitBreaker.reason}`;
  } else {
    br.style.display = 'none';
  }

  const mpEl = document.getElementById('apMailPulseList');
  mpEl.innerHTML = mpBatch.length
    ? mpBatch.map((m) => {
        const gmailUrl = `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(m.email)}&su=${encodeURIComponent(m.subject)}&body=${encodeURIComponent(m.body)}`;
        return `<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;padding:10px;border:1px solid #1e293b;border-radius:10px;background:#0f172a;">
          <div><strong>${esc(m.company)}</strong> <span class="badge blue">${esc(m.city)}</span><br/><small style="color:#94a3b8;">${esc(m.email)}</small></div>
          <div style="display:flex;gap:6px;">
            <a class="btn primary" href="${gmailUrl}" target="_blank" style="text-decoration:none;padding:5px 10px;font-size:12px;">✉️ Ouvrir Gmail</a>
            <button class="btn ap-mp-done" data-email="${esc(m.email)}" style="padding:5px 10px;font-size:12px;">✓ Envoyé</button>
          </div>
        </div>`;
      }).join('')
    : '<div style="color:#94a3b8;font-size:12px;">Tous les emails de la liste ont été traités.</div>';

  mpEl.querySelectorAll('.ap-mp-done').forEach((btn) => {
    btn.addEventListener('click', async () => {
      await fetch('/api/autopilot/mailpulse-sent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: btn.dataset.email }),
      });
      loadAutopilot();
    });
  });

  const qEl = document.getElementById('apQueueList');
  const queue = st.queue || [];
  qEl.innerHTML = queue.length
    ? queue.map((q) => `<div style="display:flex;justify-content:space-between;align-items:center;padding:8px;border:1px solid #1e293b;border-radius:8px;">
        <div><strong>${esc(q.title)}</strong> <span class="badge blue">${esc(q.source)}</span> <span class="badge green">${q.score}%</span><br/><small style="color:#94a3b8;">${esc(q.reason || '')}</small></div>
        <a class="btn" href="${esc(q.url)}" target="_blank" style="text-decoration:none;padding:4px 8px;">Ouvrir ↗</a>
      </div>`).join('')
    : '<div style="color:#94a3b8;">Aucune offre en attente pour le moment.</div>';

  const logsEl = document.getElementById('apLogsList');
  logsEl.innerHTML = (st.logs || []).length
    ? st.logs.map((l) => {
        const col = l.level === 'success' ? '#4ade80' : (l.level === 'error' ? '#f87171' : (l.level === 'warn' ? '#fbbf24' : '#cbd5e1'));
        return `<div style="color:${col};">[${new Date(l.at).toLocaleTimeString('fr-FR')}] ${esc(l.message)}</div>`;
      }).join('')
    : '<div style="color:#94a3b8;">En attente du premier scan...</div>';
}

document.getElementById('apToggleBtn')?.addEventListener('click', async () => {
  if (!cachedAutopilot) return;
  await fetch('/api/autopilot/config', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ enabled: !cachedAutopilot.enabled }),
  });
  loadAutopilot();
});

document.getElementById('apSaveCfgBtn')?.addEventListener('click', async () => {
  await fetch('/api/autopilot/config', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      mode: document.getElementById('apModeSelect').value,
      atsMode: document.getElementById('apAtsSelect').value,
      minAutoScore: Number(document.getElementById('apMinScore').value),
      resetCircuitBreaker: true,
    }),
  });
  loadAutopilot();
});

document.getElementById('apScanNowBtn')?.addEventListener('click', async () => {
  const btn = document.getElementById('apScanNowBtn');
  btn.textContent = '⏳ Scan en cours...';
  btn.disabled = true;
  try {
    await fetch('/api/autopilot/scan-now', { method: 'POST' });
    await loadAutopilot();
    await loadApplications();
  } finally {
    btn.textContent = '⚡ Lancer un scan maintenant';
    btn.disabled = false;
  }
});

// --- TAB 6C: LINKEDIN RECENT HIRING POSTS ---
let cachedFeedLeads = [];

async function loadFeedLeads() {
  try {
    const res = await fetch('/api/feed/leads');
    const data = await res.json();
    if (!data.ok) return;
    cachedFeedLeads = data.leads || [];
    document.getElementById('feedKpiTotal').textContent = data.total || 0;
    document.getElementById('feedKpiEmails').textContent = data.withEmail || 0;
    document.getElementById('feedKpiStrong').textContent = cachedFeedLeads.filter((l) => (l.score || 0) >= 60).length;
    document.getElementById('feedKpiLast').textContent = data.lastScrapedAt
      ? new Date(data.lastScrapedAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
      : '—';
    renderFeedLeads();
  } catch {}
}

function renderFeedLeads() {
  const listEl = document.getElementById('feedLeadsList');
  if (!listEl) return;
  const q = (document.getElementById('feedSearchInput')?.value || '').trim().toLowerCase();
  const minSc = Number(document.getElementById('feedMinScore')?.value || 30);
  const onlyEmail = Boolean(document.getElementById('feedOnlyEmail')?.checked);

  const items = cachedFeedLeads.filter((l) => {
    if ((l.score || 0) < minSc) return false;
    if (onlyEmail && !(l.emails || []).length) return false;
    if (q && !`${l.author} ${l.snippet} ${(l.emails || []).join(' ')} ${(l.matchedSkills || []).join(' ')}`.toLowerCase().includes(q)) return false;
    return true;
  });

  if (!items.length) {
    listEl.innerHTML = '<div class="panel" style="text-align:center;color:#94a3b8;">Aucune publication correspondante. Clique sur <strong>🔍 Scraper Posts Récents LinkedIn</strong> pour analyser le fil trié par récents.</div>';
    return;
  }

  listEl.innerHTML = items.map((l) => {
    const email = (l.emails || [])[0] || '';
    const gmailSubject = `Candidature Ingénieur d'État IT Full-Stack (Java / Angular / React · Ex-OCP) — Akram Benlyazidi Hassani`;
    const gmailBody = `Bonjour ${l.author},\n\nSuite à votre publication LinkedIn, je vous transmets ma candidature. Ingénieur d'État IT (EMSI, ex-stagiaire OCP Group en Java/Spring Boot, Angular, React, Python, Docker & CI/CD), je suis disponible immédiatement.\n\nBien cordialement,\nAkram Benlyazidi Hassani\n+212 6 79 28 89 93\nLinkedIn : https://www.linkedin.com/in/akram-benlyazidihassani-639820455/\nGitHub : https://github.com/akrambenlyazidihassani-create`;
    const gmailUrl = email ? `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(email)}&su=${encodeURIComponent(gmailSubject)}&body=${encodeURIComponent(gmailBody)}` : '';
    return `
      <div class="panel" style="margin:0;">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;flex-wrap:wrap;margin-bottom:6px;">
          <div>
            <strong style="font-size:14px;color:#fff;">${esc(l.author)}</strong>
            <span class="badge blue" style="margin-left:6px;">${esc(l.source)}</span>
            <span class="badge" style="margin-left:4px;background:#312e81;color:#c7d2fe;">🕒 ${esc(l.postedAgo)}</span>
          </div>
          <span class="badge green">Match CV : ${l.score}%</span>
        </div>
        <div style="display:flex;gap:5px;flex-wrap:wrap;margin-bottom:8px;">
          ${(l.matchedSkills || []).map((sk) => `<span class="badge" style="background:#1e293b;color:#38bdf8;">${esc(sk)}</span>`).join('')}
          ${(l.emails || []).map((em) => `<span class="badge" style="background:#14532d;color:#86efac;">✉️ ${esc(em)}</span>`).join('')}
        </div>
        <p style="font-size:12.5px;color:#cbd5e1;line-height:1.45;margin:0 0 10px;">${esc(l.snippet)}…</p>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <a class="btn" href="${esc(l.url)}" target="_blank" style="text-decoration:none;padding:5px 10px;font-size:12px;">🔗 Voir le post</a>
          ${gmailUrl ? `<a class="btn primary" href="${gmailUrl}" target="_blank" style="text-decoration:none;padding:5px 10px;font-size:12px;">✉️ Postuler par Email</a>` : ''}
          <button class="btn feed-add-app" data-id="${esc(l.id)}" style="padding:5px 10px;font-size:12px;">➕ Ajouter au Suivi</button>
        </div>
      </div>`;
  }).join('');

  listEl.querySelectorAll('.feed-add-app').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const lead = cachedFeedLeads.find((x) => x.id === btn.dataset.id);
      if (!lead) return;
      await fetch('/api/applications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          company: lead.author,
          role: `Post LinkedIn (${(lead.matchedSkills || []).slice(0, 2).join(', ') || 'IT'})`,
          city: 'Maroc',
          source: (lead.emails || []).length ? 'Email Direct' : 'LinkedIn',
          status: 'À postuler',
          matchScore: lead.score,
          url: lead.url,
          notes: `Détecté dans Veille Posts RH (${lead.postedAgo})${(lead.emails || []).length ? ' · Email: ' + lead.emails[0] : ''}`,
          appliedAt: new Date().toISOString().slice(0, 10),
        }),
      });
      btn.textContent = '✓ Ajouté !';
      btn.disabled = true;
      loadApplications();
    });
  });
}

document.getElementById('feedScanBtn')?.addEventListener('click', async () => {
  const btn = document.getElementById('feedScanBtn');
  btn.disabled = true;
  btn.textContent = '⏳ Scraping posts récents...';
  try {
    const keywords = (document.getElementById('feedKeywordsInput')?.value || '').trim();
    await fetch('/api/feed/scan', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ keywords }),
    });
    await loadFeedLeads();
  } finally {
    btn.disabled = false;
    btn.textContent = '🔍 Scraper Posts Récents LinkedIn';
  }
});

document.getElementById('feedSearchInput')?.addEventListener('input', renderFeedLeads);
document.getElementById('feedMinScore')?.addEventListener('change', renderFeedLeads);
document.getElementById('feedOnlyEmail')?.addEventListener('change', renderFeedLeads);

// Init
renderPsCommands();
loadApplications();
loadMarketStats();
loadPortals();
loadMasterCv();
loadCompanies();
loadToolsStatus();
loadAutopilot();
loadFeedLeads();
