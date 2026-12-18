import { chromium, type Browser, type BrowserContext, type Locator, type Page } from 'playwright';

export type ActionRecord =
  | { type: 'goto'; url: string; code: string; description: string }
  | { type: 'click'; ref: string; code: string; description: string }
  | { type: 'fill'; ref: string; text: string; code: string; description: string }
  | { type: 'select'; ref: string; value: string; code: string; description: string }
  | { type: 'press'; key: string; code: string; description: string };

export interface ElementMeta {
  ref: string;
  tag: string;
  type: string;
  role: string;
  name: string;
  label: string;
  placeholder: string;
  testId: string;
  id: string;
  text: string;
  value: string;
  checked?: boolean;
  cssPath: string;
}

interface SnapshotPayload {
  items: ElementMeta[];
  nextRef: number;
}

interface RefEntry {
  meta: ElementMeta;
  locator: Locator;
  code: string;
}

const ROLE_LOCATOR_ROLES = new Set([
  'button',
  'link',
  'textbox',
  'searchbox',
  'checkbox',
  'radio',
  'combobox',
  'spinbutton',
  'slider',
  'heading',
  'status',
  'alert',
  'menuitem',
  'tab',
  'option',
  'switch',
]);

export function jsString(value: string): string {
  return `'${value
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "\\'")
    .replace(/\r/g, '\\r')
    .replace(/\n/g, '\\n')}'`;
}

function isFormControl(meta: ElementMeta): boolean {
  return ['input', 'select', 'textarea'].includes(meta.tag);
}

function candidateLocators(page: Page, meta: ElementMeta): Array<{ locator: Locator; code: string }> {
  const candidates: Array<{ locator: Locator; code: string }> = [];

  if (meta.testId) {
    candidates.push({
      locator: page.getByTestId(meta.testId),
      code: `page.getByTestId(${jsString(meta.testId)})`,
    });
  }
  if (isFormControl(meta) && meta.label) {
    candidates.push({
      locator: page.getByLabel(meta.label, { exact: true }),
      code: `page.getByLabel(${jsString(meta.label)})`,
    });
  }
  if (isFormControl(meta) && meta.placeholder) {
    candidates.push({
      locator: page.getByPlaceholder(meta.placeholder, { exact: true }),
      code: `page.getByPlaceholder(${jsString(meta.placeholder)})`,
    });
  }
  if (ROLE_LOCATOR_ROLES.has(meta.role) && meta.name) {
    candidates.push({
      locator: page.getByRole(meta.role as Parameters<Page['getByRole']>[0], { name: meta.name, exact: true }),
      code: `page.getByRole(${jsString(meta.role)}, { name: ${jsString(meta.name)} })`,
    });
  }
  if (!isFormControl(meta) && meta.text) {
    candidates.push({
      locator: page.getByText(meta.text, { exact: true }),
      code: `page.getByText(${jsString(meta.text)}, { exact: true })`,
    });
  }
  candidates.push({
    locator: page.locator(meta.cssPath),
    code: `page.locator(${jsString(meta.cssPath)})`,
  });
  return candidates;
}

export class BrowserSession {
  readonly steps: ActionRecord[] = [];
  readonly consoleErrors: string[] = [];
  readonly failedRequests: string[] = [];
  private nextRef = 1;
  private readonly refs = new Map<string, RefEntry>();

  private constructor(
    private readonly browser: Browser,
    private readonly context: BrowserContext,
    private readonly page: Page,
  ) {
    this.attachListeners();
  }

  static async launch(options: { headless?: boolean } = {}): Promise<BrowserSession> {
    const browser = await chromium.launch({ headless: options.headless ?? true });
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    // tsx/esbuild keepNames emits __name() calls inside evaluated functions; provide it in the page.
    await context.addInitScript({ content: 'globalThis.__name = (fn) => fn;' });
    const page = await context.newPage();
    page.setDefaultTimeout(3000);
    page.setDefaultNavigationTimeout(10000);
    return new BrowserSession(browser, context, page);
  }

  private attachListeners(): void {
    this.page.on('console', (msg) => {
      if (msg.type() === 'error') this.consoleErrors.push(msg.text());
    });
    this.page.on('pageerror', (error) => {
      this.consoleErrors.push(error.message);
    });
    this.page.on('requestfailed', (request) => {
      const reason = request.failure()?.errorText ?? 'failed';
      this.failedRequests.push(`${request.method()} ${request.url()} (${reason})`);
    });
    this.page.on('response', (response) => {
      if (response.status() >= 400) {
        this.failedRequests.push(`HTTP ${response.status()} ${response.request().method()} ${response.url()}`);
      }
    });
  }

  async snapshot(): Promise<string> {
    const payload = await this.page.evaluate((startRef: number): SnapshotPayload => {
      const primarySelector = [
        'a[href]',
        'button',
        'input:not([type="hidden"])',
        'select',
        'textarea',
        'h1',
        'h2',
        'h3',
        'h4',
        'h5',
        'h6',
        'p',
        'li',
        'td',
        'th',
        'label',
        'output',
        'summary',
        'legend',
        '[role]',
        '[contenteditable="true"]',
        '[data-testid]',
      ].join(',');

      const normalize = (value: string | null | undefined): string =>
        (value ?? '').replace(/\s+/g, ' ').trim();

      const isVisible = (el: Element): boolean => {
        const style = window.getComputedStyle(el);
        if (style.display === 'none' || style.visibility === 'hidden' || style.visibility === 'collapse') {
          return false;
        }
        if (el.getAttribute('aria-hidden') === 'true') return false;
        const rect = el.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0;
      };

      const getLabel = (el: Element): string => {
        const labelledBy = el.getAttribute('aria-labelledby');
        if (labelledBy) {
          const texts = labelledBy
            .split(/\s+/)
            .map((id) => document.getElementById(id)?.textContent ?? '')
            .join(' ');
          const normalized = normalize(texts);
          if (normalized) return normalized;
        }
        const id = el.getAttribute('id');
        if (id) {
          const labels = Array.from(document.querySelectorAll('label')).filter(
            (label) => label.getAttribute('for') === id,
          );
          if (labels.length > 0) {
            const normalized = normalize(labels.map((label) => label.textContent).join(' '));
            if (normalized) return normalized;
          }
        }
        const wrapping = el.closest('label');
        if (wrapping) {
          const clone = wrapping.cloneNode(true) as HTMLElement;
          clone.querySelectorAll('input,select,textarea,button').forEach((node) => node.remove());
          const normalized = normalize(clone.textContent);
          if (normalized) return normalized;
        }
        return '';
      };

      const getRole = (el: Element, tag: string): string => {
        const explicit = el.getAttribute('role');
        if (explicit) return explicit.trim().split(/\s+/)[0] ?? 'text';
        if (tag === 'button') return 'button';
        if (tag === 'a' && el.hasAttribute('href')) return 'link';
        if (tag === 'select') return 'combobox';
        if (tag === 'textarea') return 'textbox';
        if (tag === 'input') {
          const type = (el.getAttribute('type') ?? 'text').toLowerCase();
          if (['button', 'submit', 'reset', 'image'].includes(type)) return 'button';
          if (type === 'checkbox') return 'checkbox';
          if (type === 'radio') return 'radio';
          if (type === 'range') return 'slider';
          if (type === 'number') return 'spinbutton';
          if (type === 'search') return 'searchbox';
          return 'textbox';
        }
        if (/^h[1-6]$/.test(tag)) return 'heading';
        if (tag === 'li') return 'listitem';
        if (tag === 'td') return 'cell';
        if (tag === 'th') return 'columnheader';
        if (tag === 'output') return 'status';
        return 'text';
      };

      const getCssPath = (el: Element): string => {
        if (el.id) return `#${CSS.escape(el.id)}`;
        const parts: string[] = [];
        let node: Element | null = el;
        while (node && node !== document.body && node !== document.documentElement) {
          let part = node.tagName.toLowerCase();
          const parent: Element | null = node.parentElement;
          if (parent) {
            const sameTag = Array.from(parent.children).filter(
              (child) => child.tagName === node!.tagName,
            );
            if (sameTag.length > 1) {
              part += `:nth-of-type(${sameTag.indexOf(node) + 1})`;
            }
          }
          parts.unshift(part);
          node = parent;
        }
        return parts.join(' > ');
      };

      const isContainerTag = (tag: string): boolean =>
        ['div', 'section', 'article', 'main', 'aside', 'header', 'footer', 'nav', 'form', 'span'].includes(tag);

      const isInteractiveTag = (el: Element, tag: string): boolean => {
        if (['a', 'button', 'input', 'select', 'textarea'].includes(tag)) return true;
        if (el.hasAttribute('contenteditable')) return true;
        const role = el.getAttribute('role');
        return role !== null && ['button', 'link', 'textbox', 'checkbox', 'radio', 'combobox', 'menuitem', 'tab'].includes(role);
      };

      let counter = startRef;
      const seen = new Set<Element>();
      const items: ElementMeta[] = [];
      const elements = Array.from(document.querySelectorAll(primarySelector));

      for (const el of elements) {
        if (seen.has(el) || !isVisible(el)) continue;
        const tag = el.tagName.toLowerCase();
        if (isContainerTag(tag) && el.querySelector(primarySelector)) continue;

        const text = normalize((el as HTMLElement).innerText ?? el.textContent);
        const ariaLabel = normalize(el.getAttribute('aria-label'));
        const label = getLabel(el);
        const placeholder = normalize(el.getAttribute('placeholder'));
        const testId = normalize(el.getAttribute('data-testid'));
        const id = normalize(el.getAttribute('id'));
        const type = tag === 'input' ? (el.getAttribute('type') ?? 'text').toLowerCase() : '';
        const role = getRole(el, tag);

        let value = '';
        let checked: boolean | undefined;
        if (el instanceof HTMLInputElement) {
          if (type === 'checkbox' || type === 'radio') checked = el.checked;
          value = el.value;
        } else if (el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement) {
          value = el.value;
        }

        const isForm = ['input', 'select', 'textarea'].includes(tag);
        const textForName = isForm ? '' : text;
        const submitValue = el instanceof HTMLInputElement && ['button', 'submit', 'reset'].includes(type) ? el.value : '';
        const name = ariaLabel || label || textForName || normalize(el.getAttribute('alt')) || submitValue || placeholder;
        if (!name && !value && !isInteractiveTag(el, tag) && tag !== 'label' && tag !== 'legend') continue;

        let ref = el.getAttribute('data-provenbug-ref');
        if (!ref) {
          ref = `e${counter++}`;
          el.setAttribute('data-provenbug-ref', ref);
        }
        seen.add(el);
        items.push({
          ref,
          tag,
          type,
          role,
          name,
          label,
          placeholder,
          testId,
          id,
          text,
          value: isForm ? value : '',
          checked,
          cssPath: getCssPath(el),
        });
      }

      return { items, nextRef: counter };
    }, this.nextRef);

    this.nextRef = payload.nextRef;
    const resolved = await Promise.all(
      payload.items.map(async (meta) => {
        const candidates = candidateLocators(this.page, meta);
        let chosen = candidates[candidates.length - 1]!;
        for (const candidate of candidates) {
          try {
            if ((await candidate.locator.count()) === 1) {
              chosen = candidate;
              break;
            }
          } catch {
            // try the next candidate
          }
        }
        return { meta, ...chosen };
      }),
    );

    this.refs.clear();
    const lines: string[] = [];
    for (const entry of resolved) {
      this.refs.set(entry.meta.ref, entry);
      const { meta } = entry;
      const parts = [`[${meta.ref}]`, meta.role];
      if (meta.name) parts.push(JSON.stringify(meta.name));
      if (meta.tag === 'input' && (meta.type === 'checkbox' || meta.type === 'radio')) {
        parts.push(`checked=${meta.checked ? 'true' : 'false'}`);
      } else if (meta.value) {
        parts.push(`value=${JSON.stringify(meta.value)}`);
      }
      lines.push(parts.join(' '));
    }

    if (this.consoleErrors.length > 0) {
      lines.push('Console errors:', ...this.consoleErrors.map((error) => `  ${error}`));
    }
    if (this.failedRequests.length > 0) {
      lines.push('Failed requests:', ...this.failedRequests.map((request) => `  ${request}`));
    }
    return lines.join('\n');
  }

  lastAction(): { actionNumber: number; description: string } | undefined {
    const last = this.steps[this.steps.length - 1];
    if (!last) return undefined;
    return { actionNumber: this.steps.length, description: last.description };
  }

  async open(url: string): Promise<void> {
    await this.page.goto(url, { waitUntil: 'load' });
  }

  async goto(url: string): Promise<void> {
    await this.page.goto(url, { waitUntil: 'load' });
    this.steps.push({
      type: 'goto',
      url,
      code: `await page.goto(${jsString(url)})`,
      description: `Navigate to ${url}`,
    });
  }

  private requireRef(ref: string): RefEntry {
    const entry = this.refs.get(ref);
    if (!entry) throw new Error(`Unknown ref "${ref}". Take a fresh snapshot first.`);
    return entry;
  }

  async click(ref: string): Promise<void> {
    const entry = this.requireRef(ref);
    await entry.locator.click();
    const name = entry.meta.name || entry.meta.role;
    this.steps.push({
      type: 'click',
      ref,
      code: `await ${entry.code}.click()`,
      description: `Click "${name}"`,
    });
  }

  async fill(ref: string, text: string): Promise<void> {
    const entry = this.requireRef(ref);
    await entry.locator.fill(text);
    const name = entry.meta.label || entry.meta.name || entry.meta.role;
    this.steps.push({
      type: 'fill',
      ref,
      text,
      code: `await ${entry.code}.fill(${jsString(text)})`,
      description: `Fill "${name}" with "${text}"`,
    });
  }

  async select(ref: string, value: string): Promise<void> {
    const entry = this.requireRef(ref);
    await entry.locator.selectOption(value);
    const name = entry.meta.label || entry.meta.name || entry.meta.role;
    this.steps.push({
      type: 'select',
      ref,
      value,
      code: `await ${entry.code}.selectOption(${jsString(value)})`,
      description: `Select "${value}" in "${name}"`,
    });
  }

  async press(key: string): Promise<void> {
    await this.page.keyboard.press(key);
    this.steps.push({
      type: 'press',
      key,
      code: `await page.keyboard.press(${jsString(key)})`,
      description: `Press ${key}`,
    });
  }

  async read(): Promise<string> {
    const text = await this.page.locator('body').innerText();
    return text.replace(/\n{3,}/g, '\n\n').trim();
  }

  async screenshot(): Promise<string> {
    const buffer = await this.page.screenshot({ type: 'png' });
    return `data:image/png;base64,${buffer.toString('base64')}`;
  }

  async close(): Promise<void> {
    await this.context.close();
    await this.browser.close();
  }
}
