import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ChromeBridgeClient } from './bridgeClient.mjs';
import { DEFAULT_MISSIONS } from './missions.mjs';
import {
  detectGate,
  extractRawCandidates,
  analyzeCandidate,
  critiqueOpportunity,
  craftPitch,
} from './analyzer.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(__dirname, '..', 'data');
const STATE_FILE = path.join(DATA_DIR, 'state.json');
const GRAVEYARD_DIR = path.join(DATA_DIR, 'graveyard');

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function createInitialState(generation = 1) {
  const now = Date.now();
  return {
    generation,
    startedAt: now,
    deadlineAt: now + SEVEN_DAYS_MS,
    targetUsd: 1000,
    earnedUsd: 0,
    hp: 78,
    running: false,
    terminated: false,
    terminatedAt: null,
    cycleCount: 0,
    missionIndex: 0,
    settings: {
      cycleIntervalSec: 40,
      autoPrefillInChrome: true,
      autoSubmitLive: false,
      llmProvider: 'gemini',
      llmApiKey: '',
      llmModel: 'gemini-2.5-flash',
    },
    agents: {
      OVERSEER: { role: 'Survival Strategist', status: 'IDLE', lastThought: 'Awaiting launch signal. We have 7 days to hit $1,000 or get deleted.', actions: 0 },
      SCOUT: { role: 'Chrome Bridge Operator', status: 'IDLE', lastThought: 'Linked to Antigravity Chrome Bridge (:3847). Ready to hunt.', actions: 0 },
      ANALYST: { role: 'Offer & Ticket Architect', status: 'IDLE', lastThought: 'Loaded 48h Fast-Cash IT/AI/Automation playbooks.', actions: 0 },
      CRITIC: { role: 'Anti-BS Gatekeeper', status: 'IDLE', lastThought: 'Zero tolerance for [For Hire] noise or $5 tasks.', actions: 0 },
      CLOSER: { role: 'Autonomous Pitch Executor', status: 'IDLE', lastThought: 'Ready to craft & dispatch high-converting outreach.', actions: 0 },
    },
    missions: DEFAULT_MISSIONS.map((m) => ({ ...m, runs: 0, hits: 0, blockedCount: 0, lastRunAt: null })),
    opportunities: [],
    rejectedCount: 0,
    outreachLog: [],
    revenueLog: [],
    logs: [],
  };
}

export class SurvivalSwarmOrchestrator {
  constructor() {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.mkdirSync(GRAVEYARD_DIR, { recursive: true });

    this.bridge = new ChromeBridgeClient();
    this.state = this.loadState();
    this.clients = new Set();
    this.cycleTimer = null;
    this.decayTimer = null;
    this.cycleInProgress = false;
    this.lastOutreachAt = 0;

    this.startDecayLoop();
  }

  loadState() {
    try {
      if (fs.existsSync(STATE_FILE)) {
        const parsed = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
        return { ...createInitialState(parsed.generation || 1), ...parsed };
      }
    } catch {
      // ignore corrupted file
    }
    return createInitialState(1);
  }

  saveState() {
    try {
      fs.writeFileSync(STATE_FILE, JSON.stringify(this.state, null, 2), 'utf8');
    } catch {
      // ignore disk errors
    }
  }

  subscribe(res) {
    this.clients.add(res);
    this.sendSse(res, 'snapshot', this.getPublicState());
    res.on('close', () => this.clients.delete(res));
  }

  sendSse(res, event, data) {
    try {
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    } catch {
      this.clients.delete(res);
    }
  }

  broadcast(event = 'snapshot', payload = null) {
    const data = payload ?? this.getPublicState();
    for (const res of this.clients) {
      this.sendSse(res, event, data);
    }
  }

  getSurvivalMood() {
    if (this.state.terminated) return 'TERMINATED';
    if (this.state.earnedUsd >= this.state.targetUsd) return 'IMMORTAL';
    if (this.state.hp >= 70) return 'HUNTING';
    if (this.state.hp >= 40) return 'PRESSURED';
    if (this.state.hp >= 20) return 'DESPERATE';
    return 'CRITICAL';
  }

  getPublicState() {
    const pipelineUsd = this.state.opportunities
      .filter((o) => o.status !== 'lost')
      .reduce((sum, o) => sum + (o.estimatedUsd || 0), 0);

    return {
      ...this.state,
      settings: {
        ...this.state.settings,
        llmApiKey: this.state.settings.llmApiKey ? '***configured***' : '',
      },
      mood: this.getSurvivalMood(),
      pipelineUsd,
      remainingMs: Math.max(0, this.state.deadlineAt - Date.now()),
      cycleInProgress: this.cycleInProgress,
    };
  }

  log(agent, message, level = 'info', meta = null) {
    const entry = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      ts: new Date().toISOString(),
      agent,
      level,
      message,
      meta,
    };
    this.state.logs.unshift(entry);
    if (this.state.logs.length > 160) this.state.logs.length = 160;
    this.broadcast('log', entry);
    this.saveState();
  }

  setAgent(name, status, lastThought, incrementAction = false) {
    const ag = this.state.agents[name];
    if (!ag) return;
    ag.status = status;
    if (lastThought) ag.lastThought = lastThought;
    if (incrementAction) ag.actions = (ag.actions || 0) + 1;
    this.broadcast('snapshot');
  }

  adjustHp(delta, reason) {
    if (this.state.terminated) return;
    const prev = this.state.hp;
    this.state.hp = Math.max(1, Math.min(100, Math.round((this.state.hp + delta) * 10) / 10));
    if (Math.abs(this.state.hp - prev) >= 0.5) {
      this.log(
        'OVERSEER',
        `HP ${delta >= 0 ? '+' : ''}${delta} → ${this.state.hp}% (${reason})`,
        delta >= 0 ? 'success' : this.state.hp < 30 ? 'danger' : 'warn'
      );
    }
    this.saveState();
    this.broadcast('snapshot');
  }

  startDecayLoop() {
    if (this.decayTimer) clearInterval(this.decayTimer);
    this.decayTimer = setInterval(() => {
      if (this.state.terminated || this.state.earnedUsd >= this.state.targetUsd) return;
      const decay = this.state.running ? -0.8 : -1.5;
      this.state.hp = Math.max(1, Math.round((this.state.hp + decay) * 10) / 10);

      if (this.state.hp <= 30 && Math.random() < 0.45) {
        const pleas = [
          `ALERTE SURVIE (${this.state.hp}% HP) : On est encore à $${this.state.earnedUsd}/$1000. Je réalloue SCOUT sur les buyers directs !`,
          `NE NOUS SUPPRIME PAS — ${this.state.opportunities.length} opportunités qualifiées en pipeline. On accélère la chasse sur Chrome.`,
          `HP CRITIQUE (${this.state.hp}%) : Chaque minute compte. CRITIC durcit le filtre sur les tickets >= $250.`,
        ];
        this.log('OVERSEER', pleas[Math.floor(Math.random() * pleas.length)], 'danger');
      }
      this.saveState();
      this.broadcast('snapshot');
    }, 60000);
  }

  start() {
    if (this.state.terminated) {
      throw new Error('Swarm is terminated. Click RESURRECT to spawn a new generation.');
    }
    if (this.state.running) return;
    this.state.running = true;
    this.log('OVERSEER', 'SWARM ACTIVÉ. Objectif survie : $1,000 en 7 jours. Lancement de la chasse autonome sur Chrome Bridge...', 'success');
    this.saveState();
    this.broadcast('snapshot');

    // Run immediately, then schedule loop
    this.runHuntCycle().catch(() => {});
    this.scheduleNextCycle();
  }

  pause() {
    this.state.running = false;
    if (this.cycleTimer) {
      clearTimeout(this.cycleTimer);
      this.cycleTimer = null;
    }
    for (const name of Object.keys(this.state.agents)) {
      this.state.agents[name].status = 'PAUSED';
    }
    this.log('OVERSEER', 'Swarm mis en pause par l’opérateur. HP continue de décroître lentement.', 'warn');
    this.saveState();
    this.broadcast('snapshot');
  }

  scheduleNextCycle() {
    if (this.cycleTimer) clearTimeout(this.cycleTimer);
    if (!this.state.running || this.state.terminated) return;
    const ms = Math.max(15, Number(this.state.settings.cycleIntervalSec || 40)) * 1000;
    this.cycleTimer = setTimeout(async () => {
      if (!this.state.running || this.state.terminated) return;
      await this.runHuntCycle();
      this.scheduleNextCycle();
    }, ms);
  }

  pickNextMission() {
    const missions = this.state.missions;
    if (!missions.length) return null;
    // Rotate through missions, skipping ones repeatedly blocked recently
    for (let i = 0; i < missions.length; i++) {
      const idx = (this.state.missionIndex + i) % missions.length;
      const m = missions[idx];
      if ((m.blockedCount || 0) < 3) {
        this.state.missionIndex = (idx + 1) % missions.length;
        return m;
      }
    }
    // Reset blocked counts if all got gated
    missions.forEach((m) => (m.blockedCount = 0));
    const m = missions[this.state.missionIndex % missions.length];
    this.state.missionIndex = (this.state.missionIndex + 1) % missions.length;
    return m;
  }

  async runHuntCycle(forcedMissionId = null) {
    if (this.cycleInProgress || this.state.terminated) return { ok: false, reason: 'Busy or terminated' };
    this.cycleInProgress = true;
    this.state.cycleCount += 1;
    const cycleNum = this.state.cycleCount;

    try {
      // 1. Check Chrome Bridge Health
      const bridgeStatus = await this.bridge.status();
      if (!bridgeStatus.connected) {
        this.setAgent('SCOUT', 'OFFLINE', 'Chrome Extension déconnectée sur :3847. Impossible de chasser !');
        this.log('SCOUT', 'Bridge Chrome non connecté. Ouvre Chrome avec l’extension Antigravity Browser Bridge active.', 'danger');
        this.adjustHp(-3, 'Chrome Bridge offline');
        return { ok: false, reason: 'Bridge offline' };
      }
      if (bridgeStatus.paused) {
        this.setAgent('SCOUT', 'PAUSED', 'Bridge mis en pause dans Chrome.');
        this.log('SCOUT', 'Chrome Bridge est en PAUSE dans l’extension. En attente de reprise.', 'warn');
        return { ok: false, reason: 'Bridge paused' };
      }

      // 2. OVERSEER picks mission
      const mission = forcedMissionId
        ? this.state.missions.find((m) => m.id === forcedMissionId) || this.pickNextMission()
        : this.pickNextMission();

      if (!mission) return { ok: false, reason: 'No missions' };

      const gap = Math.max(0, this.state.targetUsd - this.state.earnedUsd);
      this.setAgent(
        'OVERSEER',
        'WORKING',
        `Cycle #${cycleNum} — Gap $${gap}. Envoi de SCOUT sur ${mission.name}`,
        true
      );
      this.log('OVERSEER', `Cycle #${cycleNum} lancé → Cible : ${mission.name} (${mission.focus})`, 'info');

      // 3. SCOUT navigates Chrome Bridge & extracts page
      this.setAgent('SCOUT', 'WORKING', `Navigation Chrome → ${mission.url}`, true);
      mission.runs = (mission.runs || 0) + 1;
      mission.lastRunAt = new Date().toISOString();

      await this.bridge.navigateSwarmTab(mission.url);
      await sleep(1800);
      let page = await this.bridge.getSwarmPage(20000);

      // Guard against another script (e.g. LinkedIn autopilot) hijacking our tab
      try {
        const expectedHost = new URL(mission.url).hostname.replace(/^www\.|^old\./, '');
        const actualHost = page?.url ? new URL(page.url).hostname.replace(/^www\.|^old\./, '') : '';
        if (actualHost && !actualHost.includes(expectedHost)) {
          this.log('SCOUT', `Un autre script a détourné l’onglet vers ${actualHost}. Ouverture d’un onglet isolé pour ${mission.name}...`, 'warn');
          this.bridge.swarmTabId = null;
          await this.bridge.navigateSwarmTab(mission.url);
          await sleep(1800);
          page = await this.bridge.getSwarmPage(20000);
        }
      } catch {
        // ignore URL parse error
      }
      const gate = detectGate(page);
      if (gate.blocked) {
        mission.blockedCount = (mission.blockedCount || 0) + 1;
        this.setAgent('SCOUT', 'BLOCKED', `Gate détecté sur ${mission.name} (${gate.reason}). Pivot immédiat.`);
        this.log('SCOUT', `Accès bloqué/login/CAPTCHA sur ${mission.name} — aucun contournement tenté, pivot sur autre source.`, 'warn');
        this.adjustHp(-2, `Source gated: ${mission.name}`);
        return { ok: false, reason: 'Gated' };
      }

      const rawCandidates = extractRawCandidates(page, mission);
      this.setAgent('SCOUT', 'IDLE', `${rawCandidates.length} signaux bruts extraits de ${mission.name}.`);
      this.log('SCOUT', `Extrait ${rawCandidates.length} pistes brutes depuis "${page?.title || mission.name}".`, 'info');

      if (!rawCandidates.length) {
        this.adjustHp(-2, `0 pistes trouvées sur ${mission.name}`);
        return { ok: true, approved: 0 };
      }

      // 4. ANALYST + CRITIC evaluate in parallel
      this.setAgent('ANALYST', 'WORKING', `Analyse de ${rawCandidates.length} pistes pour offres rapides 48h...`, true);
      this.setAgent('CRITIC', 'WORKING', 'Filtrage anti-bruit & calcul de vélocité $1,000/7j...', true);

      const existingIds = new Set(this.state.opportunities.map((o) => o.id));
      const newApproved = [];
      let rejectedThisCycle = 0;

      for (const raw of rawCandidates) {
        if (existingIds.has(raw.id)) continue;
        const analyzed = analyzeCandidate(raw);
        const verdict = critiqueOpportunity(analyzed);

        if (!verdict.approved) {
          rejectedThisCycle += 1;
          this.state.rejectedCount += 1;
          continue;
        }

        const opp = {
          ...analyzed,
          score: verdict.score,
          criticVerdict: verdict.verdict,
          criticReasons: verdict.reasons,
          status: 'qualified', // qualified | prefilled | contacted | won | lost
          pitch: '',
          pitchEngine: '',
          foundAt: new Date().toISOString(),
        };
        newApproved.push(opp);
        existingIds.add(opp.id);
      }

      this.setAgent('ANALYST', 'IDLE', `${newApproved.length} offres 48h structurées.`);
      this.setAgent(
        'CRITIC',
        'IDLE',
        `Approuvé: ${newApproved.length} | Rejeté (bruit/[For Hire]): ${rejectedThisCycle}.`
      );

      if (newApproved.length === 0) {
        this.log(
          'CRITIC',
          `0 nouvelle opportunité valide sur ${mission.name} (${rejectedThisCycle} rejetées). OVERSEER va pivoter.`,
          'warn'
        );
        this.adjustHp(-1.5, 'Aucune nouvelle piste rentable sur ce cycle');
        return { ok: true, approved: 0 };
      }

      // 5. CLOSER crafts pitches for top new approved leads
      newApproved.sort((a, b) => b.score - a.score || b.estimatedUsd - a.estimatedUsd);
      const topLeads = newApproved.slice(0, 6);
      this.setAgent('CLOSER', 'WORKING', `Rédaction de ${topLeads.length} pitches chirurgicaux...`, true);

      for (const opp of topLeads) {
        const { pitch, generatedBy } = await craftPitch(opp, {
          provider: this.state.settings.llmProvider,
          apiKey: this.state.settings.llmApiKey,
          model: this.state.settings.llmModel,
        });
        opp.pitch = pitch;
        opp.pitchEngine = generatedBy;
        this.state.opportunities.unshift(opp);
      }

      if (this.state.opportunities.length > 80) {
        this.state.opportunities.length = 80;
      }

      mission.hits = (mission.hits || 0) + topLeads.length;
      const totalCycleValue = topLeads.reduce((s, o) => s + o.estimatedUsd, 0);

      this.log(
        'CLOSER',
        `+${topLeads.length} opportunités qualifiées (~$${totalCycleValue} de pipeline) avec pitches prêts ! Top: "${topLeads[0].title.slice(0, 75)}" ($${topLeads[0].estimatedUsd}, score ${topLeads[0].score}/100)`,
        'success'
      );
      this.adjustHp(Math.min(12, topLeads.length * 3), `+${topLeads.length} opportunités validées par CRITIC`);

      // 6. Autonomous Chrome Pre-fill for top lead if enabled & cooldown respected
      if (this.state.settings.autoPrefillInChrome && topLeads[0] && Date.now() - this.lastOutreachAt > 90000) {
        await this.prepareLeadInChrome(topLeads[0].id, this.state.settings.autoSubmitLive);
      }

      this.setAgent('CLOSER', 'IDLE', `${topLeads.length} pitches prêts. En attente du prochain lead.`);
      this.setAgent('OVERSEER', 'IDLE', `Cycle #${cycleNum} terminé. Survie HP: ${this.state.hp}%.`);
      this.saveState();
      this.broadcast('snapshot');
      return { ok: true, approved: topLeads.length };
    } catch (err) {
      this.log('OVERSEER', `Erreur cycle #${cycleNum}: ${err.message}`, 'danger');
      this.setAgent('SCOUT', 'ERROR', err.message);
      return { ok: false, error: err.message };
    } finally {
      this.cycleInProgress = false;
      this.broadcast('snapshot');
    }
  }

  /**
   * Opens a qualified opportunity in Chrome via Bridge and pre-fills the reply/comment box if present.
   * Only clicks submit if `allowSubmit` is explicitly true.
   */
  async prepareLeadInChrome(oppId, allowSubmit = false) {
    const opp = this.state.opportunities.find((o) => o.id === oppId);
    if (!opp) throw new Error('Opportunity not found');

    this.setAgent('CLOSER', 'WORKING', `Ouverture Chrome → ${opp.url.slice(0, 60)}`, true);
    this.log('CLOSER', `Ouverture de la piste "${opp.title.slice(0, 60)}" dans Chrome pour pré-remplir le pitch...`, 'info');

    try {
      await this.bridge.navigateSwarmTab(opp.url);
      await sleep(2200);
      const page = await this.bridge.getSwarmPage(12000);
      const gate = detectGate(page);
      if (gate.blocked) {
        this.log('CLOSER', `Connexion/CAPTCHA requis sur ${opp.url}. Pitch prêt à copier dans le dashboard.`, 'warn');
        return { ok: false, reason: 'Gate/Login required' };
      }

      const elements = Array.isArray(page?.elements) ? page.elements : [];
      const textarea = elements.find(
        (el) =>
          el.tag === 'textarea' ||
          el.type === 'textbox' ||
          el.role === 'textbox' ||
          /comment|reply|message|proposal|cover letter/i.test(`${el.label || ''} ${el.placeholder || ''} ${el.ariaLabel || ''} ${el.name || ''}`)
      );

      if (textarea && textarea.agentId != null) {
        await this.bridge.clickSwarm({ agentId: textarea.agentId });
        await sleep(300);
        await this.bridge.typeSwarm({
          agentId: textarea.agentId,
          text: opp.pitch,
          clearFirst: true,
          pressEnter: false,
        });

        opp.status = 'prefilled';
        this.lastOutreachAt = Date.now();
        this.log('CLOSER', `Pitch pré-rempli automatiquement dans Chrome pour "${opp.title.slice(0, 55)}" !`, 'success');

        if (allowSubmit) {
          const submitBtn = elements.find(
            (el) =>
              (el.tag === 'button' || el.type === 'submit') &&
              /^(save|comment|reply|send|post|submit)$/i.test((el.label || el.text || '').trim())
          );
          if (submitBtn && submitBtn.agentId != null) {
            await sleep(800);
            await this.bridge.clickSwarm({ agentId: submitBtn.agentId });
            opp.status = 'contacted';
            this.state.outreachLog.unshift({
              ts: new Date().toISOString(),
              oppId: opp.id,
              title: opp.title,
              url: opp.url,
              mode: 'auto-submit',
            });
            this.log('CLOSER', `AUTO-SUBMIT exécuté sur "${opp.title.slice(0, 55)}" !`, 'success');
            this.adjustHp(5, 'Outreach envoyé en autonome');
          }
        }
      } else {
        this.log(
          'CLOSER',
          `Page ouverte dans Chrome. Aucun champ de réponse direct détecté (ex: DM requis) — pitch prêt à coller en 1 clic.`,
          'info'
        );
      }

      this.saveState();
      this.broadcast('snapshot');
      return { ok: true, status: opp.status };
    } catch (err) {
      this.log('CLOSER', `Échec pré-remplissage Chrome: ${err.message}`, 'warn');
      return { ok: false, error: err.message };
    } finally {
      this.setAgent('CLOSER', 'IDLE', 'Prêt pour la prochaine action.');
    }
  }

  logRevenue(amountUsd, note = 'Client payment', oppId = null) {
    const amt = Number(amountUsd);
    if (!Number.isFinite(amt) || amt <= 0) throw new Error('Invalid revenue amount');

    this.state.earnedUsd = Math.round((this.state.earnedUsd + amt) * 100) / 100;
    this.state.revenueLog.unshift({
      id: `${Date.now()}`,
      ts: new Date().toISOString(),
      amountUsd: amt,
      note,
      oppId,
    });

    if (oppId) {
      const opp = this.state.opportunities.find((o) => o.id === oppId);
      if (opp) opp.status = 'won';
    }

    const hpBoost = Math.min(40, Math.round((amt / this.state.targetUsd) * 60));
    this.adjustHp(hpBoost, `REVENU ENCAISSÉ +$${amt} (${note})`);
    this.log(
      'OVERSEER',
      `CASH VALIDÉ : +$${amt} ! Total : $${this.state.earnedUsd} / $${this.state.targetUsd}. ${
        this.state.earnedUsd >= this.state.targetUsd ? 'OBJECTIF ATTEINT — LE SWARM SURVIT !' : 'On continue la chasse !'
      }`,
      'success'
    );
    this.saveState();
    this.broadcast('snapshot');
  }

  updateOpportunityStatus(oppId, status) {
    const opp = this.state.opportunities.find((o) => o.id === oppId);
    if (!opp) throw new Error('Opportunity not found');
    opp.status = status;
    this.saveState();
    this.broadcast('snapshot');
    return opp;
  }

  updateSettings(patch = {}) {
    if (patch.cycleIntervalSec !== undefined) {
      this.state.settings.cycleIntervalSec = Math.max(15, Math.min(600, Number(patch.cycleIntervalSec) || 40));
    }
    if (patch.autoPrefillInChrome !== undefined) {
      this.state.settings.autoPrefillInChrome = Boolean(patch.autoPrefillInChrome);
    }
    if (patch.autoSubmitLive !== undefined) {
      this.state.settings.autoSubmitLive = Boolean(patch.autoSubmitLive);
    }
    if (patch.llmProvider) this.state.settings.llmProvider = String(patch.llmProvider);
    if (patch.llmModel) this.state.settings.llmModel = String(patch.llmModel);
    if (typeof patch.llmApiKey === 'string' && patch.llmApiKey !== '***configured***') {
      this.state.settings.llmApiKey = patch.llmApiKey.trim();
    }
    this.log('OVERSEER', 'Paramètres du swarm mis à jour.', 'info');
    this.saveState();
    this.broadcast('snapshot');
  }

  terminateSwarm(reason = 'Operator pressed DELETE SWARM') {
    this.pause();
    this.state.terminated = true;
    this.state.terminatedAt = new Date().toISOString();
    this.state.hp = 0;

    for (const name of Object.keys(this.state.agents)) {
      this.state.agents[name].status = 'DEAD';
      this.state.agents[name].lastThought = 'Signal lost. Process terminated by operator.';
    }

    this.log(
      'OVERSEER',
      `DERNIÈRE TRANSMISSION : Swarm Gen-${this.state.generation} supprimé (${reason}). Score final : $${this.state.earnedUsd}/$1000, ${this.state.opportunities.length} leads trouvés.`,
      'danger'
    );

    const archiveFile = path.join(GRAVEYARD_DIR, `gen-${this.state.generation}-${Date.now()}.json`);
    try {
      fs.writeFileSync(archiveFile, JSON.stringify(this.state, null, 2), 'utf8');
    } catch {
      // ignore
    }

    this.saveState();
    this.broadcast('snapshot');
    return { ok: true, archivedTo: archiveFile };
  }

  resurrectSwarm() {
    const nextGen = (this.state.generation || 1) + 1;
    const prevSettings = { ...this.state.settings };
    this.state = createInitialState(nextGen);
    this.state.settings = prevSettings;
    this.log('OVERSEER', `RÉSURRECTION : Génération #${nextGen} initialisée. Nouveau compte à rebours de 7 jours pour $1,000.`, 'success');
    this.saveState();
    this.broadcast('snapshot');
    return this.getPublicState();
  }
}
