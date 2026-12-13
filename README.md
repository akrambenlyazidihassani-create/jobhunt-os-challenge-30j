# JobHunt OS — Automated Job Search & Content Studio (30-Day IT Challenge)

> **All-in-one local-first job search operating system** combining browser automation, 30-minute recurring job scanning & auto-apply (LinkedIn + ReKrute), ATS-tailored 1-page PDF CV generation, email read tracking, market analytics, and a 9:16 vertical video capsule studio with Google AI Studio (Gemini 2.5 Flash TTS) voice-over.

---

## 1. System Architecture

```mermaid
flowchart LR
    subgraph Chrome["Google Chrome (User Authenticated Session)"]
        EXT1["Antigravity Chrome Bridge\n(MV3 Extension)"]
        EXT2["MailPulse\n(Gmail Pixel Extension)"]
        EXT3["JobFinder Alerts\n(Date & Timeframe Alerts)"]
    end

    subgraph Local["Local Node.js Services (127.0.0.1)"]
        S1["Chrome Bridge Server\n:3847 (HTTP + WS)"]
        S2["MailPulse Read Tracker\n:3849 (Tracking Pixel)"]
        S3["JobHunt OS + Autopilot\n:3860 (Dashboard + APIs + TTS)"]
    end

    EXT1 <-->|WebSocket| S1
    EXT2 -->|Pixel /track/:id.png| S2
    S3 <-->|/command & /tabs| S1
    S3 -->|Read stats| S2
    S3 -->|Gemini 2.5 Flash TTS| G["Google AI Studio API"]
```

---

## 2. Repository Map

| Path | Role | Port / Type |
|---|---|---|
| `jobhunt-hub/` | **JobHunt OS** web portal, Application Tracker, 60-day Market Analytics (`336` jobs), 500 Moroccan IT Companies directory, **Autopilot 30-min engine** (`autopilot.mjs`), **Beast Capsules 9:16 Studio** (`public/capsules.html`), and **Gemini TTS proxy** (`POST /api/tts/gemini`). | `http://127.0.0.1:3860` |
| `chrome-agent-bridge/` | Zero-dependency Node.js HTTP/WebSocket bridge + Chrome MV3 extension allowing local scripts and AI agents to inspect and interact with authenticated Chrome tabs (DOM, iframes, `agentId` clicks/typing/selects). | `http://127.0.0.1:3847` |
| `email-read-tracker/` | **MailPulse** Gmail read-receipt server (`1x1` transparent PNG pixel) + Chrome extension for spontaneous email outreach tracking. | `http://127.0.0.1:3849` |
| `jobfinder-alerts/` | Chrome MV3 alert extension scanning LinkedIn & ReKrute with timeframe (`1h`, `24h`, `7d`) and exact publication date (`YYYY-MM-DD`) filters + sort by recency/score. | Chrome Extension |
| `jobfinder/` | Scraped market datasets (`deep_linkedin.json`, `deep_portals.json`, `raw_rekrute.json`, `market_stats.json`) and candidate batches. | JSON / Markdown |
| `maroc-it-500-entreprises.csv` | Curated database of 500 Moroccan IT companies, ESNs, banks, insurers & startups (`133` with public recruitment emails). | CSV / HTML |
| `CV_Master_Template.docx` / `.pdf` | Master 1-page A4 CV template (`Times New Roman`, photo, phone, LinkedIn, GitHub). | Master Template |
| `tailored_cvs/` | Per-offer tailored 1-page `.docx` and `.pdf` CVs verified in Word. | Output Folder |
| `start-all.ps1` / `start-autopilot.ps1` | PowerShell launchers for all 3 local servers (linked to Windows Scheduled Task `JobHuntOS_Autopilot_0830` at `08:30` daily). | Windows PowerShell |

---

## 3. Quick Start (For Human Users)

### Prerequisites
- **Node.js v20+** (zero npm dependencies required for the core servers)
- **Google Chrome** (logged into LinkedIn, ReKrute, Gmail)
- **Microsoft Word** (Windows COM, used for exact 1-page PDF export verification)
- *(Optional)* Free **Google AI Studio API Key** (`https://aistudio.google.com/apikey`) for Gemini 2.5 Flash TTS voice-over.

### Step 1 — Configure local environment (never committed)
Create `jobhunt-hub/.env`:
```env
GEMINI_API_KEY=your_google_ai_studio_api_key
```

### Step 2 — Start all 3 servers
Run in PowerShell:
```powershell
.\start-autopilot.ps1
```
Or launch individually:
```powershell
cd chrome-agent-bridge; node bridge/server.mjs     # Port 3847
cd email-read-tracker;  node server/index.mjs      # Port 3849
cd jobhunt-hub;         node server.mjs            # Port 3860
```

### Step 3 — Load the 3 Chrome Extensions
1. Open `chrome://extensions/` → enable **Developer Mode**.
2. Click **Load unpacked** for each folder:
   - `chrome-agent-bridge/extension`
   - `email-read-tracker/extension`
   - `jobfinder-alerts/extension`
3. If an extension goes idle after a restart, click **Reload (↻)** on `Antigravity Chrome Bridge`.

### Step 4 — Open JobHunt OS
Visit **`http://127.0.0.1:3860/`**:
- **📊 Suivi Candidatures:** Pipeline, statuses, match scores, CSV export.
- **📈 Analyse Marché (60j):** Posting day/hour heatmaps, stack distribution, multi-filters.
- **🧠 Adaptateur CV IA:** Tailor CV keywords to any pasted job description.
- **🇲🇦 Portails Maroc (17) & 🏢 Entreprises (500):** Direct portal links & recruiter emails.
- **🤖 Autopilot (30 min):** ON/OFF toggle, `Scan Now`, daily quotas, `inject_1pt` / `clean_ats` mode, and daily 5-email MailPulse outreach queue.
- **🎬 Capsules 30J (Beast):** 9:16 Neo-Brutalist video capsule studio with kinetic captions, Web Audio SFX, retention curve, Shot-Director plan, and Gemini 2.5 Flash TTS WAV generator (`/capsules.html`).

---

## 4. Technical Reference & Handoff Guide (For AI Agents)

> **Instructions for any AI agent resuming or extending this repository:**

### A. Key API Endpoints
- **Chrome Agent Bridge (`http://127.0.0.1:3847`)**
  - `GET /tabs` — Lists all Chrome tabs across windows (`{ id, windowId, active, title, url }`).
  - `POST /command` — Body `{ action, tabId?, params? }`. Supported actions: `focus_tab`, `navigate` (`params.url`), `get_page` (returns `{ url, title, text, elements[] }` where each interactive element has a stable `agentId`), `click` (`agentId` | `selector` | `text`), `type` (`agentId` | `selector`, `text`), `select` (`agentId` | `selector`, `value`).
  - *Note:* `query` is NOT a supported action; always use `get_page` → `result.elements` + `agentId`!
- **JobHunt OS (`http://127.0.0.1:3860`)**
  - `GET/POST /api/applications`, `PATCH/DELETE /api/applications/:id`, `GET /api/applications/export.csv`
  - `GET /api/autopilot/status`, `POST /api/autopilot/config`, `POST /api/autopilot/scan-now`, `POST /api/autopilot/mailpulse-sent`
  - `GET /api/market/stats`, `GET /api/market/jobs`, `GET /api/companies`, `GET /api/portals`
  - `GET /api/tts/status`, `POST /api/tts/gemini` (converts Gemini 2.5 Flash TTS 24kHz PCM into RIFF/WAVE `audio/wav`).
- **MailPulse (`http://127.0.0.1:3849`)**
  - `GET /track/<id>.png` — Logs email read timestamp and returns a `1x1` transparent PNG.

### B. Known Automation Gotchas (Save Time — Already Solved)
1. **Multi-window Chrome focus:** Always pass an explicit `tabId` and call `focus_tab` before `navigate` / `get_page` when multiple Chrome windows are open.
2. **LinkedIn Easy Apply hidden inputs:**
   - Privacy checkboxes (`J'accepte`) and radio buttons often have `opacity: 0` and are omitted from `get_page` elements. Click them via `click { selector: 'input[type="checkbox"]' }` or `div:nth-child(N) > fieldset input[type="radio"]`.
   - Always click modal navigation buttons (`Next`, `Review`, `Submit application`) by **exact `e.label` + `e.agentId`** from `get_page` (never loose `text: "Review"` which can match `"Actively reviewing applicants"`).
   - Numeric salary fields reject units like `"10000 MAD"` — type pure integers (`"10000"`).
3. **ReKrute.com scraping:**
   - Every job card renders a `"Lancer 4K"` link (`?#matching4K`) **before** the real job title link with the same offer ID. Filter out `/lancer 4k/i` **before** adding the ID to your `seen` Set.
   - ReKrute occasionally returns `CDbException: CDbConnection failed` during midnight maintenance — detect and retry gracefully.
4. **Word COM PDF export on Windows:**
   - Always write modified `word/document.xml` in **UTF-8 without BOM** (`New-Object System.Text.UTF8Encoding($false)`).
   - Clear Word resiliency keys (`HKCU:\Software\Microsoft\Office\16.0\Word\Resiliency\*`) before batch exports and verify `$doc.ComputeStatistics(2) -eq 1` (strictly 1 page).
5. **Anti-Ban Guardrails (`jobhunt-hub/autopilot.mjs`):**
   - Morocco active window: `08:30–19:30`, randomized jitter (`27–34 min`), daily caps (`15` LinkedIn / `10` ReKrute / `5` MailPulse), and automatic circuit-breaker on any LinkedIn captcha/checkpoint.

### C. Security & Privacy Rules
- **NEVER commit** `.env`, API keys, passwords, or personal auth cookies (protected by `.gitignore`).
- **NEVER bypass** CAPTCHAs or anti-bot challenges; pause and notify the user if triggered.
- Keep this repository **Private**.
