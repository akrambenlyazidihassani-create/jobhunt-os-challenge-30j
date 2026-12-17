const DEFAULT_BRIDGE_URL = process.env.BRIDGE_URL || 'http://127.0.0.1:3847';

export class ChromeBridgeClient {
  constructor(baseUrl = DEFAULT_BRIDGE_URL) {
    this.baseUrl = baseUrl.replace(/\/$/, '');
    this.swarmTabId = null;
    this._lock = Promise.resolve();
  }

  /**
   * Ensures only ONE agent (SCOUT or CLOSER) touches the Chrome Bridge at a time.
   */
  async withLock(fn) {
    const prev = this._lock;
    let release;
    this._lock = new Promise((r) => {
      release = r;
    });
    await prev;
    try {
      return await fn();
    } finally {
      release();
    }
  }

  async request(path, method = 'GET', body = null, timeoutMs = 45000) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(`${this.baseUrl}${path}`, {
        method,
        headers: body ? { 'Content-Type': 'application/json' } : undefined,
        body: body ? JSON.stringify(body) : undefined,
        signal: controller.signal,
      });
      const text = await res.text();
      let data;
      try {
        data = JSON.parse(text);
      } catch {
        data = { raw: text };
      }
      if (!res.ok) {
        throw new Error(data?.error || `Bridge HTTP ${res.status}`);
      }
      return data;
    } finally {
      clearTimeout(timer);
    }
  }

  async status() {
    try {
      return await this.request('/status', 'GET', null, 6000);
    } catch (err) {
      return { bridge: 'offline', connected: false, paused: false, error: err.message };
    }
  }

  async command(action, params = {}, timeoutMs = 45000) {
    const res = await this.request('/command', 'POST', { action, params, timeoutMs }, timeoutMs + 3000);
    if (res && res.ok === false) {
      throw new Error(res.error || `Command ${action} failed`);
    }
    return res.result ?? res;
  }

  async pause() {
    return this.request('/pause', 'POST');
  }

  async resume() {
    return this.request('/resume', 'POST');
  }

  async listTabs() {
    const res = await this.request('/tabs', 'GET', null, 10000);
    return res.result || [];
  }

  /**
   * Navigates using a dedicated Swarm tab so we don't hijack the user's main tab.
   */
  async navigateSwarmTab(url) {
    return this.withLock(async () => {
      if (this.swarmTabId) {
        try {
          const tabs = await this.listTabs();
          const exists = tabs.some((t) => t.id === this.swarmTabId);
          if (!exists) this.swarmTabId = null;
        } catch {
          this.swarmTabId = null;
        }
      }

      if (!this.swarmTabId) {
        const res = await this.command('navigate', { url, newTab: true }, 35000);
        if (res?.id) this.swarmTabId = res.id;
        return res;
      }

      const res = await this.command('navigate', { url, tabId: this.swarmTabId }, 35000);
      if (res?.id) this.swarmTabId = res.id;
      return res;
    });
  }

  async getSwarmPage(maxTextLength = 18000) {
    return this.withLock(async () => {
      const params = { maxTextLength };
      if (this.swarmTabId) params.tabId = this.swarmTabId;
      return this.command('get_page', params, 25000);
    });
  }

  async scrollSwarmPage(direction = 'down', amount = 800) {
    return this.withLock(async () => {
      const params = { direction, amount };
      if (this.swarmTabId) params.tabId = this.swarmTabId;
      return this.command('scroll', params, 15000);
    });
  }

  async clickSwarm(target) {
    return this.withLock(async () => {
      const params = { ...target };
      if (this.swarmTabId) params.tabId = this.swarmTabId;
      return this.command('click', params, 20000);
    });
  }

  async typeSwarm(target) {
    return this.withLock(async () => {
      const params = { ...target };
      if (this.swarmTabId) params.tabId = this.swarmTabId;
      return this.command('type', params, 30000);
    });
  }
}
