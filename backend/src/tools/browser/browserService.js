import { chromium } from 'playwright';
import { validateWebsiteUrl } from '../web/urlValidator.js';

export const DEFAULT_BROWSER_TIMEOUT_MS = 15_000;
export const DEFAULT_MAX_EXTRACTED_CHARS = 6_000;

function isTimeoutError(err) {
  return (
    err?.name === 'TimeoutError' ||
    String(err?.message || '').toLowerCase().includes('timeout')
  );
}

function wrapBrowserError(err, action) {
  if (err?.code === 'INVALID_URL' || err?.code === 'NO_ACTIVE_PAGE') {
    return err;
  }
  if (isTimeoutError(err)) {
    const wrapped = new Error(`Browser ${action} timed out.`);
    wrapped.code = 'BROWSER_TIMEOUT';
    wrapped.statusCode = 504;
    return wrapped;
  }
  const wrapped = new Error(err?.message || `Browser ${action} failed.`);
  wrapped.code = 'BROWSER_ERROR';
  wrapped.statusCode = 502;
  return wrapped;
}

export class BrowserAutomationService {
  constructor({ launcher = chromium, defaultTimeoutMs = DEFAULT_BROWSER_TIMEOUT_MS } = {}) {
    this.launcher = launcher;
    this.defaultTimeoutMs = defaultTimeoutMs;
    this.browser = null;
    this.context = null;
    this.page = null;
  }

  async _ensurePage(timeoutMs = this.defaultTimeoutMs) {
    if (!this.browser || !this.browser.isConnected()) {
      this.browser = await this.launcher.launch({ headless: true });
      this.context = await this.browser.newContext();
      this.page = await this.context.newPage();
    } else if (!this.page || this.page.isClosed()) {
      if (!this.context) {
        this.context = await this.browser.newContext();
      }
      this.page = await this.context.newPage();
    }

    this.page.setDefaultTimeout(timeoutMs);
    this.page.setDefaultNavigationTimeout(timeoutMs);
    return this.page;
  }

  async navigate(rawUrl, { timeoutMs = this.defaultTimeoutMs } = {}) {
    const check = validateWebsiteUrl(rawUrl);
    if (!check.valid) {
      const err = new Error(check.error);
      err.code = 'INVALID_URL';
      throw err;
    }

    try {
      const page = await this._ensurePage(timeoutMs);
      await page.goto(check.url, { waitUntil: 'domcontentloaded', timeout: timeoutMs });
      return {
        url: page.url(),
        title: await page.title(),
      };
    } catch (err) {
      throw wrapBrowserError(err, 'navigation');
    }
  }

  async getPageTitle({ url, timeoutMs = this.defaultTimeoutMs } = {}) {
    if (url) {
      return this.navigate(url, { timeoutMs });
    }
    if (!this.page || this.page.isClosed()) {
      const err = new Error('No active browser page. Provide a URL or navigate to a page first.');
      err.code = 'NO_ACTIVE_PAGE';
      throw err;
    }

    try {
      return {
        url: this.page.url(),
        title: await this.page.title(),
      };
    } catch (err) {
      throw wrapBrowserError(err, 'title retrieval');
    }
  }

  async extractText({
    url,
    selector = 'body',
    maxChars = DEFAULT_MAX_EXTRACTED_CHARS,
    timeoutMs = this.defaultTimeoutMs,
  } = {}) {
    if (url) {
      await this.navigate(url, { timeoutMs });
    }
    if (!this.page || this.page.isClosed()) {
      const err = new Error('No active browser page. Provide a URL or navigate to a page first.');
      err.code = 'NO_ACTIVE_PAGE';
      throw err;
    }

    try {
      const locator = this.page.locator(selector).first();
      await locator.waitFor({ state: 'attached', timeout: timeoutMs });
      const rawText = await locator.innerText({ timeout: timeoutMs });
      const cleaned = rawText.replace(/\r\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
      const limit = Math.min(Math.max(Number(maxChars) || DEFAULT_MAX_EXTRACTED_CHARS, 200), 20_000);
      const truncated = cleaned.length > limit;

      return {
        url: this.page.url(),
        title: await this.page.title(),
        selector,
        charCount: cleaned.length,
        truncated,
        text: truncated ? cleaned.slice(0, limit) : cleaned,
      };
    } catch (err) {
      throw wrapBrowserError(err, 'text extraction');
    }
  }

  async submitForm({
    url,
    fields = {},
    submitSelector = 'button[type="submit"], input[type="submit"]',
    confirmed = false,
    timeoutMs = this.defaultTimeoutMs,
  } = {}) {
    const targetUrl = url || (this.page && !this.page.isClosed() ? this.page.url() : null);

    if (url) {
      const check = validateWebsiteUrl(url);
      if (!check.valid) {
        const err = new Error(check.error);
        err.code = 'INVALID_URL';
        throw err;
      }
    }

    if (confirmed !== true) {
      return {
        submitted: false,
        requiresConfirmation: true,
        code: 'CONFIRMATION_REQUIRED',
        targetUrl,
        fieldSelectors: Object.keys(fields || {}),
        submitSelector,
        message:
          'Form submission requires explicit user approval. Ask the user to confirm before submitting this form.',
      };
    }

    if (url) {
      await this.navigate(url, { timeoutMs });
    }
    if (!this.page || this.page.isClosed()) {
      const err = new Error('No active browser page. Provide a URL or navigate to a page first.');
      err.code = 'NO_ACTIVE_PAGE';
      throw err;
    }

    try {
      for (const [selector, value] of Object.entries(fields || {})) {
        await this.page.locator(selector).first().fill(String(value), { timeout: timeoutMs });
      }
      await Promise.all([
        this.page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: Math.min(timeoutMs, 3000) }).catch(() => {}),
        this.page.locator(submitSelector).first().click({ timeout: timeoutMs }),
      ]);

      return {
        submitted: true,
        url: this.page.url(),
        title: await this.page.title(),
      };
    } catch (err) {
      throw wrapBrowserError(err, 'form submission');
    }
  }

  async close() {
    if (this.page && !this.page.isClosed()) {
      await this.page.close().catch(() => {});
    }
    if (this.context) {
      await this.context.close().catch(() => {});
    }
    if (this.browser) {
      await this.browser.close().catch(() => {});
    }
    this.page = null;
    this.context = null;
    this.browser = null;
  }
}

export const browserService = new BrowserAutomationService();
