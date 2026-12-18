(() => {
  if (window.__agBridgeLoaded) return;
  window.__agBridgeLoaded = true;

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const rand = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;

  function isVisible(el) {
    if (!el || !el.getBoundingClientRect) return false;
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) {
      return false;
    }
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  function highlightElement(el) {
    try {
      const prevOutline = el.style.outline;
      const prevOffset = el.style.outlineOffset;
      el.style.outline = '2px solid #2563eb';
      el.style.outlineOffset = '2px';
      setTimeout(() => {
        el.style.outline = prevOutline;
        el.style.outlineOffset = prevOffset;
      }, 900);
    } catch {
      // ignore
    }
  }

  function getDocs() {
    const docs = [document];
    for (const f of document.querySelectorAll('iframe')) {
      try {
        if (f.contentDocument && f.contentDocument.body) docs.push(f.contentDocument);
      } catch {
        // cross-origin iframe
      }
    }
    return docs;
  }

  function queryAllDeep(selector) {
    const out = [];
    for (const d of getDocs()) {
      out.push(...Array.from(d.querySelectorAll(selector)));
    }
    return out;
  }

  function queryOneDeep(selector) {
    for (const d of getDocs()) {
      const el = d.querySelector(selector);
      if (el) return el;
    }
    return null;
  }

  function resolveElement({ agentId, selector, text }) {
    if (agentId !== undefined && agentId !== null) {
      const el = queryOneDeep(`[data-ag-id="${agentId}"]`);
      if (el) return el;
    }
    if (selector) {
      const el = queryOneDeep(selector);
      if (el) return el;
    }
    if (text) {
      const needle = text.trim().toLowerCase();
      const candidates = queryAllDeep('a, button, [role="button"], [role="menuitem"], [role="menuitemradio"], [role="option"], [role="tab"], input[type="submit"], input[type="button"], summary, label').filter(isVisible);
      const exact = candidates.find((c) => (c.innerText || c.value || '').trim().toLowerCase() === needle);
      if (exact) return exact;
      const partial = candidates.find((c) => (c.innerText || c.value || '').trim().toLowerCase().includes(needle));
      if (partial) return partial;
      // Fallback for custom React dropdown items (div/li/span/p)
      const fallback = queryAllDeep('li, div, span, p, a, button').filter((c) => {
        if (!isVisible(c)) return false;
        const t = (c.innerText || c.textContent || '').replace(/\s+/g, ' ').trim().toLowerCase();
        return t === needle || (t.includes(needle) && t.length <= needle.length + 20);
      });
      if (fallback.length > 0) return fallback[fallback.length - 1];
    }
    throw new Error(`Element not found (agentId=${agentId}, selector=${selector}, text=${text})`);
  }

  function getPageSnapshot(params = {}) {
    const maxTextLength = params.maxTextLength || 12000;
    const interactiveSelectors = [
      'a[href]',
      'button',
      'input:not([type="hidden"])',
      'textarea',
      'select',
      '[role="button"]',
      '[role="link"]',
      '[role="textbox"]',
      '[contenteditable="true"]',
      'tr[role="row"]',
    ].join(',');

    // Clear old tags
    queryAllDeep('[data-ag-id]').forEach((el) => el.removeAttribute('data-ag-id'));

    const elements = [];
    let nextId = 1;
    for (const el of queryAllDeep(interactiveSelectors)) {
      if (!isVisible(el)) continue;
      if (elements.length >= 350) break;

      const id = nextId++;
      el.setAttribute('data-ag-id', String(id));

      const tag = el.tagName.toLowerCase();
      const label =
        el.getAttribute('aria-label') ||
        el.getAttribute('placeholder') ||
        el.getAttribute('title') ||
        (el.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 120) ||
        el.value ||
        '';

      const info = {
        agentId: id,
        tag,
        type: el.getAttribute('type') || el.getAttribute('role') || undefined,
        name: el.getAttribute('name') || undefined,
        label: label.slice(0, 120),
      };
      if (tag === 'a' && el.href) info.href = el.href;
      if ((tag === 'input' || tag === 'textarea' || tag === 'select') && el.value) {
        info.value = String(el.value).slice(0, 120);
      }
      elements.push(info);
    }

    const rawText = getDocs()
      .map((d) => d.body?.innerText || '')
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
    return {
      url: window.location.href,
      title: document.title,
      scrollY: Math.round(window.scrollY),
      scrollHeight: document.documentElement.scrollHeight,
      viewportHeight: window.innerHeight,
      text: rawText.slice(0, maxTextLength),
      textTruncated: rawText.length > maxTextLength,
      elements,
    };
  }

  async function humanClick(params) {
    const el = resolveElement(params);
    el.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'center' });
    await sleep(rand(220, 420));
    highlightElement(el);

    const rect = el.getBoundingClientRect();
    const clientX = rect.left + rect.width * (0.3 + Math.random() * 0.4);
    const clientY = rect.top + rect.height * (0.3 + Math.random() * 0.4);
    const evtInit = { bubbles: true, cancelable: true, view: window, clientX, clientY };

    el.dispatchEvent(new PointerEvent('pointerover', evtInit));
    el.dispatchEvent(new MouseEvent('mouseover', evtInit));
    el.dispatchEvent(new MouseEvent('mousemove', evtInit));
    await sleep(rand(40, 110));
    el.dispatchEvent(new PointerEvent('pointerdown', evtInit));
    el.dispatchEvent(new MouseEvent('mousedown', evtInit));
    if (typeof el.focus === 'function') el.focus();
    await sleep(rand(35, 90));
    el.dispatchEvent(new PointerEvent('pointerup', evtInit));
    el.dispatchEvent(new MouseEvent('mouseup', evtInit));
    el.click();

    await sleep(rand(150, 300));
    return {
      clicked: true,
      tag: el.tagName.toLowerCase(),
      text: (el.innerText || el.value || '').trim().slice(0, 100),
      url: window.location.href,
    };
  }

  function setNativeValue(el, value) {
    const proto =
      el.tagName === 'TEXTAREA'
        ? HTMLTextAreaElement.prototype
        : el.tagName === 'SELECT'
        ? HTMLSelectElement.prototype
        : HTMLInputElement.prototype;
    const descriptor = Object.getOwnPropertyDescriptor(proto, 'value');
    if (descriptor && descriptor.set) {
      descriptor.set.call(el, value);
    } else {
      el.value = value;
    }
  }

  async function humanType(params) {
    const { text = '', clearFirst = true, pressEnter = false } = params;
    const el = resolveElement(params);
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    await sleep(rand(180, 340));
    highlightElement(el);
    el.focus();
    el.click();
    await sleep(rand(80, 160));

    const isEditable = el.isContentEditable || el.getAttribute('contenteditable') === 'true';

    if (isEditable) {
      if (clearFirst) {
        document.execCommand('selectAll', false, null);
        document.execCommand('delete', false, null);
      }
      for (const ch of String(text)) {
        el.dispatchEvent(new KeyboardEvent('keydown', { key: ch, bubbles: true }));
        document.execCommand('insertText', false, ch);
        el.dispatchEvent(new KeyboardEvent('keyup', { key: ch, bubbles: true }));
        await sleep(ch === ' ' ? rand(60, 130) : rand(30, 85));
      }
    } else {
      let current = clearFirst ? '' : String(el.value || '');
      if (clearFirst) {
        setNativeValue(el, '');
        el.dispatchEvent(new Event('input', { bubbles: true }));
      }
      for (const ch of String(text)) {
        el.dispatchEvent(new KeyboardEvent('keydown', { key: ch, bubbles: true }));
        current += ch;
        setNativeValue(el, current);
        el.dispatchEvent(new InputEvent('input', { bubbles: true, data: ch, inputType: 'insertText' }));
        el.dispatchEvent(new KeyboardEvent('keyup', { key: ch, bubbles: true }));
        await sleep(ch === ' ' ? rand(60, 130) : rand(30, 85));
      }
      el.dispatchEvent(new Event('change', { bubbles: true }));
    }

    if (pressEnter) {
      await sleep(rand(100, 220));
      const enterInit = { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true };
      el.dispatchEvent(new KeyboardEvent('keydown', enterInit));
      el.dispatchEvent(new KeyboardEvent('keypress', enterInit));
      el.dispatchEvent(new KeyboardEvent('keyup', enterInit));
      if (el.form && typeof el.form.requestSubmit === 'function') {
        try {
          el.form.requestSubmit();
        } catch {
          // ignore if form has custom submit handler
        }
      }
    }

    return { typed: true, length: String(text).length };
  }

  async function humanSelect(params) {
    const el = resolveElement(params);
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    highlightElement(el);
    await sleep(rand(120, 240));

    const targetVal = String(params.value ?? '');
    const opt = Array.from(el.options || []).find(
      (o) => o.value === targetVal || o.text.trim().toLowerCase() === targetVal.toLowerCase()
    );
    if (!opt) throw new Error(`Option "${targetVal}" not found in <select>`);

    setNativeValue(el, opt.value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    return { selected: opt.value, label: opt.text.trim() };
  }

  async function pressKey(params) {
    const key = params.key || 'Enter';
    const el = params.agentId || params.selector ? resolveElement(params) : document.activeElement || document.body;
    const init = { key, code: key, bubbles: true, cancelable: true };
    el.dispatchEvent(new KeyboardEvent('keydown', init));
    el.dispatchEvent(new KeyboardEvent('keypress', init));
    el.dispatchEvent(new KeyboardEvent('keyup', init));
    return { pressed: key };
  }

  async function smoothScroll(params) {
    const { direction = 'down', amount = 650, selector } = params;
    const target = selector ? document.querySelector(selector) : window;
    if (!target) throw new Error(`Scroll target not found: ${selector}`);

    const isWin = target === window;
    if (direction === 'top') {
      target.scrollTo({ top: 0, behavior: 'smooth' });
    } else if (direction === 'bottom') {
      const maxH = isWin ? document.documentElement.scrollHeight : target.scrollHeight;
      target.scrollTo({ top: maxH, behavior: 'smooth' });
    } else {
      const delta = direction === 'up' ? -Math.abs(amount) : Math.abs(amount);
      target.scrollBy({ top: delta, behavior: 'smooth' });
    }
    await sleep(rand(450, 750));
    return {
      scrolled: direction,
      scrollY: isWin ? Math.round(window.scrollY) : Math.round(target.scrollTop),
    };
  }

  async function waitAction(params) {
    if (params.selector) {
      const timeout = params.timeoutMs || 10000;
      const start = Date.now();
      while (Date.now() - start < timeout) {
        if (document.querySelector(params.selector)) {
          return { found: true, selector: params.selector };
        }
        await sleep(250);
      }
      throw new Error(`Timed out waiting for selector: ${params.selector}`);
    }
    const ms = params.ms || rand(500, 1200);
    await sleep(ms);
    return { waitedMs: ms };
  }

  function cleanText(el) {
    return (el?.innerText || '').replace(/\s+/g, ' ').trim();
  }

  function extractData(params) {
    const mode = params.mode;
    if (mode === 'linkedin_jobs') {
      const cards = Array.from(
        document.querySelectorAll('.job-card-container, [data-job-id], li.jobs-search-results__list-item')
      );
      const jobs = cards.slice(0, 40).map((card, idx) => {
        const linkEl = card.querySelector('a.job-card-container__link, a.job-card-list__title--link, a[href*="/jobs/view/"]');
        const companyEl = card.querySelector('.job-card-container__primary-description, .artdeco-entity-lockup__subtitle');
        const locEl = card.querySelector('.job-card-container__metadata-wrapper, .artdeco-entity-lockup__caption');
        return {
          index: idx + 1,
          jobId: card.getAttribute('data-job-id') || null,
          title: cleanText(linkEl),
          company: cleanText(companyEl),
          location: cleanText(locEl),
          url: linkEl?.href || null,
          raw: cleanText(card).slice(0, 300),
        };
      });
      return { mode, count: jobs.length, url: window.location.href, jobs };
    }

    if (mode === 'linkedin_job_detail') {
      const title = cleanText(document.querySelector('.job-details-jobs-unified-top-card__job-title, h1'));
      const company = cleanText(document.querySelector('.job-details-jobs-unified-top-card__company-name, .jobs-unified-top-card__company-name'));
      const meta = cleanText(document.querySelector('.job-details-jobs-unified-top-card__primary-description-container'));
      const desc = (document.querySelector('.jobs-description__content, #job-details')?.innerText || '').trim();
      const easyApply = Boolean(document.querySelector('.jobs-apply-button--top-card button, button.jobs-apply-button'));
      return { mode, url: window.location.href, title, company, meta, easyApply, description: desc.slice(0, 8000) };
    }

    if (mode === 'linkedin_profile') {
      const name = cleanText(document.querySelector('h1'));
      const headline = cleanText(document.querySelector('.text-body-medium.break-words'));
      const location = cleanText(document.querySelector('.text-body-small.inline.t-black--light.break-words'));
      const sections = Array.from(document.querySelectorAll('section.artdeco-card')).map((sec) => ({
        heading: cleanText(sec.querySelector('h2')),
        text: (sec.innerText || '').trim().slice(0, 2000),
      }));
      return { mode, url: window.location.href, name, headline, location, sections: sections.slice(0, 12) };
    }

    if (mode === 'rekrute_jobs') {
      const cards = Array.from(document.querySelectorAll('li.post-id, .post-id, .jobList li'));
      const jobs = cards.slice(0, 40).map((card, idx) => {
        const titleEl = card.querySelector('h2 a, a.titreJob');
        const companyEl = card.querySelector('img[alt], .company, a[title]');
        const infoItems = Array.from(card.querySelectorAll('li, .info span, em')).map(cleanText).filter(Boolean);
        return {
          index: idx + 1,
          id: card.getAttribute('id') || null,
          title: cleanText(titleEl),
          company: companyEl?.getAttribute('alt') || companyEl?.getAttribute('title') || cleanText(companyEl),
          url: titleEl?.href || null,
          details: infoItems.slice(0, 8),
          raw: cleanText(card).slice(0, 350),
        };
      });
      return { mode, count: jobs.length, url: window.location.href, jobs };
    }

    if (mode === 'rekrute_job_detail') {
      const title = cleanText(document.querySelector('h1'));
      const content = (document.querySelector('.contentbloc, .job-detail, main')?.innerText || document.body.innerText || '').trim();
      const applyBtn = document.querySelector('a.btn-postuler, button.postuler, a[href*="postuler"]');
      return {
        mode,
        url: window.location.href,
        title,
        applyUrl: applyBtn?.href || null,
        applyText: cleanText(applyBtn),
        content: content.slice(0, 8000),
      };
    }

    if (mode === 'rekrute_profile') {
      const forms = Array.from(document.querySelectorAll('form, .profil, .cv-section, main')).slice(0, 5);
      return {
        mode,
        url: window.location.href,
        title: document.title,
        text: forms.map((f) => (f.innerText || '').trim()).join('\n---\n').slice(0, 8000),
      };
    }

    throw new Error(`Unknown extract mode: ${mode}`);
  }

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg.type === 'ping') {
      sendResponse({ ok: true });
      return true;
    }

    if (msg.type === 'dom_command') {
      (async () => {
        const { action, params = {} } = msg;
        switch (action) {
          case 'get_page':
            return getPageSnapshot(params);
          case 'click':
            return humanClick(params);
          case 'type':
            return humanType(params);
          case 'select':
            return humanSelect(params);
          case 'press_key':
            return pressKey(params);
          case 'scroll':
            return smoothScroll(params);
          case 'wait':
            return waitAction(params);
          case 'extract':
            return extractData(params);
          default:
            throw new Error(`Unsupported DOM action: ${action}`);
        }
      })()
        .then((result) => sendResponse({ ok: true, result }))
        .catch((err) => sendResponse({ ok: false, error: err.message }));
      return true;
    }
    return false;
  });
})();
