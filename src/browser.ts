import { chromium, type Browser, type BrowserContext, type Locator, type Page } from 'playwright';
import { replaySpec, type ReplayOptions, type ReplayResult } from './verify.js';

export type ActionRecord =
  | { type: 'goto'; url: string; code: string; description: string }
  | { type: 'click'; ref: string; code: string; description: string }
  | { type: 'fill'; ref: string; text: string; code: string; description: string }
  | { type: 'select'; ref: string; value: string; code: string; description: string }
  | { type: 'press'; key: string; ref?: string; code: string; description: string };

export interface ElementScope {
  role: string;
  text: string;
}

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
  selected?: boolean;
  disabled?: boolean;
  expanded?: boolean;
  pressed?: boolean;
  ariaCurrent?: string;
  focused?: boolean;
  classes: string[];
  href?: string;
  scope?: ElementScope;
  cssPath: string;
}

interface SnapshotPayload {
  url: string;
  title: string;
  items: ElementMeta[];
  nextRef: number;
}

interface RefEntry {
  meta: ElementMeta;
  locator: Locator;
  code: string;
}

interface PreviousSnapshot {
  url: string;
  title: string;
  items: Map<string, ElementMeta>;
}

const MAX_SNAPSHOT_ELEMENTS = 150;
const MAX_NAME_LENGTH = 160;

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

function truncate(value: string, max = MAX_NAME_LENGTH): string {
  return value.length > max ? `${value.slice(0, max - 1)}…` : value;
}

function candidateLocators(page: Page, meta: ElementMeta): Array<{ locator: Locator; code: string }> {
  const candidates: Array<{ locator: Locator; code: string }> = [];
  const role = meta.role as Parameters<Page['getByRole']>[0];

  if (ROLE_LOCATOR_ROLES.has(meta.role) && meta.name) {
    candidates.push({
      locator: page.getByRole(role, { name: meta.name }),
      code: `page.getByRole(${jsString(meta.role)}, { name: ${jsString(meta.name)} })`,
    });
    candidates.push({
      locator: page.getByRole(role, { name: meta.name, exact: true }),
      code: `page.getByRole(${jsString(meta.role)}, { name: ${jsString(meta.name)}, exact: true })`,
    });
  }
  if (isFormControl(meta) && meta.label) {
    candidates.push({
      locator: page.getByLabel(meta.label),
      code: `page.getByLabel(${jsString(meta.label)})`,
    });
    candidates.push({
      locator: page.getByLabel(meta.label, { exact: true }),
      code: `page.getByLabel(${jsString(meta.label)}, { exact: true })`,
    });
  }
  if (isFormControl(meta) && meta.placeholder) {
    candidates.push({
      locator: page.getByPlaceholder(meta.placeholder),
      code: `page.getByPlaceholder(${jsString(meta.placeholder)})`,
    });
    candidates.push({
      locator: page.getByPlaceholder(meta.placeholder, { exact: true }),
      code: `page.getByPlaceholder(${jsString(meta.placeholder)}, { exact: true })`,
    });
  }
  if (meta.testId) {
    candidates.push({
      locator: page.getByTestId(meta.testId),
      code: `page.getByTestId(${jsString(meta.testId)})`,
    });
  }
  if (meta.scope && ROLE_LOCATOR_ROLES.has(meta.role)) {
    const scopedRole = meta.scope.role as Parameters<Page['getByRole']>[0];
    const baseCode = `page.getByRole(${jsString(meta.scope.role)}).filter({ hasText: ${jsString(meta.scope.text)} })`;
    const base = () => page.getByRole(scopedRole).filter({ hasText: meta.scope!.text });
    if (meta.name) {
      candidates.push({
        locator: base().getByRole(role, { name: meta.name }),
        code: `${baseCode}.getByRole(${jsString(meta.role)}, { name: ${jsString(meta.name)} })`,
      });
      candidates.push({
        locator: base().getByRole(role, { name: meta.name, exact: true }),
        code: `${baseCode}.getByRole(${jsString(meta.role)}, { name: ${jsString(meta.name)}, exact: true })`,
      });
    } else {
      candidates.push({
        locator: base().getByRole(role),
        code: `${baseCode}.getByRole(${jsString(meta.role)})`,
      });
    }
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

function formatMetaBrief(meta: ElementMeta): string {
  const detail = meta.name
    ? ` ${formatValue(truncate(meta.name, 60))}`
    : meta.scope
      ? ` in=${formatValue(truncate(meta.scope.text, 60))}`
      : '';
  return `[${meta.ref}] ${meta.role}${detail}`;
}

function formatValue(value: string): string {
  return JSON.stringify(truncate(value, 50));
}

function describeChanges(previous: PreviousSnapshot, payload: SnapshotPayload): string {
  const changes: string[] = [];
  const currentMap = new Map(payload.items.map((item) => [item.ref, item]));
  if (previous.url !== payload.url) changes.push(`URL ${previous.url} -> ${payload.url}`);

  const added = payload.items.filter((item) => !previous.items.has(item.ref));
  const removed = [...previous.items.values()].filter((item) => !currentMap.has(item.ref));
  const summarize = (items: ElementMeta[]): string => {
    const shown = items.slice(0, 3).map(formatMetaBrief).join(', ');
    return items.length > 3 ? `${shown}, +${items.length - 3} more` : shown;
  };
  if (added.length > 0) changes.push(`added ${summarize(added)}`);
  if (removed.length > 0) changes.push(`removed ${summarize(removed)}`);

  for (const current of payload.items) {
    const old = previous.items.get(current.ref);
    if (!old) continue;
    const label = formatMetaBrief(current);
    const stateNames = ['checked', 'selected', 'disabled', 'expanded', 'pressed', 'focused'] as const;
    for (const state of stateNames) {
      const before = old[state];
      const after = current[state];
      if (before !== after && (before !== undefined || after !== undefined)) {
        changes.push(`${label} ${state} ${before ?? 'unset'} -> ${after ?? 'unset'}`);
      }
    }
    if (old.ariaCurrent !== current.ariaCurrent) {
      changes.push(
        `${label} aria-current ${old.ariaCurrent ? formatValue(old.ariaCurrent) : 'unset'} -> ${
          current.ariaCurrent ? formatValue(current.ariaCurrent) : 'unset'
        }`,
      );
    }
    const oldClasses = old.classes.join(' ');
    const newClasses = current.classes.join(' ');
    if (oldClasses !== newClasses) {
      changes.push(`${label} class ${formatValue(oldClasses)} -> ${formatValue(newClasses)}`);
    }
    if (old.text !== current.text) {
      changes.push(`${label} text ${formatValue(old.text)} -> ${formatValue(current.text)}`);
    }
    if (old.value !== current.value) {
      changes.push(`${label} value ${formatValue(old.value)} -> ${formatValue(current.value)}`);
    }
    if (old.href !== current.href) {
      changes.push(
        `${label} href ${old.href !== undefined ? formatValue(old.href) : 'unset'} -> ${
          current.href !== undefined ? formatValue(current.href) : 'unset'
        }`,
      );
    }
  }

  if (changes.length === 0) return 'no visible changes';
  const shown = changes.slice(0, 10);
  if (changes.length > 10) shown.push(`+${changes.length - 10} more changes`);
  return shown.join('; ');
}

export class BrowserSession {
  readonly steps: ActionRecord[] = [];
  readonly consoleErrors: string[] = [];
  readonly failedRequests: string[] = [];
  private nextRef = 1;
  private readonly refs = new Map<string, RefEntry>();
  private previousSnapshot: PreviousSnapshot | undefined;
  private startUrl = '';

  private constructor(
    private readonly browser: Browser,
    private context: BrowserContext,
    private page: Page,
  ) {
    this.attachListeners();
  }

  private static async createContext(browser: Browser): Promise<BrowserContext> {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    // tsx/esbuild keepNames emits __name() calls inside evaluated functions; provide it in the page.
    await context.addInitScript({ content: 'globalThis.__name = (fn) => fn;' });
    return context;
  }

  private configurePage(page: Page): void {
    page.setDefaultTimeout(3000);
    page.setDefaultNavigationTimeout(10000);
  }

  static async launch(options: { headless?: boolean } = {}): Promise<BrowserSession> {
    const browser = await chromium.launch({ headless: options.headless ?? true });
    const context = await BrowserSession.createContext(browser);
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
    await this.page.waitForTimeout(50);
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

      const getShortClasses = (el: Element): string[] => {
        const meaningful = Array.from(el.classList).filter(
          (name) =>
            name.length <= 30 &&
            !/^(css|sc|jsx|emotion|styled)-/i.test(name) &&
            !/^[a-f0-9]{8,}$/i.test(name),
        );
        if (meaningful.length === 0 || meaningful.length > 4) return [];
        const joined = meaningful.join(' ');
        if (joined.length > 60) return [];
        return meaningful;
      };

      const getScope = (el: Element): ElementScope | undefined => {
        const ancestor = el.parentElement?.closest('li, tr, [role="listitem"], [role="row"]');
        if (!ancestor) return undefined;
        const tag = ancestor.tagName.toLowerCase();
        let role = ancestor.getAttribute('role')?.trim().split(/\s+/)[0];
        if (!role) {
          if (tag === 'li') role = 'listitem';
          else if (tag === 'tr') role = 'row';
          else return undefined;
        }
        const text = normalize((ancestor as HTMLElement).innerText ?? ancestor.textContent);
        if (!text) return undefined;
        return { role, text: text.length > 200 ? text.slice(0, 200) : text };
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
        if (checked === undefined && el.hasAttribute('aria-checked')) {
          checked = el.getAttribute('aria-checked') === 'true';
        }

        let selected: boolean | undefined;
        if (el instanceof HTMLOptionElement) selected = el.selected;
        if (el.hasAttribute('aria-selected')) selected = el.getAttribute('aria-selected') === 'true';

        let disabled: boolean | undefined;
        if (
          (el instanceof HTMLButtonElement ||
            el instanceof HTMLInputElement ||
            el instanceof HTMLSelectElement ||
            el instanceof HTMLTextAreaElement ||
            el instanceof HTMLOptGroupElement ||
            el instanceof HTMLOptionElement) &&
          el.disabled
        ) {
          disabled = true;
        }
        if (el.hasAttribute('aria-disabled')) disabled = el.getAttribute('aria-disabled') === 'true';

        const expanded = el.hasAttribute('aria-expanded')
          ? el.getAttribute('aria-expanded') === 'true'
          : undefined;
        const pressed = el.hasAttribute('aria-pressed') ? el.getAttribute('aria-pressed') === 'true' : undefined;
        const ariaCurrentRaw = el.getAttribute('aria-current');
        const ariaCurrent = ariaCurrentRaw && ariaCurrentRaw.trim() ? ariaCurrentRaw.trim() : undefined;
        const focused = document.activeElement === el ? true : undefined;
        const classes = getShortClasses(el);
        const href = tag === 'a' && el.hasAttribute('href') ? (el.getAttribute('href') ?? '') : undefined;
        const scope = getScope(el);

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
          selected,
          disabled,
          expanded,
          pressed,
          ariaCurrent,
          focused,
          classes,
          href,
          scope,
          cssPath: getCssPath(el),
        });
      }

      return { url: location.href, title: document.title, items, nextRef: counter };
    }, this.nextRef);

    this.nextRef = payload.nextRef;
    const previous = this.previousSnapshot;
    const diff = previous ? describeChanges(previous, payload) : 'initial snapshot';
    const currentMap = new Map(payload.items.map((item) => [item.ref, item]));
    this.previousSnapshot = { url: payload.url, title: payload.title, items: currentMap };

    const displayed = payload.items.slice(0, MAX_SNAPSHOT_ELEMENTS);
    const resolved = await Promise.all(
      displayed.map(async (meta) => {
        const matchesActedOn = async (locator: Locator): Promise<boolean> => {
          try {
            if ((await locator.count()) !== 1) return false;
            return await locator.evaluate(
              (element, ref) => element.getAttribute('data-provenbug-ref') === ref,
              meta.ref,
            );
          } catch {
            return false;
          }
        };
        const candidates = candidateLocators(this.page, meta);
        for (const candidate of candidates) {
          if (await matchesActedOn(candidate.locator)) return { meta, ...candidate };
        }
        const css = this.page.locator(meta.cssPath);
        try {
          const count = await css.count();
          for (let index = 0; index < count; index++) {
            const locator = css.nth(index);
            if (await matchesActedOn(locator)) {
              return { meta, locator, code: `page.locator(${jsString(meta.cssPath)}).nth(${index})` };
            }
          }
        } catch {
          // fall through to the last candidate
        }
        return { meta, ...candidates[candidates.length - 1]! };
      }),
    );

    this.refs.clear();
    const lines: string[] = [`URL: ${payload.url}`, `Title: ${payload.title}`, `Diff: ${diff}`];
    for (const entry of resolved) {
      this.refs.set(entry.meta.ref, entry);
      const { meta } = entry;
      const parts = [`[${meta.ref}]`, meta.role];
      if (meta.name) parts.push(JSON.stringify(truncate(meta.name)));
      if (!meta.name && meta.scope) parts.push(`in=${JSON.stringify(truncate(meta.scope.text, 80))}`);
      if (meta.checked !== undefined) parts.push(`checked=${meta.checked}`);
      if (meta.selected !== undefined) parts.push(`selected=${meta.selected}`);
      if (meta.disabled !== undefined) parts.push(`disabled=${meta.disabled}`);
      if (meta.expanded !== undefined) parts.push(`expanded=${meta.expanded}`);
      if (meta.pressed !== undefined) parts.push(`pressed=${meta.pressed}`);
      if (meta.ariaCurrent !== undefined) parts.push(`aria-current=${JSON.stringify(meta.ariaCurrent)}`);
      if (meta.focused) parts.push('focused=true');
      if (meta.classes.length > 0) parts.push(`class=${JSON.stringify(meta.classes.join(' '))}`);
      if (meta.href !== undefined) parts.push(`href=${JSON.stringify(meta.href)}`);
      if (meta.tag === 'input' && (meta.type === 'checkbox' || meta.type === 'radio')) {
        // checked already rendered above
      } else if (meta.value) {
        parts.push(`value=${JSON.stringify(truncate(meta.value))}`);
      }
      const old = previous?.items.get(meta.ref);
      if (old && old.text !== meta.text && (old.text || meta.text)) parts.push('(text changed)');
      lines.push(parts.join(' '));
    }
    if (payload.items.length > displayed.length) {
      lines.push(
        `... snapshot truncated: showing ${displayed.length} of ${payload.items.length} elements`,
      );
    }

    if (this.consoleErrors.length > 0) {
      const shown = this.consoleErrors.slice(-10);
      lines.push('Console errors:', ...shown.map((error) => `  ${error}`));
      if (this.consoleErrors.length > shown.length) {
        lines.push(`  ... ${this.consoleErrors.length - shown.length} earlier errors omitted`);
      }
    }
    if (this.failedRequests.length > 0) {
      const shown = this.failedRequests.slice(-10);
      lines.push('Failed requests:', ...shown.map((request) => `  ${request}`));
      if (this.failedRequests.length > shown.length) {
        lines.push(`  ... ${this.failedRequests.length - shown.length} earlier requests omitted`);
      }
    }
    return lines.join('\n');
  }

  lastAction(): { actionNumber: number; description: string } | undefined {
    const last = this.steps[this.steps.length - 1];
    if (!last) return undefined;
    return { actionNumber: this.steps.length, description: last.description };
  }

  async open(url: string): Promise<void> {
    this.startUrl = url;
    await this.page.goto(url, { waitUntil: 'load' });
  }

  async goto(url: string): Promise<void> {
    if (!this.startUrl) this.startUrl = url;
    await this.page.goto(url, { waitUntil: 'load' });
    this.steps.push({
      type: 'goto',
      url,
      code: `await page.goto(${jsString(url)})`,
      description: `Navigate to ${url}`,
    });
  }

  async reset(): Promise<void> {
    if (!this.startUrl) throw new Error('Cannot reset before opening the start URL');
    await this.context.close();
    this.consoleErrors.length = 0;
    this.failedRequests.length = 0;
    this.context = await BrowserSession.createContext(this.browser);
    this.page = await this.context.newPage();
    this.configurePage(this.page);
    this.attachListeners();
    this.nextRef = 1;
    this.refs.clear();
    this.previousSnapshot = undefined;
    this.steps.length = 0;
    await this.page.goto(this.startUrl, { waitUntil: 'load' });
  }

  private requireRef(ref: string): RefEntry {
    const entry = this.refs.get(ref);
    if (!entry) throw new Error(`Unknown ref "${ref}". Take a fresh snapshot first.`);
    return entry;
  }

  async click(ref: string): Promise<void> {
    const entry = this.requireRef(ref);
    await entry.locator.click();
    const name = entry.meta.name || entry.meta.label;
    const description = name
      ? `Click "${name}"`
      : entry.meta.scope
        ? `Click ${entry.meta.role} in "${entry.meta.scope.text}"`
        : `Click "${entry.meta.role}"`;
    this.steps.push({
      type: 'click',
      ref,
      code: `await ${entry.code}.click()`,
      description,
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
    const focusedRef = await this.page.evaluate(() => {
      const active = document.activeElement;
      return active?.getAttribute('data-provenbug-ref') ?? null;
    });
    const entry = focusedRef ? this.refs.get(focusedRef) : undefined;
    if (entry) {
      await entry.locator.press(key);
      const name = entry.meta.label || entry.meta.name;
      const description = name
        ? `Press ${key} in "${name}"`
        : entry.meta.scope
          ? `Press ${key} in ${entry.meta.role} in "${entry.meta.scope.text}"`
          : `Press ${key} in "${entry.meta.role}"`;
      this.steps.push({
        type: 'press',
        key,
        ref: entry.meta.ref,
        code: `await ${entry.code}.press(${jsString(key)})`,
        description,
      });
      return;
    }
    await this.page.keyboard.press(key);
    this.steps.push({
      type: 'press',
      key,
      code: `await page.keyboard.press(${jsString(key)})`,
      description: `Press ${key}`,
    });
  }

  async inspect(ref: string): Promise<string> {
    const entry = this.requireRef(ref);
    const details = await entry.locator.evaluate((el) => {
      const style = window.getComputedStyle(el);
      const attributes = Array.from(el.attributes).map(
        (attribute) => `${attribute.name}=${JSON.stringify(attribute.value)}`,
      );
      return {
        outerHTML: el.outerHTML,
        attributes,
        classes: Array.from(el.classList),
        display: style.display,
        visibility: style.visibility,
        color: style.color,
        textDecoration: style.textDecorationLine || style.textDecoration,
      };
    });
    const maxHtml = 1200;
    const truncated = details.outerHTML.length > maxHtml;
    const outerHTML = truncated
      ? `${details.outerHTML.slice(0, maxHtml)}… (truncated, ${details.outerHTML.length} chars total)`
      : details.outerHTML;
    const lines = [
      `Element [${entry.meta.ref}] <${entry.meta.tag}>`,
      `Attributes: ${details.attributes.length > 0 ? details.attributes.join(', ') : '(none)'}`,
      `Classes: ${details.classes.length > 0 ? details.classes.join(' ') : '(none)'}`,
      `Computed styles: display=${details.display}; visibility=${details.visibility}; color=${details.color}; text-decoration=${details.textDecoration}`,
      'outerHTML:',
      outerHTML,
    ];
    return lines.join('\n');
  }

  async read(): Promise<string> {
    const text = await this.page.locator('body').innerText();
    return text.replace(/\n{3,}/g, '\n\n').trim();
  }

  async screenshot(): Promise<string> {
    const buffer = await this.page.screenshot({ type: 'png' });
    return `data:image/png;base64,${buffer.toString('base64')}`;
  }

  async replay(spec: string, assertion: string, options: Omit<ReplayOptions, 'browser'> = {}): Promise<ReplayResult> {
    return replaySpec(spec, assertion, { ...options, browser: this.browser });
  }

  async close(): Promise<void> {
    await this.context.close();
    await this.browser.close();
  }
}
