(() => {
  if (window.__jobFinderAlertsLoaded) return;
  window.__jobFinderAlertsLoaded = true;

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const clean = (el) => (el?.innerText || el?.textContent || '').replace(/\s+/g, ' ').trim();

  async function waitForLinkedInCards(timeoutMs = 11000) {
    const start = Date.now();
    const selector = 'button[aria-label^="Dismiss "][aria-label$=" job"], a[href*="/jobs/view/"], [data-occludable-job-id], [data-job-id]';
    while (Date.now() - start < timeoutMs) {
      if (document.querySelectorAll(selector).length > 0) {
        await sleep(900);
        return;
      }
      await sleep(450);
    }
  }

  async function extractLinkedInJobs() {
    await waitForLinkedInCards(11000);

    const seen = new Set();
    const jobs = [];

    // Strategy 1 (LinkedIn 2026 /jobs/search-results/ UI):
    // Every job card is a div[role="button"] paired with a "Dismiss <Title> job" button
    const dismissBtns = Array.from(document.querySelectorAll('button[aria-label^="Dismiss "][aria-label$=" job"]'));
    for (const dBtn of dismissBtns) {
      if (jobs.length >= 25) break;
      const aria = dBtn.getAttribute('aria-label') || '';
      const titleFromAria = aria.replace(/^Dismiss\s+/i, '').replace(/\s+job$/i, '').trim();
      const card =
        dBtn.closest('[role="button"]') ||
        dBtn.parentElement?.querySelector('[role="button"]') ||
        dBtn.parentElement?.parentElement?.querySelector('[role="button"]') ||
        dBtn.parentElement;
      if (!card) continue;

      const rawText = clean(card);
      const lines = (card.innerText || '')
        .split('\n')
        .map((l) => l.trim())
        .filter((l) => l && !/^dismiss/i.test(l));

      const title = titleFromAria || lines[0] || '';
      if (!title || title.length < 3) continue;

      // Filter out duplicate title lines / "Selected," / "(Verified job)"
      const nonTitleLines = lines.filter(
        (l) => !l.toLowerCase().includes(title.toLowerCase()) && !/^selected/i.test(l)
      );
      const company = nonTitleLines[0] || 'Company on LinkedIn';
      const location = nonTitleLines[1] || 'Morocco';
      const postedLine = nonTitleLines.find((l) => /ago|hour|day|minute|semaine|jour|heure/i.test(l)) || '';
      const easyApply = /easy apply|candidature simplifiée/i.test(rawText);

      // Try to extract numeric jobId from any attribute on card/ancestors
      let jobId = null;
      let node = card;
      for (let depth = 0; depth < 4 && node && !jobId; depth++) {
        for (const attr of Array.from(node.attributes || [])) {
          const m = String(attr.value || '').match(/\b(4\d{9}|3\d{9})\b/);
          if (m) {
            jobId = m[1];
            break;
          }
        }
        node = node.parentElement;
      }

      const key = jobId || `${title.toLowerCase()}::${company.toLowerCase()}`;
      if (seen.has(key)) continue;
      seen.add(key);

      const url = jobId
        ? `https://www.linkedin.com/jobs/view/${jobId}/`
        : `https://www.linkedin.com/jobs/search-results/?keywords=${encodeURIComponent(`${title} ${company}`)}&geoId=102787409`;

      jobs.push({
        source: 'LinkedIn',
        title,
        company,
        location: postedLine ? `${location} · ${postedLine}` : location,
        easyApply,
        url,
        snippet: rawText.slice(0, 220),
      });
    }

    if (jobs.length > 0) return jobs;

    // Strategy 2 (Classic LinkedIn /jobs/search/ UI): direct /jobs/view/ links
    const links = Array.from(document.querySelectorAll('a[href*="/jobs/view/"], a[href*="currentJobId="]'));
    for (const link of links) {
      if (jobs.length >= 25) break;
      const href = link.href || '';
      const idMatch = href.match(/\/jobs\/view\/(\d+)/) || href.match(/currentJobId=(\d+)/);
      const canonicalUrl = idMatch
        ? `https://www.linkedin.com/jobs/view/${idMatch[1]}/`
        : href.split('?')[0];
      if (!canonicalUrl || seen.has(canonicalUrl)) continue;

      const card = link.closest('li, [data-occludable-job-id], [data-job-id], .job-card-container, .base-card') || link.parentElement;
      const rawText = clean(card);
      const title = clean(link.querySelector('strong, span[aria-hidden="true"]') || link);
      if (!title || title.length < 3) continue;

      seen.add(canonicalUrl);
      const lines = (card?.innerText || '').split('\n').map((l) => l.trim()).filter(Boolean);
      const company =
        clean(card?.querySelector('.artdeco-entity-lockup__subtitle, .job-card-container__primary-description, .base-search-card__subtitle')) ||
        lines[1] ||
        'Company on LinkedIn';
      const location =
        clean(card?.querySelector('.artdeco-entity-lockup__caption, .job-card-container__metadata-wrapper, .job-search-card__location')) ||
        lines[2] ||
        'Morocco';
      const easyApply = /easy apply|candidature simplifiée/i.test(rawText);

      jobs.push({
        source: 'LinkedIn',
        title,
        company,
        location,
        easyApply,
        url: canonicalUrl,
        snippet: rawText.slice(0, 220),
      });
    }
    return jobs;
  }

  function extractReKruteJobs() {
    const cards = Array.from(document.querySelectorAll('li.post-id, .post-id'));
    const jobs = [];
    for (const card of cards.slice(0, 20)) {
      const link = card.querySelector('h2 a, a.titreJob');
      if (!link?.href) continue;
      const title = clean(link);
      const companyImg = card.querySelector('img[alt], a[title]');
      const company = companyImg?.getAttribute('alt') || companyImg?.getAttribute('title') || 'Entreprise ReKrute';
      const raw = clean(card);
      jobs.push({
        source: 'ReKrute',
        title,
        company,
        location: 'Morocco',
        easyApply: true,
        url: link.href,
        snippet: raw.slice(0, 220),
      });
    }
    return jobs;
  }

  function setNativeValue(el, value) {
    const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const desc = Object.getOwnPropertyDescriptor(proto, 'value');
    if (desc?.set) desc.set.call(el, value);
    else el.value = value;
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }

  function showToast(text) {
    const existing = document.getElementById('jf-toast');
    if (existing) existing.remove();
    const div = document.createElement('div');
    div.id = 'jf-toast';
    div.textContent = text;
    div.style.cssText = [
      'position:fixed', 'bottom:20px', 'right:20px', 'z-index:999999',
      'background:#0f172a', 'color:#f8fafc', 'border:2px solid #22c55e',
      'padding:12px 16px', 'border-radius:10px', 'font-family:system-ui,sans-serif',
      'font-size:13px', 'font-weight:600', 'box-shadow:0 10px 25px rgba(0,0,0,0.4)',
    ].join(';');
    document.body.appendChild(div);
    setTimeout(() => div.remove(), 9000);
  }

  function autoFillVisibleInputs(candidate) {
    const inputs = Array.from(document.querySelectorAll('input[type="text"], input[type="tel"], input[type="email"], input[type="url"]'));
    let filled = 0;
    for (const inp of inputs) {
      if (inp.value && inp.value.trim().length > 0) continue;
      const hint = `${inp.name || ''} ${inp.id || ''} ${inp.placeholder || ''} ${inp.getAttribute('aria-label') || ''}`.toLowerCase();
      if (hint.includes('phone') || hint.includes('téléphone') || hint.includes('mobile')) {
        setNativeValue(inp, candidate.phone);
        filled++;
      } else if (hint.includes('email') || hint.includes('mail')) {
        setNativeValue(inp, candidate.email);
        filled++;
      } else if (hint.includes('city') || hint.includes('ville') || hint.includes('location')) {
        setNativeValue(inp, candidate.city);
        filled++;
      } else if (hint.includes('linkedin')) {
        setNativeValue(inp, candidate.linkedin);
        filled++;
      } else if (hint.includes('github') || hint.includes('portfolio')) {
        setNativeValue(inp, candidate.github);
        filled++;
      }
    }
    return filled;
  }

  async function assistedApply(candidate) {
    const host = window.location.hostname;
    await sleep(800);

    if (host.includes('linkedin.com')) {
      const applyBtn =
        document.querySelector('.jobs-apply-button--top-card button, button.jobs-apply-button') ||
        Array.from(document.querySelectorAll('button')).find((b) =>
          /easy apply|candidature simplifiée|apply|postuler/i.test(clean(b))
        );
      if (!applyBtn) {
        showToast('JobFinder: No Apply button found on this page.');
        return { ok: false, reason: 'No Apply button found' };
      }
      applyBtn.scrollIntoView({ behavior: 'smooth', block: 'center' });
      await sleep(500);
      applyBtn.click();
      await sleep(1400);

      const filled = autoFillVisibleInputs(candidate);
      showToast(`JobFinder: Easy Apply opened (${filled} field(s) auto-filled). Review & click Submit!`);
      return { ok: true, site: 'LinkedIn', filled };
    }

    if (host.includes('rekrute.com')) {
      const postulerBtn =
        document.querySelector('a.btn-postuler, button.postuler, a[href*="postuler"], button[id*="postuler"]') ||
        Array.from(document.querySelectorAll('a, button')).find((b) => /postuler/i.test(clean(b)));
      if (!postulerBtn) {
        showToast('JobFinder: Bouton "Postuler" introuvable sur cette page.');
        return { ok: false, reason: 'No Postuler button found' };
      }
      postulerBtn.scrollIntoView({ behavior: 'smooth', block: 'center' });
      await sleep(500);
      postulerBtn.click();
      await sleep(1200);
      const filled = autoFillVisibleInputs(candidate);
      showToast(`JobFinder: Formulaire ReKrute ouvert (${filled} champ(s) pré-remplis). Vérifie et valide !`);
      return { ok: true, site: 'ReKrute', filled };
    }

    return { ok: false, reason: 'Unsupported site' };
  }

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg.type === 'ping') {
      sendResponse({ ok: true });
      return true;
    }
    if (msg.type === 'extract_jobs') {
      (async () => {
        const jobs = msg.source === 'ReKrute' ? extractReKruteJobs() : await extractLinkedInJobs();
        sendResponse({ ok: true, jobs });
      })();
      return true;
    }
    if (msg.type === 'assisted_apply') {
      assistedApply(msg.candidate).then(sendResponse);
      return true;
    }
    return false;
  });
})();
