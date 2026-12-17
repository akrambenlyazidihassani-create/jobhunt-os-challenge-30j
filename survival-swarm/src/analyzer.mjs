import crypto from 'node:crypto';
import { FAST_CASH_PLAYS } from './missions.mjs';

const GATE_PATTERNS = [
  /verify you are human/i,
  /just a moment\.\.\./i,
  /attention required! \| cloudflare/i,
  /captcha/i,
  /recaptcha/i,
  /hcaptcha/i,
  /turnstile/i,
  /unusual traffic from your computer/i,
  /sign in to view/i,
  /join linkedin/i,
  /log in to continue/i,
  /whoa there, pardner/i,
  /^welcome to reddit\b/i,
  /please log in to do that/i,
];

const FOR_HIRE_NOISE = [
  /\[for hire\]/i,
  /\(for hire\)/i,
  /\[offer\]/i,
  /^for hire\b/i,
  /\blooking for work\b/i,
  /\bi am available for hire\b/i,
  /\bmy portfolio\b/i,
];

const HIRING_SIGNALS = [
  /\[hiring\]/i,
  /\(hiring\)/i,
  /\[task\]/i,
  /\bhiring\b/i,
  /\blooking for (a |an )?(dev|developer|engineer|freelancer|automation|builder|expert|coder|programmer|editor|designer)/i,
  /\bneed (a |an )?(dev|developer|script|bot|website|scraper|automation|landing page|fix)/i,
  /\bpaying\b/i,
  /\bbudget\b/i,
  /\bcontract\b/i,
  /\bfreelance\b/i,
];

export function detectGate(page) {
  const combined = `${page?.title || ''}\n${(page?.text || '').slice(0, 2500)}`;
  for (const rx of GATE_PATTERNS) {
    if (rx.test(combined)) {
      return { blocked: true, reason: `Matched gate/login/captcha pattern: ${rx.source}` };
    }
  }
  return { blocked: false, reason: null };
}

export function extractBudgetUsd(text) {
  if (!text) return null;
  // Look for $500, $1,000, $250-$500, 300 USD, €400
  const matches = [];
  const rx = /(?:\$|USD\s*|€|EUR\s*)(\d{2,5}(?:,\d{3})?)(?:\s*[-–to]+\s*(?:\$|USD\s*|€|EUR\s*)?(\d{2,5}(?:,\d{3})?))?(?:\s*\/\s*(hr|hour|h|wk|week|mo|month))?/gi;
  let m;
  while ((m = rx.exec(text)) !== null) {
    const low = Number(m[1].replace(/,/g, ''));
    const high = m[2] ? Number(m[2].replace(/,/g, '')) : low;
    const unit = (m[3] || '').toLowerCase();
    if (Number.isNaN(low) || low < 10 || low > 50000) continue;
    let est = Math.round((low + high) / 2);
    if (unit === 'hr' || unit === 'hour' || unit === 'h') {
      // Assume a realistic 10-hour sprint within 1 week
      est = Math.min(1500, est * 10);
    }
    matches.push({ raw: m[0], estimatedUsd: est, unit: unit || 'fixed' });
  }
  if (!matches.length) return null;
  matches.sort((a, b) => b.estimatedUsd - a.estimatedUsd);
  return matches[0];
}

function normalizeUrl(href, pageUrl) {
  if (!href) return null;
  try {
    return new URL(href, pageUrl).toString();
  } catch {
    return null;
  }
}

/**
 * Extracts raw candidate listings from Chrome Bridge `get_page` payload.
 */
export function extractRawCandidates(page, mission) {
  const candidates = [];
  const seen = new Set();
  const pageUrl = page?.url || mission.url;
  const elements = Array.isArray(page?.elements) ? page.elements : [];

  for (const el of elements) {
    const text = String(el.label || el.text || el.ariaLabel || '').replace(/\s+/g, ' ').trim();
    const href = normalizeUrl(el.href, pageUrl);
    if (!text || text.length < 18 || text.length > 260) continue;
    if (!href) continue;

    // Skip navigation/chrome links
    if (/\/(login|signup|register|privacy|terms|about|help|wiki|submit|prefs|message\/compose)\b/i.test(href)) {
      continue;
    }

    let isRelevantLink = false;
    if (mission.platform === 'reddit') {
      isRelevantLink = /reddit\.com\/r\/[^/]+\/comments\//i.test(href);
    } else if (mission.platform === 'hn') {
      isRelevantLink = /news\.ycombinator\.com\/item\?id=/i.test(href) || text.length > 35;
    } else if (mission.platform === 'linkedin') {
      isRelevantLink = /linkedin\.com\/(feed\/update|posts|jobs\/view)/i.test(href);
    } else if (mission.platform === 'remoteok') {
      isRelevantLink = /remoteok\.com\/remote-jobs\//i.test(href);
    } else if (mission.platform === 'wwr') {
      isRelevantLink = /weworkremotely\.com\/remote-jobs\//i.test(href);
    } else {
      isRelevantLink = text.length > 28;
    }

    if (!isRelevantLink) continue;

    const key = href.split('?')[0].toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);

    candidates.push({
      id: crypto.createHash('sha1').update(key).digest('hex').slice(0, 12),
      title: text,
      url: href,
      platform: mission.platform,
      missionId: mission.id,
      missionName: mission.name,
      agentId: el.agentId ?? null,
      snippet: text,
    });
  }

  // Fallback: if DOM links were sparse (e.g., LinkedIn/HN text feed), parse high-signal lines from page.text
  if (candidates.length < 3 && page?.text) {
    const lines = String(page.text)
      .split(/\n+/)
      .map((l) => l.trim())
      .filter((l) => l.length >= 30 && l.length <= 240);

    for (const line of lines) {
      if (HIRING_SIGNALS.some((rx) => rx.test(line)) && !FOR_HIRE_NOISE.some((rx) => rx.test(line))) {
        const key = crypto.createHash('sha1').update(`${mission.id}:${line.toLowerCase()}`).digest('hex').slice(0, 12);
        if (seen.has(key)) continue;
        seen.add(key);
        candidates.push({
          id: key,
          title: line.slice(0, 140),
          url: pageUrl,
          platform: mission.platform,
          missionId: mission.id,
          missionName: mission.name,
          agentId: null,
          snippet: line,
        });
        if (candidates.length >= 10) break;
      }
    }
  }

  return candidates.slice(0, 20);
}

/**
 * ANALYST agent: matches fast-cash offer angle & ticket estimate.
 */
export function analyzeCandidate(candidate) {
  const text = `${candidate.title} ${candidate.snippet || ''}`;
  const lower = text.toLowerCase();

  let bestPlay = FAST_CASH_PLAYS[FAST_CASH_PLAYS.length - 1];
  let maxHits = 0;
  const matchedKeywords = [];

  for (const play of FAST_CASH_PLAYS) {
    if (!play.keywords.length) continue;
    const hits = play.keywords.filter((kw) => lower.includes(kw));
    if (hits.length > maxHits) {
      maxHits = hits.length;
      bestPlay = play;
      matchedKeywords.length = 0;
      matchedKeywords.push(...hits);
    }
  }

  const budget = extractBudgetUsd(text);
  const estimatedUsd = budget ? budget.estimatedUsd : bestPlay.defaultTicket;

  return {
    ...candidate,
    playId: bestPlay.id,
    playLabel: bestPlay.label,
    deliveryWindow: bestPlay.delivery,
    pitchAngle: bestPlay.pitchAngle,
    matchedKeywords,
    budgetRaw: budget?.raw || null,
    estimatedUsd,
    analyzedAt: new Date().toISOString(),
  };
}

/**
 * CRITIC agent: ruthless anti-bullshit scoring (0-100).
 * Rejects [For Hire] posts, low-ticket noise, and vague leads.
 */
export function critiqueOpportunity(opp) {
  const text = `${opp.title} ${opp.snippet || ''}`;
  const reasons = [];
  let score = 40;

  // Hard reject: competitor/freelancer advertising themselves
  if (FOR_HIRE_NOISE.some((rx) => rx.test(text))) {
    return {
      approved: false,
      score: 5,
      verdict: 'REJECTED: Seller/freelancer post ([For Hire]), not a paying buyer.',
      reasons: ['Detected [For Hire] / self-promotion'],
    };
  }

  // 1. Buying Intent (+25)
  if (/\[hiring\]|\(hiring\)|\[task\]/i.test(text)) {
    score += 25;
    reasons.push('Explicit [Hiring]/[Task] buyer tag (+25)');
  } else if (HIRING_SIGNALS.some((rx) => rx.test(text))) {
    score += 15;
    reasons.push('Clear hiring/contract intent (+15)');
  } else {
    score -= 10;
    reasons.push('Weak buying signal (-10)');
  }

  // 2. Tech/Fast-Cash Skill Fit (+20)
  if (opp.matchedKeywords.length >= 2) {
    score += 20;
    reasons.push(`Strong fast-delivery skill match: ${opp.matchedKeywords.slice(0, 3).join(', ')} (+20)`);
  } else if (opp.matchedKeywords.length === 1) {
    score += 12;
    reasons.push(`Skill match: ${opp.matchedKeywords[0]} (+12)`);
  } else {
    score -= 5;
    reasons.push('Generic/non-technical scope (-5)');
  }

  // 3. Ticket Size vs $1,000 in 7 Days (+15 / -25)
  if (opp.budgetRaw) {
    if (opp.estimatedUsd >= 250) {
      score += 18;
      reasons.push(`Strong visible budget ${opp.budgetRaw} (~$${opp.estimatedUsd}) (+18)`);
    } else if (opp.estimatedUsd >= 100) {
      score += 8;
      reasons.push(`Mid budget ${opp.budgetRaw} (~$${opp.estimatedUsd}) (+8)`);
    } else {
      score -= 25;
      reasons.push(`Ticket too small (${opp.budgetRaw}) to hit $1,000/wk (-25)`);
    }
  } else if (opp.estimatedUsd >= 350) {
    score += 6;
    reasons.push(`High-margin niche estimate ~$${opp.estimatedUsd} (+6)`);
  }

  // 4. Direct Reachability (+8)
  if (opp.url && !opp.url.includes('/search?')) {
    score += 8;
    reasons.push('Direct thread/post URL (+8)');
  }

  score = Math.max(0, Math.min(100, score));
  const approved = score >= 58;

  return {
    approved,
    score,
    verdict: approved
      ? `APPROVED (${score}/100): Viable 7-day cash target (~$${opp.estimatedUsd}).`
      : `REJECTED (${score}/100): Too weak/low-margin for $1,000/week survival target.`,
    reasons,
  };
}

/**
 * CLOSER agent: crafts a tight, human, zero-fluff pitch.
 * Optionally uses Gemini or OpenAI API if configured; falls back to crisp deterministic pitch.
 */
export async function craftPitch(opp, llmConfig = {}) {
  const cleanTitle = opp.title.replace(/^\[?(hiring|task)\]?\s*[-:|]?\s*/i, '').trim();
  const fallbackPitch = [
    `Hey! Saw your post about "${cleanTitle.slice(0, 90)}".`,
    `${opp.pitchAngle}`,
    `For this scope, I can start today, send you a working milestone within ${opp.deliveryWindow}, and keep pricing straightforward (around $${opp.estimatedUsd} depending on exact specs).`,
    `Happy to jump on a quick 5-min chat or send a 3-bullet plan right here — what's the #1 blocker you want solved first?`,
  ].join('\n\n');

  const apiKey = llmConfig?.apiKey || process.env.GEMINI_API_KEY || process.env.OPENAI_API_KEY;
  if (!apiKey) return { pitch: fallbackPitch, generatedBy: 'heuristic-closer' };

  const provider = llmConfig?.provider || (process.env.GEMINI_API_KEY ? 'gemini' : 'openai');
  const prompt = `Write a short, punchy, human freelance outreach message (max 90 words, zero fluff, no "I hope this finds you well", no buzzwords) replying to this buyer post:
Title: ${opp.title}
Platform: ${opp.platform}
Offer angle: ${opp.playLabel} (${opp.deliveryWindow} delivery, ~$${opp.estimatedUsd})
End with one sharp question to start the conversation.`;

  try {
    if (provider === 'gemini') {
      const model = llmConfig?.model || 'gemini-2.5-flash';
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] }),
        }
      );
      if (res.ok) {
        const data = await res.json();
        const text = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
        if (text) return { pitch: text, generatedBy: `gemini:${model}` };
      }
    } else if (provider === 'openai') {
      const model = llmConfig?.model || 'gpt-4o-mini';
      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          messages: [{ role: 'user', content: prompt }],
          max_tokens: 180,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        const text = data?.choices?.[0]?.message?.content?.trim();
        if (text) return { pitch: text, generatedBy: `openai:${model}` };
      }
    }
  } catch {
    // Graceful fallback
  }

  return { pitch: fallbackPitch, generatedBy: 'heuristic-closer' };
}
