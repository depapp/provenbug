const SHOP_URL = 'http://127.0.0.1:4173';
const SHOP_FIXED = 'http://127.0.0.1:4174';

const ICONS = {
  plus: '<path d="M5 12h14"/><path d="M12 5v14"/>',
  search: '<path d="m21 21-4.34-4.34"/><circle cx="11" cy="11" r="8"/>',
  'panel-left-close':
    '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M9 3v18"/><path d="m16 15-3-3 3-3"/>',
  'panel-left-open':
    '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M9 3v18"/><path d="m14 9 3 3-3 3"/>',
  activity:
    '<path d="M22 12h-2.48a2 2 0 0 0-1.93 1.46l-2.35 8.36a.25.25 0 0 1-.48 0L9.24 2.18a.25.25 0 0 0-.48 0l-2.35 8.36A2 2 0 0 1 4.49 12H2"/>',
  moon: '<path d="M20.985 12.486a9 9 0 1 1-9.473-9.472c.405-.022.617.46.402.803a6 6 0 0 0 8.268 8.268c.344-.215.825-.004.803.401"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/>',
  github:
    '<path d="M15 22v-4a4.8 4.8 0 0 0-1-3.5c3 0 6-2 6-5.5.08-1.25-.27-2.48-1-3.5.28-1.15.28-2.35 0-3.5 0 0-1 0-3 1.5-2.64-.5-5.36-.5-8 0C6 2 5 2 5 2c-.3 1.15-.3 2.35 0 3.5A5.403 5.403 0 0 0 4 9c0 3.5 3 5.5 6 5.5-.39.49-.68 1.05-.85 1.65-.17.6-.22 1.23-.15 1.85v4"/><path d="M9 18c-4.51 2-5-2-7-2"/>',
  help: '<circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><path d="M12 17h.01"/>',
  bug: '<path d="m8 2 1.88 1.88"/><path d="M14.12 3.88 16 2"/><path d="M9 7.13v-1a3.003 3.003 0 1 1 6 0v1"/><path d="M12 20c-3.3 0-6-2.7-6-6v-3a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v3c0 3.3-2.7 6-6 6"/><path d="M12 20v-9"/><path d="M6.53 9C4.6 8.8 3 7.1 3 5"/><path d="M6 13H2"/><path d="M3 21c0-2.1 1.7-3.9 3.8-4"/><path d="M20.97 5c0 2.1-1.6 3.8-3.5 4"/><path d="M22 13h-4"/><path d="M17.2 17c2.1.1 3.8 1.9 3.8 4"/>',
  play: '<path d="M6 3l14 9-14 9V3Z"/>',
  'rotate-ccw': '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/>',
  copy: '<rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  'arrow-left': '<path d="m12 19-7-7 7-7"/><path d="M19 12H5"/>',
  'chevron-right': '<path d="m9 18 6-6-6-6"/>',
  'file-text':
    '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M10 9H8"/><path d="M16 13H8"/><path d="M16 17H8"/>',
  compass: '<circle cx="12" cy="12" r="10"/><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76"/>',
  click: '<path d="m9 9 5 12 1.8-5.2L21 14Z"/><path d="M7.2 2.2 8 5.1"/><path d="m5.1 8-2.9-.8"/><path d="M14 4.1 12 6"/><path d="m6 12-1.9 2"/>',
  fill: '<path d="M5 4h1a3 3 0 0 1 3 3 3 3 0 0 1 3-3h1"/><path d="M13 20h-1a3 3 0 0 1-3-3 3 3 0 0 1-3 3H5"/><path d="M5 16H4a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2h1"/><path d="M13 8h7a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-7"/><path d="M9 7v10"/>',
  select: '<path d="M3 6h18"/><path d="M7 12h10"/><path d="M10 18h4"/>',
  keyboard:
    '<path d="M10 8h.01"/><path d="M12 12h.01"/><path d="M14 8h.01"/><path d="M16 12h.01"/><path d="M18 8h.01"/><path d="M6 8h.01"/><path d="M7 16h10"/><path d="M8 12h.01"/><rect width="20" height="16" x="2" y="4" rx="2"/>',
  eye: '<path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0"/><circle cx="12" cy="12" r="3"/>',
  'scan-eye':
    '<path d="M3 7V5a2 2 0 0 1 2-2h2"/><path d="M17 3h2a2 2 0 0 1 2 2v2"/><path d="M21 17v2a2 2 0 0 1-2 2h-2"/><path d="M7 21H5a2 2 0 0 1-2-2v-2"/><circle cx="12" cy="12" r="1"/><path d="M18.944 12.33a1 1 0 0 0 0-.66 7.5 7.5 0 0 0-13.888 0 1 1 0 0 0 0 .66 7.5 7.5 0 0 0 13.888 0"/>',
  terminal: '<path d="m4 17 6-6-6-6"/><path d="M12 19h8"/>',
  book: '<path d="M12 7v14"/><path d="M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z"/>',
  'circle-check': '<circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/>',
  'x-circle': '<circle cx="12" cy="12" r="10"/><path d="m15 9-6 6"/><path d="m9 9 6 6"/>',
  'alert-circle':
    '<circle cx="12" cy="12" r="10"/><line x1="12" x2="12" y1="8" y2="12"/><line x1="12" x2="12.01" y1="16" y2="16"/>',
  image:
    '<rect width="18" height="18" x="3" y="3" rx="2" ry="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/>',
  loader: '<path d="M21 12a9 9 0 1 1-6.219-8.56"/>',
  flame:
    '<path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"/>',
};

function icon(name, cls = '') {
  return `<svg class="icon ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ''}</svg>`;
}

function stripAnsi(value) {
  return String(value ?? '').replace(/\u001b\[[0-9;]*m/g, '');
}

function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const viewEl = document.getElementById('view');
const mainScroll = document.getElementById('main-scroll');
const collapseButton = document.getElementById('collapse-sidebar');
const sidebarSearch = document.getElementById('sidebar-search');
const darkToggle = document.getElementById('dark-toggle');
const mobileDarkToggle = document.getElementById('mobile-dark-toggle');

const PRESETS = [
  {
    id: 'jquery-1869',
    group: 'Real issues',
    badge: 'Real issue',
    badgeKind: 'success',
    title: 'TodoMVC jQuery #1869',
    description: 'Clearing completed todos resets the active filter back to All.',
    repo: 'tastejs/todomvc',
    expected: 'Proven',
    issue: 'tastejs/todomvc#1869',
    url: 'http://127.0.0.1:4273',
    fixedUrl: 'http://127.0.0.1:4274',
  },
  {
    id: 'vue-1736',
    group: 'Real issues',
    badge: 'Real issue',
    badgeKind: 'success',
    title: 'TodoMVC Vue #1736',
    description: 'Completing a todo in the Active tab checks the wrong item.',
    repo: 'tastejs/todomvc',
    expected: 'Proven',
    issue: 'tastejs/todomvc#1736',
    url: 'http://127.0.0.1:4373',
    fixedUrl: 'http://127.0.0.1:4374',
  },
  {
    id: 'remove-total',
    group: 'Demo shop',
    badge: 'Demo',
    badgeKind: 'agent',
    title: 'Remove leaves total',
    description: 'Removing the only item leaves the cart total at $5.00.',
    repo: 'demo shop',
    expected: 'Proven',
    report:
      'I added a Widget to my cart and the total showed $5.00. Then I clicked Remove on the Widget line. The line disappeared, but the total still says Total: $5.00 instead of $0.00.',
    url: SHOP_URL,
    fixedUrl: SHOP_FIXED,
  },
  {
    id: 'coupon-twice',
    group: 'Demo shop',
    badge: 'Demo',
    badgeKind: 'agent',
    title: 'Coupon applied twice',
    description: 'Clicking Apply twice applies SAVE10 twice instead of once.',
    repo: 'demo shop',
    expected: 'Proven',
    report:
      'I added a Widget ($5.00) and applied coupon SAVE10. The total went to $4.50. I clicked Apply again with the same coupon and the total dropped to $4.00. The coupon should only apply once, so the total should stay $4.50.',
    url: SHOP_URL,
    fixedUrl: SHOP_FIXED,
  },
  {
    id: 'quantity-ten',
    group: 'Demo shop',
    badge: 'Demo',
    badgeKind: 'agent',
    title: 'Quantity 10 total',
    description: 'Quantity 10 is treated as text, so the line total stays $5.00.',
    repo: 'demo shop',
    expected: 'Proven',
    report:
      'I added a Widget to my cart and set the quantity to 10. The line total and cart total still show $5.00, but 10 Widgets at $5.00 each should be $50.00. Multi-digit quantities seem to be treated as text.',
    url: SHOP_URL,
    fixedUrl: SHOP_FIXED,
  },
  {
    id: 'invalid-coupon',
    group: 'Demo shop',
    badge: 'Not a bug',
    badgeKind: 'warning',
    title: 'Invalid coupon',
    description: 'NOTREAL should be rejected, but the shop applies a discount.',
    repo: 'demo shop',
    expected: 'Not reproduced',
    report:
      'I added a Gadget to my cart and typed NOTREAL in the coupon field, then clicked Apply. The page applied a discount and lowered the total. Invalid coupons should show an error and leave the total at $12.50.',
    url: SHOP_URL,
    fixedUrl: SHOP_FIXED,
  },
];

const state = {
  config: { model: 'auto', postAllow: [] },
  runs: [],
  runsLoaded: false,
  runsFilter: 'all',
  runsQuery: '',
  runsPollTimer: null,
  focusRunsSearch: false,
  route: null,
  routeToken: 0,
  eventSource: null,
  detailTimer: null,
  detail: null,
  submitting: false,
  draft: { title: '', url: '', issue: '', report: '', fixedUrl: '' },
  presetsFilter: 'all',
  presetsQuery: '',
  issuePreview: { ref: '', loading: false, issue: null, post: null, error: '' },
  issuePreviewToken: 0,
  issueDebounce: null,
  sidebarCollapsed: false,
  rollCache: new Map(),
};

/* Formatting */

function formatDurationMs(ms) {
  const value = Number(ms);
  if (!Number.isFinite(value) || value < 0) return '0ms';
  if (value >= 1000) return `${(value / 1000).toFixed(2)}s`;
  return `${Math.round(value)}ms`;
}

function formatAxisTime(ms) {
  const value = Number(ms);
  if (!Number.isFinite(value) || value <= 0) return '0ms';
  if (value >= 1000) return `${(value / 1000).toFixed(2)}s`;
  return `${Math.round(value)}ms`;
}

function formatSeconds(seconds) {
  const value = Number(seconds);
  if (!Number.isFinite(value) || value < 0) return '0.00s';
  return `${value.toFixed(2)}s`;
}

function formatTokensCompact(value) {
  const number = Number(value);
  if (!Number.isFinite(number) || number <= 0) return '—';
  if (number >= 1000) return `${(number / 1000).toFixed(1)}K`;
  return String(Math.round(number));
}

function formatTokensFull(value) {
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0) return '0';
  return Math.round(number).toLocaleString('en-US');
}

function formatCost(value) {
  const number = Number(value);
  if (!Number.isFinite(number) || number <= 0) return '$0.00';
  if (number < 0.01) return `$${number.toFixed(4)}`;
  return `$${number.toFixed(2)}`;
}

function formatTime(value) {
  if (!value) return '—';
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

function formatRelative(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  const diff = Math.max(0, Date.now() - date.getTime());
  const seconds = Math.floor(diff / 1000);
  if (seconds < 45) return 'just now';
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return date.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

function plural(count, singular, pluralWord) {
  return `${count} ${count === 1 ? singular : pluralWord || `${singular}s`}`;
}

function statusMeta(status) {
  switch (status) {
    case 'running':
      return { label: 'Running', dot: 'primary' };
    case 'proven':
      return { label: 'Proven', dot: 'danger' };
    case 'not_reproduced':
      return { label: 'Not reproduced', dot: 'muted' };
    case 'unproven':
      return { label: 'Unproven', dot: 'warning' };
    default:
      return { label: 'Unproven', dot: 'warning' };
  }
}

function statusBadge(status) {
  const meta = statusMeta(status);
  return `<span class="badge"><span class="badge-dot ${meta.dot}"><span></span></span>${esc(meta.label)}</span>`;
}

function reducedMotion() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/* Theme */

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  const dark = theme === 'dark';
  for (const button of [darkToggle, mobileDarkToggle]) {
    if (!button) continue;
    button.setAttribute('aria-pressed', String(dark));
    const label = button.querySelector('.nav-label');
    if (label) label.textContent = 'Dark mode';
    const iconHost = button.querySelector('.nav-icon, .mobile-tab-icon');
    if (iconHost) iconHost.innerHTML = icon(dark ? 'sun' : 'moon');
  }
}

function initTheme() {
  let stored = null;
  try {
    stored = localStorage.getItem('provenbug.theme');
  } catch {
    stored = null;
  }
  const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  const theme = stored === 'dark' || stored === 'light' ? stored : prefersDark ? 'dark' : 'light';
  applyTheme(theme);
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', (event) => {
    let current = null;
    try {
      current = localStorage.getItem('provenbug.theme');
    } catch {
      current = null;
    }
    if (current !== 'dark' && current !== 'light') applyTheme(event.matches ? 'dark' : 'light');
  });
}

function toggleTheme() {
  const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  applyTheme(next);
  try {
    localStorage.setItem('provenbug.theme', next);
  } catch {
    // theme still applies for this session
  }
}

/* Shell */

function decorateShell() {
  const brandMark = document.querySelector('.brand-mark');
  if (brandMark) brandMark.innerHTML = icon('bug', 'icon-16');
  const searchIcon = document.querySelector('.search-trigger-icon');
  if (searchIcon) searchIcon.innerHTML = icon('search', 'icon-16');
  const footerDisc = document.querySelector('.footer-disc');
  if (footerDisc) footerDisc.innerHTML = icon('flame', 'icon-16');
  const sidebarIcons = {
    new: 'plus',
    runs: 'activity',
  };
  for (const link of document.querySelectorAll('.sidebar [data-nav]')) {
    const host = link.querySelector('.nav-icon');
    if (host) host.innerHTML = icon(sidebarIcons[link.dataset.nav] || 'activity');
  }
  const darkHost = darkToggle?.querySelector('.nav-icon');
  if (darkHost) darkHost.innerHTML = icon(document.documentElement.dataset.theme === 'dark' ? 'sun' : 'moon');
  const githubLinks = document.querySelectorAll('.sidebar .nav-item[href*="github.com"]');
  githubLinks.forEach((link, index) => {
    const host = link.querySelector('.nav-icon');
    if (host) host.innerHTML = icon(index === 0 ? 'github' : 'help');
  });
  const mobileIcons = {
    new: 'plus',
    runs: 'activity',
  };
  for (const tab of document.querySelectorAll('.mobile-tab[data-nav]')) {
    const host = tab.querySelector('.mobile-tab-icon');
    if (host) host.innerHTML = icon(mobileIcons[tab.dataset.nav] || 'activity');
  }
  const mobileTabs = document.querySelectorAll('.mobile-tab');
  if (mobileTabs[2]) mobileTabs[2].querySelector('.mobile-tab-icon').innerHTML = icon('moon');
  if (mobileTabs[3]) mobileTabs[3].querySelector('.mobile-tab-icon').innerHTML = icon('github');
  if (mobileTabs[4]) mobileTabs[4].querySelector('.mobile-tab-icon').innerHTML = icon('help');
  updateCollapseButton();
  applyTheme(document.documentElement.dataset.theme);
}

function updateCollapseButton() {
  const collapsed = document.body.classList.contains('sidebar-collapsed');
  state.sidebarCollapsed = collapsed;
  if (!collapseButton) return;
  collapseButton.innerHTML = icon(collapsed ? 'panel-left-open' : 'panel-left-close', 'icon-16');
  collapseButton.setAttribute('aria-label', collapsed ? 'Expand sidebar' : 'Collapse sidebar');
  collapseButton.title = collapsed ? 'Expand sidebar' : 'Collapse sidebar';
}

function initSidebar() {
  try {
    if (localStorage.getItem('provenbug.sidebar') === 'collapsed') {
      document.body.classList.add('sidebar-collapsed');
    }
  } catch {
    // ignore storage failures
  }
  updateCollapseButton();
  collapseButton?.addEventListener('click', () => {
    const collapsed = document.body.classList.toggle('sidebar-collapsed');
    try {
      localStorage.setItem('provenbug.sidebar', collapsed ? 'collapsed' : 'open');
    } catch {
      // ignore storage failures
    }
    updateCollapseButton();
  });
  sidebarSearch?.addEventListener('click', focusSearch);
  darkToggle?.addEventListener('click', toggleTheme);
  mobileDarkToggle?.addEventListener('click', toggleTheme);
  document.addEventListener('keydown', (event) => {
    if (event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey) return;
    const target = event.target;
    const tag = target && target.tagName ? target.tagName.toLowerCase() : '';
    if (tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable) return;
    event.preventDefault();
    focusSearch();
  });
}

function focusSearch() {
  if (state.route?.name === 'runs') {
    const input = document.getElementById('runs-search');
    if (input) {
      input.focus();
      input.select?.();
    }
    return;
  }
  if (state.route?.name === 'new') {
    const input = document.getElementById('preset-search');
    if (input) {
      input.scrollIntoView({ block: 'center', behavior: reducedMotion() ? 'auto' : 'smooth' });
      input.focus();
      input.select?.();
    }
    return;
  }
  state.focusRunsSearch = true;
  if (location.hash !== '#/runs') location.hash = '#/runs';
  else handleRoute();
}

function updateNavActive(name) {
  for (const item of document.querySelectorAll('[data-nav]')) {
    item.classList.toggle('is-active', item.dataset.nav === name);
  }
  for (const tab of document.querySelectorAll('.mobile-tab[data-nav]')) {
    const active = tab.dataset.nav === name;
    tab.classList.toggle('is-active', active);
    if (active) tab.setAttribute('aria-current', 'page');
    else tab.removeAttribute('aria-current');
  }
  for (const item of document.querySelectorAll('.sidebar a[data-nav]')) {
    if (item.dataset.nav === name) item.setAttribute('aria-current', 'page');
    else item.removeAttribute('aria-current');
  }
}

/* Router */

function parseRoute() {
  const raw = (location.hash || '#/new').replace(/^#/, '') || '/new';
  if (raw === '/' || raw === '/new') return { name: 'new' };
  if (raw === '/runs') return { name: 'runs' };
  const match = /^\/runs\/([^/]+)$/.exec(raw);
  if (match) return { name: 'detail', id: decodeURIComponent(match[1]) };
  return { name: 'new' };
}

function closeEventSource() {
  if (state.eventSource) {
    state.eventSource.close();
    state.eventSource = null;
  }
}

function clearDetailTimer() {
  if (state.detailTimer !== null) {
    window.clearInterval(state.detailTimer);
    state.detailTimer = null;
  }
}

function clearRunsPoll() {
  if (state.runsPollTimer !== null) {
    window.clearInterval(state.runsPollTimer);
    state.runsPollTimer = null;
  }
}

function handleRoute() {
  state.routeToken += 1;
  const token = state.routeToken;
  closeEventSource();
  clearDetailTimer();
  clearRunsPoll();
  state.detail = null;
  const route = parseRoute();
  state.route = route;
  updateNavActive(route.name === 'detail' ? 'runs' : route.name);
  if (mainScroll) mainScroll.scrollTop = 0;
  if (route.name === 'new') {
    document.title = 'New run · ProvenBug';
    renderNewPage();
  } else if (route.name === 'runs') {
    document.title = 'Runs · ProvenBug';
    renderRunsPage(token);
  } else {
    document.title = 'Run · ProvenBug';
    openDetail(route.id, token);
  }
}

/* Config */

async function loadConfig() {
  try {
    const response = await fetch('/api/config');
    if (!response.ok) return;
    const data = await response.json();
    state.config = {
      model: typeof data.model === 'string' && data.model ? data.model : 'auto',
      postAllow: Array.isArray(data.postAllow) ? data.postAllow : [],
    };
    const modelName = document.getElementById('model-name');
    if (modelName) modelName.textContent = state.config.model;
  } catch {
    // keep defaults
  }
}

/* New run page */

function issuePreviewHtml() {
  const preview = state.issuePreview;
  const ref = state.draft.issue.trim();
  if (!ref) return '';
  if (preview.loading && preview.ref === ref) {
    return `<div class="issue-preview"><div class="issue-preview-head"><span class="issue-preview-badge">Issue</span><span class="issue-preview-state">Loading ${esc(ref)}…</span></div></div>`;
  }
  if (preview.error && preview.ref === ref) {
    return `<div class="issue-preview"><div class="issue-preview-head"><span class="issue-preview-badge">Issue</span><span class="issue-preview-repo">${esc(ref)}</span></div><div class="issue-preview-title">Could not load issue</div><div class="issue-preview-body">${esc(preview.error)}</div></div>`;
  }
  const issue = preview.issue;
  if (!issue || preview.ref !== ref) return '';
  const repo = `${issue.owner}/${issue.repo}#${issue.number}`;
  const labels = (issue.labels || [])
    .map((label) => `<span class="issue-label">${esc(label)}</span>`)
    .join('');
  const metaParts = [];
  if (issue.authorLogin) metaParts.push(`@${esc(issue.authorLogin)}`);
  if (issue.createdAt) {
    const date = new Date(issue.createdAt);
    if (!Number.isNaN(date.getTime())) {
      metaParts.push(esc(date.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })));
    }
  }
  return `<div class="issue-preview">
    <div class="issue-preview-head">
      <span class="issue-preview-badge">Issue</span>
      ${issue.htmlUrl ? `<a class="issue-preview-repo" href="${esc(issue.htmlUrl)}" target="_blank" rel="noreferrer">${esc(repo)}</a>` : `<span class="issue-preview-repo">${esc(repo)}</span>`}
      <span class="issue-preview-state">${esc(issue.state || 'open')}</span>
    </div>
    <div class="issue-preview-title">${esc(issue.title || repo)}</div>
    ${metaParts.length ? `<div class="issue-preview-meta">${metaParts.join(' · ')}</div>` : ''}
    ${labels ? `<div class="issue-labels">${labels}</div>` : ''}
    <div class="issue-preview-body">${esc(issue.body || issue.report || '')}</div>
  </div>`;
}

function renderIssuePreview() {
  const host = document.getElementById('issue-preview-host');
  if (host) {
    const html = issuePreviewHtml();
    host.innerHTML = html;
    host.hidden = !html;
  }
  const status = document.getElementById('issue-status');
  if (status) {
    status.textContent = state.issuePreview.loading && state.issuePreview.ref === state.draft.issue.trim()
      ? 'Loading issue…'
      : '';
  }
}

function renderNewPage() {
  const d = state.draft;
  viewEl.innerHTML = `
    <main class="page page-new">
      <div class="animate-rise">
        <header class="page-head">
          <div class="min-w-0">
            <h1>Reproduce a bug</h1>
            <p class="subtitle">Paste a bug report. Get a failing Playwright test.</p>
          </div>
          <div class="page-actions">
            <button type="submit" class="btn btn-primary" id="run-button" form="run-form">
              ${icon('play', 'icon-16')}<span>Run repro</span>
            </button>
          </div>
        </header>
      </div>

      <form class="frame form-frame animate-rise" id="run-form" novalidate style="animation-delay:40ms">
        <div class="frame-inner form-card">
          <div class="form-grid">
            <label class="field" for="url">
              <span class="field-label">App URL</span>
              <input class="text-input" id="url" name="url" type="url" placeholder="http://127.0.0.1:4173" autocomplete="off" spellcheck="false" value="${esc(d.url)}" required />
            </label>
            <label class="field" for="issue-ref">
              <span class="field-label">GitHub issue <span class="optional">optional</span></span>
              <input class="text-input" id="issue-ref" name="issue" type="text" placeholder="owner/repo#123 or https://github.com/owner/repo/issues/123" autocomplete="off" spellcheck="false" value="${esc(d.issue)}" />
              <span class="issue-status" id="issue-status"></span>
            </label>
            <div class="field field-full" id="issue-preview-host" ${issuePreviewHtml() ? '' : 'hidden'}>${issuePreviewHtml()}</div>
            <label class="field field-full" for="report">
              <span class="field-label">Bug report</span>
              <textarea class="textarea-input" id="report" name="report" rows="5" placeholder="Paste the bug report, or enter an issue reference above…">${esc(d.report)}</textarea>
            </label>
            <label class="field field-full" for="fixed-url">
              <span class="field-label">Fixed build URL <span class="optional">optional</span></span>
              <input class="text-input" id="fixed-url" name="fixedUrl" type="url" placeholder="http://127.0.0.1:4174" autocomplete="off" spellcheck="false" value="${esc(d.fixedUrl)}" />
            </label>
          </div>
          <div class="form-footer">
            <span class="form-status" id="form-status">${state.submitting ? 'Starting…' : ''}</span>
          </div>
          <p class="form-error" id="form-error" role="alert" hidden></p>
        </div>
      </form>

      <section class="examples animate-rise" style="animation-delay:80ms" aria-label="Examples">
        <div class="examples-head">
          <h2 class="section-title">Start from an example</h2>
        </div>
        <div class="toolbar" style="margin-top:16px">
          <div class="segmented" id="preset-tabs" role="tablist" aria-label="Example filter"></div>
          <div class="search-field">
            <span class="search-field-icon">${icon('search', 'icon-16')}</span>
            <input id="preset-search" type="search" aria-label="Search examples" placeholder="Search examples" autocomplete="off" value="${esc(state.presetsQuery)}" />
          </div>
        </div>
        <div class="preset-grid" id="preset-grid"></div>
        <div id="preset-empty"></div>
      </section>
    </main>
  `;
  if (d.issue.trim() && !state.issuePreview.issue && !state.issuePreview.loading && state.issuePreview.ref !== d.issue.trim()) {
    loadIssuePreview(d.issue.trim(), { silent: true });
  }
  bindNewPage();
  renderPresetTabs();
  renderPresetGrid();
  updateRunButtonState();
}

function updateRunButtonState() {
  const button = document.getElementById('run-button');
  if (!button) return;
  button.disabled = state.submitting;
  const label = button.querySelector('span');
  if (label) label.textContent = state.submitting ? 'Starting…' : 'Run repro';
}

function bindNewPage() {
  const form = document.getElementById('run-form');
  const urlInput = document.getElementById('url');
  const issueInput = document.getElementById('issue-ref');
  const reportInput = document.getElementById('report');
  const fixedInput = document.getElementById('fixed-url');
  const presetSearch = document.getElementById('preset-search');
  if (!form) return;

  urlInput?.addEventListener('input', () => {
    state.draft.url = urlInput.value;
    state.draft.title = '';
  });
  fixedInput?.addEventListener('input', () => {
    state.draft.fixedUrl = fixedInput.value;
  });
  issueInput?.addEventListener('input', () => {
    state.draft.issue = issueInput.value;
    state.draft.title = '';
    if (state.issueDebounce !== null) window.clearTimeout(state.issueDebounce);
    const value = issueInput.value.trim();
    if (!value) {
      state.issuePreview = { ref: '', loading: false, issue: null, post: null, error: '' };
      state.issuePreviewToken += 1;
      renderIssuePreview();
      return;
    }
    state.issueDebounce = window.setTimeout(() => {
      if (state.draft.issue.trim() === value) loadIssuePreview(value);
    }, 450);
  });
  issueInput?.addEventListener('blur', () => {
    const value = issueInput.value.trim();
    if (value && value !== state.issuePreview.ref) loadIssuePreview(value);
  });
  reportInput?.addEventListener('input', () => {
    state.draft.report = reportInput.value;
    state.draft.title = '';
    if (issueInput && issueInput.value) {
      issueInput.value = '';
      state.draft.issue = '';
      state.issuePreview = { ref: '', loading: false, issue: null, post: null, error: '' };
      state.issuePreviewToken += 1;
      if (state.issueDebounce !== null) window.clearTimeout(state.issueDebounce);
      renderIssuePreview();
    }
  });
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    submitForm();
  });
  presetSearch?.addEventListener('input', () => {
    state.presetsQuery = presetSearch.value;
    renderPresetGrid();
  });
}

async function loadIssuePreview(ref, options = {}) {
  const value = String(ref ?? '').trim();
  if (!value) return null;
  const token = ++state.issuePreviewToken;
  state.issuePreview = { ref: value, loading: true, issue: null, post: null, error: '' };
  renderIssuePreview();
  try {
    const response = await fetch(`/api/issue?ref=${encodeURIComponent(value)}`);
    let data = null;
    try {
      data = await response.json();
    } catch {
      data = null;
    }
    if (token !== state.issuePreviewToken) return null;
    if (!response.ok) {
      const message = (data && data.error) || `Could not load issue (${response.status})`;
      state.issuePreview = { ref: value, loading: false, issue: null, post: null, error: message };
      renderIssuePreview();
      if (!options.silent) showFormError(message);
      return null;
    }
    state.issuePreview = {
      ref: value,
      loading: false,
      issue: data.issue,
      post: data.post,
      error: '',
    };
    renderIssuePreview();
    showFormError('');
    return data;
  } catch (error) {
    if (token !== state.issuePreviewToken) return null;
    state.issuePreview = {
      ref: value,
      loading: false,
      issue: null,
      post: null,
      error: `Could not reach the server: ${error.message}`,
    };
    renderIssuePreview();
    if (!options.silent) showFormError(state.issuePreview.error);
    return null;
  }
}

function showFormError(message) {
  const errorEl = document.getElementById('form-error');
  if (!errorEl) return;
  errorEl.textContent = message || '';
  errorEl.hidden = !message;
}

function setDraftFromPreset(preset) {
  state.draft = {
    title: preset.title || '',
    url: preset.url || '',
    issue: preset.issue || '',
    report: preset.report || '',
    fixedUrl: preset.fixedUrl || '',
  };
  state.issuePreview = { ref: '', loading: false, issue: null, post: null, error: '' };
  state.issuePreviewToken += 1;
  if (state.issueDebounce !== null) {
    window.clearTimeout(state.issueDebounce);
    state.issueDebounce = null;
  }
  const urlInput = document.getElementById('url');
  const issueInput = document.getElementById('issue-ref');
  const reportInput = document.getElementById('report');
  const fixedInput = document.getElementById('fixed-url');
  if (urlInput) urlInput.value = state.draft.url;
  if (issueInput) issueInput.value = state.draft.issue;
  if (reportInput) reportInput.value = state.draft.report;
  if (fixedInput) fixedInput.value = state.draft.fixedUrl;
  showFormError('');
  if (state.draft.issue) loadIssuePreview(state.draft.issue, { silent: true });
  else renderIssuePreview();
}

function applyPreset(preset, runNow) {
  if (state.submitting) return;
  setDraftFromPreset(preset);
  const form = document.getElementById('run-form');
  if (!runNow) {
    form?.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'start' });
    const urlInput = document.getElementById('url');
    window.setTimeout(() => urlInput?.focus(), reducedMotion() ? 0 : 220);
    return;
  }
  submitForm();
}

function presetThumbSvg(preset) {
  const verdictColor =
    preset.expected === 'Not reproduced' ? 'var(--warning)' : 'var(--success)';
  const nodes = [
    { x: 0, color: 'var(--node-trigger)' },
    { x: 210, color: 'var(--node-agent)' },
    { x: 420, color: 'var(--node-agent)' },
    { x: 630, color: 'var(--node-logic)' },
    { x: 840, color: verdictColor },
  ];
  const connectors = nodes
    .slice(0, -1)
    .map((node, index) => {
      const next = nodes[index + 1];
      const start = node.x + 170;
      return `<path d="M ${start} 150 C ${start + 20} 150, ${next.x - 20} 150, ${next.x} 150" fill="none" stroke="var(--border-strong)" stroke-width="6"></path>`;
    })
    .join('');
  const boxes = nodes
    .map(
      (node) =>
        `<g><rect x="${node.x}" y="106" width="170" height="88" rx="30" fill="var(--background)" stroke="var(--border-strong)" stroke-width="4"></rect><circle cx="${node.x + 32}" cy="150" r="14" fill="${node.color}" opacity="0.9"></circle><rect x="${node.x + 60}" y="138" width="88" height="24" rx="12" fill="var(--border-strong)"></rect></g>`,
    )
    .join('');
  return `<svg viewBox="-20 -20 1050 300" preserveAspectRatio="xMidYMid meet" aria-hidden="true">${connectors}${boxes}</svg>`;
}

function renderPresetTabs() {
  const host = document.getElementById('preset-tabs');
  if (!host) return;
  const tabs = [
    { id: 'all', label: 'All', count: PRESETS.length },
    { id: 'real', label: 'Real issues', count: PRESETS.filter((p) => p.group === 'Real issues').length },
    { id: 'demo', label: 'Demo shop', count: PRESETS.filter((p) => p.group === 'Demo shop').length },
  ];
  host.innerHTML = tabs
    .map((tab) => {
      const active = state.presetsFilter === tab.id;
      return `<button type="button" class="seg-btn" role="tab" aria-selected="${active}" data-action="preset-filter" data-filter="${tab.id}">${active ? '<span class="seg-thumb"></span>' : ''}<span>${esc(tab.label)}</span><span class="seg-count">${tab.count}</span></button>`;
    })
    .join('');
}

function filteredPresets() {
  const query = state.presetsQuery.trim().toLowerCase();
  return PRESETS.filter((preset) => {
    if (state.presetsFilter === 'real' && preset.group !== 'Real issues') return false;
    if (state.presetsFilter === 'demo' && preset.group !== 'Demo shop') return false;
    if (!query) return true;
    const haystack = `${preset.title} ${preset.description} ${preset.repo} ${preset.badge} ${preset.group}`.toLowerCase();
    return haystack.includes(query);
  });
}

function renderPresetGrid() {
  const host = document.getElementById('preset-grid');
  const empty = document.getElementById('preset-empty');
  if (!host) return;
  const items = filteredPresets();
  host.innerHTML = items
    .map(
      (preset, index) => `
      <article class="wf-card animate-rise" style="animation-delay:${Math.min(index * 45, 240)}ms">
        <div class="wf-inner">
          <button type="button" class="wf-pick" data-action="preset-pick" data-preset="${esc(preset.id)}" aria-label="Use example: ${esc(preset.title)}">
            <div class="wf-thumb">
              <span class="wf-badge"><span class="badge-dot ${esc(preset.badgeKind)}"><span></span></span>${esc(preset.badge)}</span>
              <div class="wf-thumb-inner">${presetThumbSvg(preset)}</div>
            </div>
            <div class="wf-body">
              <div class="wf-title-row">
                <h3 class="wf-title">${esc(preset.title)}</h3>
              </div>
              <p class="wf-desc">${esc(preset.description)}</p>
            </div>
          </button>
        </div>
        <div class="wf-foot">
          <p class="wf-meta"><strong>${esc(preset.repo)}</strong> · ${esc(preset.expected)}</p>
          <button type="button" class="wf-play" data-action="preset-play" data-preset="${esc(preset.id)}" aria-label="Fill and run ${esc(preset.title)}" title="Fill and run">
            ${icon('play', 'icon-12')}
          </button>
        </div>
      </article>
    `,
    )
    .join('');
  if (empty) {
    empty.innerHTML = items.length
      ? ''
      : `<div class="empty-state" style="margin-top:16px">${icon('search', 'icon-20')}<h3>No examples match</h3><p>Try another search or switch back to All.</p><button type="button" class="btn btn-outline" data-action="clear-preset-filters">Clear filters</button></div>`;
  }
}

function buildRunPayloadFromDraft() {
  const url = state.draft.url.trim();
  const issueRef = state.draft.issue.trim();
  const report = state.draft.report.trim();
  const fixedUrl = state.draft.fixedUrl.trim();
  if (!url) return { error: 'App URL is required.' };
  if (!issueRef && !report) return { error: 'Paste a bug report or enter a GitHub issue reference.' };
  const payload = issueRef ? { url, issue: issueRef } : { url, report };
  if (fixedUrl) payload.fixedUrl = fixedUrl;
  if (state.draft.title.trim()) payload.title = state.draft.title.trim();
  return { payload };
}

async function submitForm() {
  if (state.submitting) return;
  const { payload, error } = buildRunPayloadFromDraft();
  if (error) {
    showFormError(error);
    return;
  }
  state.submitting = true;
  showFormError('');
  const status = document.getElementById('form-status');
  if (status) status.textContent = 'Starting…';
  updateRunButtonState();
  try {
    const response = await fetch('/api/runs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    let data = null;
    try {
      data = await response.json();
    } catch {
      data = null;
    }
    if (!response.ok) {
      const message = (data && data.error) || `Server error (${response.status})`;
      state.submitting = false;
      if (status) status.textContent = '';
      updateRunButtonState();
      showFormError(message);
      return;
    }
    state.submitting = false;
    updateRunButtonState();
    if (status) status.textContent = '';
    location.hash = `#/runs/${encodeURIComponent(data.id)}`;
  } catch (error) {
    state.submitting = false;
    if (status) status.textContent = '';
    updateRunButtonState();
    showFormError(`Could not reach the server: ${error.message}`);
  }
}

/* Runs page */

async function fetchRuns() {
  try {
    const response = await fetch('/api/runs');
    if (!response.ok) return false;
    const data = await response.json();
    state.runs = Array.isArray(data.runs) ? data.runs : [];
    state.runsLoaded = true;
    return true;
  } catch {
    return false;
  }
}

function runStatusOf(run) {
  return run.status || 'unproven';
}

function runFilterCounts() {
  const counts = { all: state.runs.length, proven: 0, not_reproduced: 0, unproven: 0, running: 0 };
  for (const run of state.runs) {
    const status = runStatusOf(run);
    if (status === 'proven') counts.proven += 1;
    else if (status === 'not_reproduced') counts.not_reproduced += 1;
    else if (status === 'running') counts.running += 1;
    else counts.unproven += 1;
  }
  return counts;
}

function computeRunStats() {
  const total = state.runs.length;
  const proven = state.runs.filter((run) => runStatusOf(run) === 'proven').length;
  const running = state.runs.filter((run) => runStatusOf(run) === 'running').length;
  const finished = state.runs.filter((run) => runStatusOf(run) !== 'running');
  const durations = finished.map((run) => Number(run.seconds) * 1000).filter((value) => Number.isFinite(value) && value >= 0);
  durations.sort((a, b) => a - b);
  let median = 0;
  if (durations.length > 0) {
    const mid = Math.floor(durations.length / 2);
    median = durations.length % 2 === 0 ? (durations[mid - 1] + durations[mid]) / 2 : durations[mid];
  }
  const spend = state.runs.reduce((sum, run) => sum + (Number(run.cost) || 0), 0);
  const calls = state.runs.reduce((sum, run) => sum + (Number(run.calls) || 0), 0);
  return { total, proven, running, finished: finished.length, median, spend, calls };
}

function statCardHtml(label, value, helper, helperClass = '', key = label, helperTitle = helper) {
  return `<div class="stat-card animate-rise">
    <p class="stat-label">${esc(label)}</p>
    <p class="stat-value" data-roll="${esc(value)}" data-roll-key="${esc(key)}">${esc(value)}</p>
    ${helper ? `<p class="stat-helper ${helperClass}" title="${esc(helperTitle)}">${esc(helper)}</p>` : ''}
  </div>`;
}

function rollValue(element) {
  const targetText = element.dataset.roll;
  if (targetText === undefined) return;
  if (reducedMotion()) {
    element.textContent = targetText;
    return;
  }
  const match = /^([^0-9-]*)(-?[0-9][0-9,]*(?:\.[0-9]+)?)(.*)$/.exec(targetText);
  if (!match) {
    element.textContent = targetText;
    return;
  }
  const prefix = match[1];
  const numberText = match[2];
  const suffix = match[3];
  const target = Number(numberText.replace(/,/g, ''));
  if (!Number.isFinite(target)) {
    element.textContent = targetText;
    return;
  }
  const decimals = numberText.includes('.') ? numberText.split('.')[1].length : 0;
  const grouped = numberText.includes(',');
  const start = performance.now();
  const duration = 520;
  const tick = (now) => {
    const progress = Math.min(1, (now - start) / duration);
    const eased = 1 - Math.pow(1 - progress, 3);
    const value = target * eased;
    let rendered;
    if (grouped) {
      rendered = value.toLocaleString('en-US', {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals,
      });
    } else {
      rendered = value.toFixed(decimals);
    }
    element.textContent = `${prefix}${rendered}${suffix}`;
    if (progress < 1) requestAnimationFrame(tick);
    else element.textContent = targetText;
  };
  requestAnimationFrame(tick);
}

function animateStatValues(root, prefix = 'stats') {
  if (!root) return;
  for (const el of root.querySelectorAll('[data-roll]')) {
    const key = `${prefix}:${el.dataset.rollKey || ''}`;
    const next = el.dataset.roll || '';
    if (state.rollCache.get(key) === next) {
      el.textContent = next;
      continue;
    }
    state.rollCache.set(key, next);
    rollValue(el);
  }
}

function renderRunsStats() {
  const host = document.getElementById('runs-stats');
  if (!host) return;
  const stats = computeRunStats();
  const provenHelper = stats.total
    ? `${stats.proven} of ${stats.total} run${stats.total === 1 ? '' : 's'} proven`
    : 'No runs yet';
  const runsHelper = stats.running
    ? `${stats.running} running`
    : stats.total
      ? `${stats.finished} finished`
      : 'In this server session';
  const medianHelper = stats.finished ? `Across ${stats.finished} finished run${stats.finished === 1 ? '' : 's'}` : 'No finished runs yet';
  const spendHelper = stats.calls ? `${plural(stats.calls, 'model call')}` : 'Across this session';
  host.innerHTML =
    statCardHtml('Runs', String(stats.total), runsHelper, stats.running ? 'primary' : '') +
    statCardHtml('Proven', String(stats.proven), provenHelper, stats.proven > 0 ? 'success' : '') +
    statCardHtml('Median duration', formatDurationMs(stats.median), medianHelper) +
    statCardHtml('Spend', formatCost(stats.spend), spendHelper);
  animateStatValues(host, 'runs');
}

function renderRunsTabs() {
  const host = document.getElementById('runs-tabs');
  if (!host) return;
  const counts = runFilterCounts();
  const tabs = [
    { id: 'all', label: 'All' },
    { id: 'proven', label: 'Proven' },
    { id: 'not_reproduced', label: 'Not reproduced' },
    { id: 'unproven', label: 'Unproven' },
    { id: 'running', label: 'Running' },
  ];
  host.innerHTML = tabs
    .map((tab) => {
      const active = state.runsFilter === tab.id;
      return `<button type="button" class="seg-btn" role="tab" aria-selected="${active}" data-action="runs-filter" data-filter="${tab.id}">${active ? '<span class="seg-thumb"></span>' : ''}<span>${esc(tab.label)}</span><span class="seg-count">${counts[tab.id] || 0}</span></button>`;
    })
    .join('');
}

function filteredRuns() {
  const query = state.runsQuery.trim().toLowerCase();
  return state.runs.filter((run) => {
    const status = runStatusOf(run);
    if (state.runsFilter === 'proven' && status !== 'proven') return false;
    if (state.runsFilter === 'not_reproduced' && status !== 'not_reproduced') return false;
    if (state.runsFilter === 'unproven' && status !== 'unproven') return false;
    if (state.runsFilter === 'running' && status !== 'running') return false;
    if (!query) return true;
    const haystack = `${run.title || ''} ${run.id || ''} ${run.url || ''} ${run.issue || ''} ${statusMeta(status).label}`.toLowerCase();
    return haystack.includes(query);
  });
}

function renderRunsTable() {
  const host = document.getElementById('runs-table');
  if (!host) return;
  if (!state.runsLoaded) {
    host.innerHTML = `<div class="frame table-frame"><div class="frame-inner empty-state"><span class="empty-state-icon">${icon('loader', 'icon-20')}</span><h3>Loading runs…</h3><p>Fetching the runs retained in this server session.</p></div></div>`;
    return;
  }
  if (state.runs.length === 0) {
    host.innerHTML = `<div class="frame table-frame"><div class="frame-inner empty-state">
      <span class="empty-state-icon">${icon('activity', 'icon-20')}</span>
      <h3>No runs yet</h3>
      <p>Start a reproduction run and its trace, proof and verification runs will appear here.</p>
      <a class="btn btn-primary" href="#/new">${icon('plus', 'icon-16')}<span>Start a run</span></a>
    </div></div>`;
    return;
  }
  const runs = filteredRuns();
  if (runs.length === 0) {
    host.innerHTML = `<div class="frame table-frame"><div class="frame-inner empty-state">
      <span class="empty-state-icon">${icon('search', 'icon-20')}</span>
      <h3>No runs match</h3>
      <p>Try a different status filter or search term.</p>
      <button type="button" class="btn btn-outline" data-action="clear-run-filters">Clear filters</button>
    </div></div>`;
    return;
  }
  const rows = runs
    .map((run, index) => {
      const status = runStatusOf(run);
      const meta = statusMeta(status);
      const startedAt = run.startedAt || new Date().toISOString();
      return `<li class="run-row-item" style="animation-delay:${Math.min(index * 25, 220)}ms">
        <a class="run-row" href="#/runs/${encodeURIComponent(run.id)}" aria-label="${esc(run.title || 'Run')} — ${esc(meta.label)}">
          <span class="run-status-wrap">
            <span class="badge"><span class="badge-dot ${meta.dot}"><span></span></span><span class="badge-label">${esc(meta.label)}</span></span>
            <span class="run-mobile-time">${esc(formatRelative(startedAt))}</span>
          </span>
          <span class="run-report">
            <span class="run-title">${esc(run.title || 'Bug report')}</span>
            <span class="run-id">${esc(run.id)}</span>
          </span>
          <span class="run-target" title="${esc(run.url || '')}">${esc(run.url || '—')}</span>
          <span class="run-started" title="${esc(startedAt)}">${esc(formatTime(startedAt))}</span>
          <span class="run-metrics">
            <span class="run-metric">${esc(formatSeconds(run.seconds))}</span>
            <span class="run-metric">${esc(formatTokensCompact(run.tokens))}</span>
            <span class="run-metric">${esc(formatCost(run.cost))}</span>
          </span>
          <span class="run-chevron">${icon('chevron-right', 'icon-16')}</span>
        </a>
      </li>`;
    })
    .join('');
  host.innerHTML = `<div class="frame table-frame">
    <div class="table-head" aria-hidden="true">
      <span>Status</span>
      <span>Report</span>
      <span>Target</span>
      <span>Started</span>
      <span class="right">Duration</span>
      <span class="right">Tokens</span>
      <span class="right">Cost</span>
      <span></span>
    </div>
    <ul class="runs-list" aria-label="Runs">${rows}</ul>
  </div>`;
}

function renderRunsPage(token) {
  viewEl.innerHTML = `
    <main class="page page-runs">
      <div class="animate-rise">
        <header class="page-head">
          <div class="min-w-0">
            <h1>Runs</h1>
            <p class="subtitle">Every reproduction run, with a full trace of each step.</p>
          </div>
        </header>
      </div>
      <div class="stats-grid" id="runs-stats"></div>
      <div class="toolbar animate-rise" style="animation-delay:60ms">
        <div class="segmented" id="runs-tabs" role="tablist" aria-label="Filter runs"></div>
        <div class="search-field">
          <span class="search-field-icon">${icon('search', 'icon-16')}</span>
          <input id="runs-search" type="search" aria-label="Search runs" placeholder="Search runs" autocomplete="off" value="${esc(state.runsQuery)}" />
        </div>
      </div>
      <div id="runs-table"></div>
    </main>
  `;
  renderRunsStats();
  renderRunsTabs();
  renderRunsTable();
  const search = document.getElementById('runs-search');
  search?.addEventListener('input', () => {
    state.runsQuery = search.value;
    renderRunsTable();
  });
  if (state.focusRunsSearch) {
    state.focusRunsSearch = false;
    window.setTimeout(() => search?.focus(), 0);
  }
  const refresh = async () => {
    if (state.routeToken !== token) return;
    await fetchRuns();
    if (state.routeToken !== token) return;
    renderRunsStats();
    renderRunsTabs();
    renderRunsTable();
    if (state.runs.some((run) => runStatusOf(run) === 'running')) {
      if (state.runsPollTimer === null) {
        state.runsPollTimer = window.setInterval(() => {
          if (state.routeToken !== token) {
            clearRunsPoll();
            return;
          }
          void refresh();
        }, 1500);
      }
    } else {
      clearRunsPoll();
    }
  };
  void refresh();
}

/* Detail page */

function createDetail(id, token) {
  const cached = state.runs.find((run) => run.id === id) || null;
  return {
    id,
    token,
    summary: cached,
    meta: null,
    events: [],
    startedAt: cached?.startedAt ? new Date(cached.startedAt).getTime() : Date.now(),
    result: null,
    spec: '',
    expected: '',
    actual: '',
    verification: null,
    fixedBuild: null,
    error: '',
    rerunError: '',
    finished: false,
    knownFinished: Boolean(cached?.status && cached.status !== 'running'),
    replayFinished: false,
    selectedId: null,
    follow: true,
    tabByRow: new Map(),
    proofTab: 'test',
    screenshotVersion: Date.now(),
    replayScreenshot: '',
    postState: null,
    rerunBusy: false,
    rows: [],
    traceTotal: 1,
    issueDetails: null,
    post: null,
    report: '',
    url: '',
    fixedUrl: '',
    issueRef: '',
  };
}

function openDetail(id, token) {
  const detail = createDetail(id, token);
  state.detail = detail;
  viewEl.innerHTML = `
    <div class="detail-root">
      <header class="detail-topbar" id="detail-topbar"></header>
      <main class="page page-detail">
        <div id="detail-error" class="error-banner" role="alert" hidden></div>
        <div class="stats-grid" id="detail-stats" style="margin-top:0"></div>
        <div class="detail-grid">
          <section class="frame trace-frame" aria-label="Run trace">
            <div class="trace-panel" id="trace-panel"></div>
          </section>
          <aside id="detail-inspector"></aside>
        </div>
        <section class="frame proof-frame" id="detail-proof"></section>
      </main>
    </div>
  `;
  renderDetail();
  void loadDetailMeta(detail);
  connectDetailEvents(detail);
}

async function loadDetailMeta(detail) {
  try {
    const response = await fetch(`/api/runs/${encodeURIComponent(detail.id)}`);
    if (detail.token !== state.routeToken) return;
    if (!response.ok) {
      let message = `Run not found (${response.status})`;
      try {
        const data = await response.json();
        if (data?.error) message = data.error;
      } catch {
        // ignore
      }
      detail.error = message;
        renderDetail();
      return;
    }
    const data = await response.json();
    if (detail.token !== state.routeToken) return;
    detail.meta = data;
    detail.summary = { ...data };
    detail.report = data.report || detail.report;
    detail.url = data.url || detail.url;
    detail.fixedUrl = data.fixedUrl || detail.fixedUrl;
    detail.issueRef = data.issue || detail.issueRef;
    detail.post = data.post || detail.post;
    if (data.startedAt) {
      const time = new Date(data.startedAt).getTime();
      if (Number.isFinite(time)) detail.startedAt = time;
    }
    if (data.status && data.status !== 'running') {
      detail.knownFinished = true;
      if (!detail.events.length) detail.finished = true;
    }
    if (data.error) detail.error = data.error;
    if (!detail.result && data.status === 'running') {
      // summary used for live duration
    }
    if (detail.finished) {
      // verdict event will fill the result; keep rendering metadata meanwhile
    }
    renderDetail();
    if (!detail.finished) startDetailTimer(detail);
  } catch (error) {
    if (detail.token !== state.routeToken) return;
    detail.error = `Could not reach the server: ${error.message}`;
    renderDetail();
  }
}

function startDetailTimer(detail) {
  if (state.detailTimer !== null) window.clearInterval(state.detailTimer);
  state.detailTimer = window.setInterval(() => {
    if (state.detail !== detail || detail.token !== state.routeToken) {
      clearDetailTimer();
      return;
    }
    if (detail.finished) {
      clearDetailTimer();
      return;
    }
    const el = document.querySelector('[data-detail-duration]');
    if (el) el.textContent = formatSeconds(Math.max(0, (Date.now() - detail.startedAt) / 1000));
  }, 120);
}

function connectDetailEvents(detail) {
  closeEventSource();
  const source = new EventSource(`/api/runs/${encodeURIComponent(detail.id)}/events`);
  state.eventSource = source;
  detail.source = source;
  source.onopen = () => {
    if (source !== state.eventSource || detail.token !== state.routeToken) return;
    const settled = Boolean(
      detail.knownFinished ||
        detail.finished ||
        (detail.meta?.status && detail.meta.status !== 'running') ||
        (detail.summary?.status && detail.summary.status !== 'running'),
    );
    detail.replayFinished = settled;
    // The server replays every event from the start on each (re)connect.
    detail.events = [];
    detail.result = null;
    detail.spec = '';
    detail.expected = '';
    detail.actual = '';
    detail.verification = null;
    detail.fixedBuild = null;
    detail.error = '';
    detail.finished = false;
    detail.selectedId = null;
    detail.follow = true;
    detail.replayScreenshot = '';
    detail.rows = [];
    renderDetail();
  };
  source.onmessage = (message) => {
    if (source !== state.eventSource || detail.token !== state.routeToken) return;
    let event;
    try {
      event = JSON.parse(message.data);
    } catch {
      return;
    }
    applyDetailEvent(detail, event);
  };
  source.onerror = () => {
    if (source !== state.eventSource || detail.token !== state.routeToken) return;
    if (detail.finished) {
      source.close();
      if (state.eventSource === source) state.eventSource = null;
      return;
    }
    // EventSource reconnects automatically; the server replays events on reconnect.
  };
}

function applyDetailEvent(detail, event) {
  detail.events.push(event);
  const at = typeof event.at === 'number' ? event.at : Date.now();
  if (event.type === 'start') {
    detail.report = event.report || detail.report;
    detail.url = event.url || detail.url;
    if (event.issue) {
      detail.issueDetails = event.issue;
      detail.issueRef = `${event.issue.owner}/${event.issue.repo}#${event.issue.number}`;
    }
    if (event.post) detail.post = event.post;
    if (!detail.meta && detail.startedAt === null) detail.startedAt = at;
  } else if (event.type === 'spec') {
    detail.spec = event.spec || '';
    if (event.expected !== undefined) detail.expected = event.expected || '';
    if (event.actual !== undefined) detail.actual = event.actual || '';
  } else if (event.type === 'screenshot') {
    detail.replayScreenshot = event.screenshot || detail.replayScreenshot;
    detail.screenshotVersion = Date.now();
  } else if (event.type === 'verify') {
    detail.verification = event.result || detail.verification;
  } else if (event.type === 'fixed') {
    detail.fixedBuild = { passes: Boolean(event.passes), url: detail.fixedUrl || '' };
  } else if (event.type === 'verdict') {
    detail.result = event.result;
    detail.finished = true;
    if (event.result?.spec) detail.spec = event.result.spec;
    if (event.result?.expected !== undefined) detail.expected = event.result.expected || '';
    if (event.result?.actual !== undefined) detail.actual = event.result.actual || '';
    if (event.result?.verification) detail.verification = event.result.verification;
    if (event.result?.fixedBuild) detail.fixedBuild = event.result.fixedBuild;
    clearDetailTimer();
    if (detail.source) {
      detail.source.close();
      if (state.eventSource === detail.source) state.eventSource = null;
    }
    if (!detail.follow) detail.follow = false;
    // refresh cached runs for when the user returns to the list
    void fetchRuns();
  } else if (event.type === 'error') {
    detail.error = event.message || 'Run failed';
    detail.finished = true;
    clearDetailTimer();
    if (detail.source) {
      detail.source.close();
      if (state.eventSource === detail.source) state.eventSource = null;
    }
  }
  if (event.type === 'step' && detail.startedAt === null) detail.startedAt = at;
  renderDetail();
}

function getDetailStatus(detail) {
  if (detail.result) return detail.result.verdict;
  if (detail.meta?.status && detail.meta.status !== 'running' && detail.finished) return detail.meta.status;
  if (detail.finished && detail.error) return 'unproven';
  if (detail.summary?.status && detail.summary.status !== 'running') return detail.summary.status;
  return 'running';
}

function detailTitle(detail) {
  if (detail.summary?.title) return detail.summary.title;
  if (detail.meta?.title) return detail.meta.title;
  if (detail.issueDetails?.title) return detail.issueDetails.title;
  if (detail.report) {
    const first = detail.report.split('\n').map((line) => line.trim()).find(Boolean) || 'Bug report';
    return first.length > 90 ? `${first.slice(0, 87)}…` : first;
  }
  return 'Run';
}

function shortModelName(model) {
  const name = String(model || '').trim();
  return (
    name
      .replace(/-\d{4}[-_]?\d{2}[-_]?\d{2}(?:-ultrafast)?$/i, '')
      .replace(/-\d{8}(?:-ultrafast)?$/i, '')
      .replace(/-\d+-ultrafast$/i, '')
      .replace(/-\d{4}$/i, '') || name
  );
}

function modelCostHelper(modelNames) {
  if (modelNames.length === 0) return { helper: 'served by —', title: 'served by —' };
  if (modelNames.length === 1) {
    return { helper: `served by ${shortModelName(modelNames[0])}`, title: `served by ${modelNames[0]}` };
  }
  return { helper: `served by ${modelNames.length} models`, title: `served by ${modelNames.join(', ')}` };
}

function detailStatsData(detail) {
  const status = getDetailStatus(detail);
  const result = detail.result;
  const stats = result?.stats;
  const verification = detail.verification || result?.verification;
  const runs = verification?.runs || [];
  let verdictHelper = '';
  if (status === 'running') verdictHelper = 'Live trace streaming';
  else if (status === 'proven') {
    const assertionRuns = runs.filter((run) => run.kind === 'assertion').length;
    const total = runs.length || 3;
    verdictHelper = `${assertionRuns || total} of ${total} runs failed on the assertion`;
  } else if (status === 'not_reproduced') verdictHelper = 'The reported flow did not reproduce';
  else if (detail.error) verdictHelper = detail.error;
  else verdictHelper = 'Verification did not prove the bug';
  const seconds = result?.stats?.seconds !== undefined
    ? result.stats.seconds
    : detail.finished && detail.meta?.seconds !== undefined
      ? Number(detail.meta.seconds)
      : detail.finished && detail.summary?.seconds !== undefined
        ? Number(detail.summary.seconds)
        : Math.max(0, (Date.now() - detail.startedAt) / 1000);
  const durationValue = detail.finished ? formatSeconds(seconds) : formatSeconds(seconds);
  const tokensValue = stats ? formatTokensFull(stats.tokens) : detail.meta?.tokens ? formatTokensFull(detail.meta.tokens) : '—';
  const calls = stats?.llmCalls ?? detail.meta?.calls ?? 0;
  const models = (stats?.models || []).map((entry) => entry.model).filter(Boolean);
  const metaModels = detail.meta?.models || detail.summary?.models || [];
  const modelNames = [...new Set([...(models || []), ...(metaModels || [])])];
  const costValue = stats ? formatCost(stats.cost) : detail.meta?.cost !== undefined ? formatCost(detail.meta.cost) : formatCost(0);
  const verdictWord = status === 'not_reproduced' ? 'Not reproduced' : status === 'running' ? 'Running' : status === 'proven' ? 'Proven' : 'Unproven';
  const verdictColor = status === 'proven' ? 'danger' : status === 'not_reproduced' ? 'muted' : status === 'unproven' ? 'warning' : 'primary';
  const verdictColorValue = verdictColor === 'muted' ? 'var(--muted-foreground)' : `var(--${verdictColor})`;
  const costHelper = modelCostHelper(modelNames);
  return {
    status,
    verdictWord,
    verdictColor,
    verdictColorValue,
    verdictHelper,
    durationValue,
    tokensValue,
    tokensHelper: plural(calls, 'model call'),
    costValue,
    costHelper: costHelper.helper,
    costHelperTitle: costHelper.title,
  };
}

function renderDetailStats(detail) {
  const host = document.getElementById('detail-stats');
  if (!host) return;
  const data = detailStatsData(detail);
  host.innerHTML = `
    <div class="stat-card animate-rise">
      <p class="stat-label">Verdict</p>
      <p class="stat-value stat-verdict" style="color:${data.verdictColorValue}">${esc(data.verdictWord)}</p>
      <p class="stat-helper ${data.verdictColor === 'muted' ? '' : data.verdictColor}">${esc(data.verdictHelper)}</p>
    </div>
    ${statCardHtml('Duration', data.durationValue, detail.finished ? 'Submit to verdict' : 'Still running', detail.finished ? '' : 'primary').replace('data-roll=', 'data-detail-duration data-roll=')}
    ${statCardHtml('Tokens', data.tokensValue, data.tokensHelper)}
    ${statCardHtml('Cost', data.costValue, data.costHelper, '', 'Cost', data.costHelperTitle)}
  `;
  // Duration is live, do not run a roll-up over it.
  const duration = host.querySelector('[data-detail-duration]');
  if (duration) duration.textContent = data.durationValue;
  const prefix = `detail:${detail.id}`;
  for (const el of host.querySelectorAll('[data-roll]')) {
    if (el.hasAttribute('data-detail-duration')) continue;
    const key = `${prefix}:${el.dataset.rollKey || ''}`;
    const next = el.dataset.roll || '';
    if (state.rollCache.get(key) === next) {
      el.textContent = next;
      continue;
    }
    state.rollCache.set(key, next);
    rollValue(el);
  }
}

function renderDetailTopbar(detail) {
  const host = document.getElementById('detail-topbar');
  if (!host) return;
  const status = getDetailStatus(detail);
  const title = detailTitle(detail);
  const startedAt = detail.startedAt ? new Date(detail.startedAt) : null;
  const metaTarget = detail.issueRef || detail.url || detail.summary?.issue || detail.meta?.issue || '';
  const metaParts = [];
  if (metaTarget) metaParts.push(metaTarget);
  if (startedAt && !Number.isNaN(startedAt.getTime())) metaParts.push(formatTime(startedAt));
  const hasSpec = Boolean(detail.result?.spec || detail.spec);
  host.innerHTML = `
    <a class="back-button" href="#/runs" aria-label="All runs">${icon('arrow-left', 'icon-16')}</a>
    <nav class="breadcrumb" aria-label="Breadcrumb">
      <a href="#/runs">Runs</a>
      <span class="crumb-sep">/</span>
      <span class="crumb-current">${esc(title)}</span>
    </nav>
    <span class="top-run-id">${esc(detail.id)}</span>
    ${statusBadge(status)}
    <span class="top-meta" title="${esc(metaParts.join(' · '))}">${esc(metaParts.join(' · '))}</span>
    <div class="top-actions">
      <button type="button" class="btn btn-outline" data-action="copy-test-top" ${hasSpec ? '' : 'disabled'} title="${hasSpec ? 'Copy generated test' : 'No test yet'}">
        ${icon('copy', 'icon-16')}<span class="btn-label">Copy test</span>
      </button>
      <button type="button" class="btn btn-primary" data-action="run-again" ${detail.rerunBusy ? 'disabled' : ''}>
        ${icon('rotate-ccw', 'icon-16')}<span class="btn-label">${detail.rerunBusy ? 'Starting…' : 'Run again'}</span>
      </button>
    </div>
  `;
}

function getProofData(detail) {
  const result = detail.result;
  if (result) {
    return {
      verdict: result.verdict,
      spec: result.spec || detail.spec || '',
      expected: result.expected ?? detail.expected ?? '',
      actual: result.actual ?? detail.actual ?? '',
      verification: result.verification || detail.verification,
      fixedBuild: result.fixedBuild || detail.fixedBuild,
      comment: result.comment || '',
      tried: result.tried || [],
      missing: result.missing || '',
      stats: result.stats,
    };
  }
  return {
    verdict: null,
    spec: detail.spec || '',
    expected: detail.expected || '',
    actual: detail.actual || '',
    verification: detail.verification,
    fixedBuild: detail.fixedBuild,
    comment: '',
    tried: [],
    missing: '',
    stats: null,
  };
}

/* Trace */

function stepKind(tool) {
  const name = String(tool || '').toLowerCase();
  if (name === 'goto' || name === 'navigate') {
    return { kind: 'trigger', color: 'var(--node-trigger)', label: 'Trigger', icon: 'compass' };
  }
  if (name === 'click') return { kind: 'agent', color: 'var(--node-agent)', label: 'Agent', icon: 'click' };
  if (name === 'fill') return { kind: 'agent', color: 'var(--node-agent)', label: 'Agent', icon: 'fill' };
  if (name === 'select') return { kind: 'agent', color: 'var(--node-agent)', label: 'Agent', icon: 'select' };
  if (name === 'press') return { kind: 'agent', color: 'var(--node-agent)', label: 'Agent', icon: 'keyboard' };
  if (name === 'inspect' || name === 'snapshot') {
    return { kind: 'tool', color: 'var(--node-tool)', label: 'Tool', icon: 'scan-eye' };
  }
  if (name === 'read' || name === 'read_page') return { kind: 'tool', color: 'var(--node-tool)', label: 'Tool', icon: 'eye' };
  if (name === 'reset') return { kind: 'tool', color: 'var(--node-tool)', label: 'Tool', icon: 'rotate-ccw' };
  if (name.startsWith('conclude')) return { kind: 'logic', color: 'var(--node-logic)', label: 'Logic', icon: name.includes('not') ? 'x-circle' : 'circle-check' };
  return { kind: 'tool', color: 'var(--node-tool)', label: 'Tool', icon: 'terminal' };
}

function runOutcomeMeta(outcome) {
  switch (outcome.kind) {
    case 'passed':
      return { label: 'passed', dot: 'success', color: 'var(--success)', icon: 'circle-check' };
    case 'assertion':
      return { label: 'failed on assertion', dot: 'danger', color: 'var(--danger)', icon: 'x-circle' };
    case 'broken':
      return { label: 'broken locator', dot: 'warning', color: 'var(--warning)', icon: 'alert-circle' };
    case 'earlier':
      return { label: 'failed earlier', dot: 'warning', color: 'var(--warning)', icon: 'alert-circle' };
    default:
      return { label: 'failed', dot: 'danger', color: 'var(--danger)', icon: 'x-circle' };
  }
}

function buildTraceRows(detail) {
  const events = detail.events || [];
  const firstAt = events.length
    ? Math.min(...events.map((event) => (typeof event.at === 'number' ? event.at : detail.startedAt)))
    : detail.startedAt;
  const rows = [];
  const offsetOf = (at) => Math.max(0, (typeof at === 'number' ? at : firstAt) - firstAt);
  const startEvent = events.find((event) => event.type === 'start');
  const report = detail.report || startEvent?.report || detail.meta?.report || '';
  const stepEvents = events
    .map((event, index) => ({ event, index }))
    .filter(({ event }) => event.type === 'step');
  const firstStep = stepEvents[0]?.event;
  const firstStepStart = firstStep ? Math.max(0, offsetOf(firstStep.at) - (Number(firstStep.ms) || 0)) : null;
  const lastEventAt = events.length ? events[events.length - 1].at : null;
  const reportEnd = firstStepStart ?? offsetOf(lastEventAt ?? firstAt);
  const reportDone = Boolean(stepEvents.length || detail.finished || events.some((e) => e.type === 'phase' || e.type === 'spec' || e.type === 'verify'));
  rows.push({
    id: 'report',
    kind: 'trigger',
    kindLabel: 'Trigger',
    color: 'var(--node-trigger)',
    icon: 'file-text',
    title: 'Read report',
    startMs: 0,
    durationMs: reportEnd,
    statusLabel: reportDone ? 'Succeeded' : 'Running',
    statusDot: reportDone ? 'success' : 'primary',
    observation: report || 'The bug report was read before driving the browser.',
    model: '—',
    screenshot: '',
  });

  for (const { event, index } of stepEvents) {
    const meta = stepKind(event.tool);
    const ms = Math.max(0, Number(event.ms) || 0);
    const end = offsetOf(event.at);
    const start = Math.max(0, end - ms);
    rows.push({
      id: `step-${index}`,
      kind: meta.kind,
      kindLabel: meta.label,
      color: meta.color,
      icon: meta.icon,
      title: event.description || `Call ${event.tool}`,
      startMs: start,
      durationMs: ms,
      statusLabel: 'Succeeded',
      statusDot: 'success',
      observation: event.observation || 'No observation recorded.',
      model: event.model || '—',
      screenshot: event.screenshot || '',
      tool: event.tool,
    });
  }

  const specEvent = events.find((event) => event.type === 'spec');
  const replayPhase = events.find((event) => event.type === 'phase' && event.phase === 'replaying');
  const verifyEvent = events.find((event) => event.type === 'verify');
  const verifyingPhase = events.find((event) => event.type === 'phase' && event.phase === 'verifying');
  if (specEvent || replayPhase || verifyEvent) {
    const replayStartAt = replayPhase?.at ?? specEvent?.at ?? verifyingPhase?.at ?? verifyEvent?.at ?? firstAt;
    const replayEndAt = verifyingPhase?.at ?? verifyEvent?.at ?? lastEventAt ?? replayStartAt;
    const replayStart = offsetOf(replayStartAt);
    const replayDuration = Math.max(0, offsetOf(replayEndAt) - replayStart);
    const verification = detail.verification || detail.result?.verification;
    const replayFailed = Boolean(verification && !verification.proven && verification.runs.length === 0);
    const replayRunning = !detail.finished && !verifyEvent && !verification;
    rows.push({
      id: 'replay',
      kind: 'tool',
      kindLabel: 'Replay',
      color: 'var(--node-tool)',
      icon: 'rotate-ccw',
      title: 'Replay from a clean browser',
      startMs: replayStart,
      durationMs: replayDuration,
      statusLabel: replayFailed ? 'Failed' : replayRunning ? 'Running' : 'Succeeded',
      statusDot: replayFailed ? 'danger' : replayRunning ? 'primary' : 'success',
      observation:
        replayFailed && verification?.error
          ? verification.error
          : 'Replayed the generated spec from a fresh browser context at the start URL.',
      model: '—',
      screenshot: detail.replayScreenshot || '',
      verificationRow: true,
    });
  }

  const verification = detail.verification || detail.result?.verification;
  const outcomes = verification?.runs || [];
  if (outcomes.length > 0) {
    const verifyAt = verifyEvent?.at ?? verifyingPhase?.at ?? lastEventAt ?? firstAt;
    outcomes.forEach((outcome, index) => {
      const meta = runOutcomeMeta(outcome);
      const duration = Math.max(0, Number(outcome.durationMs) || 0);
      const end = offsetOf(verifyAt);
      const start = Math.max(0, end - duration);
      rows.push({
        id: `run-${index + 1}`,
        kind: 'verify',
        kindLabel: 'Verification',
        color: meta.color,
        icon: meta.icon,
        title: `Run ${index + 1}`,
        startMs: start,
        durationMs: duration,
        statusLabel: meta.label,
        statusDot: meta.dot,
        observation: outcome.message
          ? outcome.message
          : `Run ${index + 1} ${meta.label}${typeof outcome.durationMs === 'number' ? ` in ${formatDurationMs(outcome.durationMs)}` : ''}.`,
        model: '—',
        screenshot: detail.replayScreenshot || '',
        outcome,
        verificationRow: true,
      });
    });
  }

  const fixedEvent = events.find((event) => event.type === 'fixed');
  const fixed = detail.fixedBuild || detail.result?.fixedBuild;
  if (fixed || fixedEvent) {
    const passes = fixed ? fixed.passes : Boolean(fixedEvent?.passes);
    const seconds = Number(fixedEvent?.seconds ?? 0);
    const duration = Math.max(0, seconds * 1000);
    const endAt = fixedEvent?.at ?? lastEventAt ?? firstAt;
    const start = Math.max(0, offsetOf(endAt) - duration);
    rows.push({
      id: 'fixed',
      kind: 'io',
      kindLabel: 'Fixed build',
      color: passes ? 'var(--success)' : 'var(--danger)',
      icon: passes ? 'circle-check' : 'x-circle',
      title: 'Fixed build',
      startMs: start,
      durationMs: duration,
      statusLabel: passes ? 'passed' : 'did not pass',
      statusDot: passes ? 'success' : 'danger',
      observation: passes
        ? 'The generated spec passed on the fixed build.'
        : 'The generated spec did not pass on the fixed build.',
      model: '—',
      screenshot: detail.replayScreenshot || '',
      verificationRow: true,
    });
  }

  let total = 0;
  for (const row of rows) total = Math.max(total, row.startMs + row.durationMs);
  if (detail.finished && detail.meta?.seconds) total = Math.max(total, Number(detail.meta.seconds) * 1000);
  if (detail.finished && detail.result?.stats?.seconds) total = Math.max(total, detail.result.stats.seconds * 1000);
  if (!detail.finished && events.length) {
    total = Math.max(total, offsetOf(Date.now()));
  }
  total = Math.max(total, 1);
  return { rows, total, firstAt };
}

function renderTrace(detail) {
  const host = document.getElementById('trace-panel');
  if (!host) return;
  const { rows, total } = buildTraceRows(detail);
  detail.rows = rows;
  detail.traceTotal = total;
  if (rows.length > 0) {
    if (detail.follow) {
      const settled = detail.finished || detail.replayFinished;
      detail.selectedId = settled ? rows[0].id : rows[rows.length - 1].id;
    } else if (!detail.selectedId || !rows.some((row) => row.id === detail.selectedId)) {
      detail.selectedId = rows[0].id;
    }
  } else {
    detail.selectedId = null;
  }
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((ratio, index) => {
    const cls = index === 0 ? 'start' : index === 4 ? 'end' : 'mid';
    return `<span class="trace-tick ${cls}" style="left:${ratio * 100}%">${esc(formatAxisTime(total * ratio))}</span>`;
  });
  const rowsHtml = rows.length
    ? rows
        .map((row) => {
          const selected = row.id === detail.selectedId;
          const left = Math.max(0, Math.min(100, (row.startMs / total) * 100));
          const width = Math.max(0, Math.min(100 - left, (row.durationMs / total) * 100));
          const labelAfter = left + width <= 68;
          const labelStyle = labelAfter
            ? `left:calc(${left + width}% + 8px)`
            : `left:${left}%;transform:translate(-100%,-50%);padding-right:8px`;
          return `<div class="trace-row ${selected ? 'is-selected' : ''}" role="option" aria-selected="${selected}" tabindex="${selected ? 0 : -1}" data-action="detail-row" data-row-id="${esc(row.id)}">
            <span class="trace-step">
              <span class="trace-disc" style="--row-color:${row.color}">${icon(row.icon)}</span>
              <span class="trace-label" title="${esc(row.title)}">${esc(row.title)}</span>
            </span>
            <span class="trace-timeline">
              <span class="trace-bar" style="left:${left}%;width:${width}%;background:${row.color}"></span>
              <span class="trace-bar-label ${labelAfter ? 'after' : 'before'}" style="${labelStyle}">${esc(formatDurationMs(row.durationMs))}</span>
            </span>
          </div>`;
        })
        .join('')
    : `<div class="trace-empty">Waiting for the first step…</div>`;
  host.innerHTML = `
    <div class="trace-head">
      <span>Step</span>
      <div class="trace-ticks">${ticks.join('')}</div>
    </div>
    <div class="trace-body" role="listbox" aria-label="Trace steps" tabindex="0">
      <div class="trace-gridlines"><span style="left:25%"></span><span style="left:50%"></span><span style="left:75%"></span></div>
      ${rowsHtml}
    </div>
  `;
}

function parseExpectedReceived(message) {
  const text = stripAnsi(message || '');
  const expected = /Expected:\s*(.+)/.exec(text);
  const received = /Received:\s*(.+)/.exec(text);
  if (!expected || !received) return null;
  const expectedLine = expected[1].trim();
  const receivedLine = received[1].trim();
  const rest = text
    .split('\n')
    .filter((line) => !/^\s*(Expected|Received):/.test(line))
    .join('\n')
    .trim();
  return { expected: expectedLine, received: receivedLine, rest };
}

function inspectorCopyText(row, tab) {
  if (!row) return '';
  if (tab === 'observation') return stripAnsi(row.observation || row.title || '');
  if (tab === 'error') return stripAnsi(row.outcome?.message || row.observation || '');
  return row.observation || row.title || '';
}

function renderInspector(detail) {
  const host = document.getElementById('detail-inspector');
  if (!host) return;
  const row = (detail.rows || []).find((item) => item.id === detail.selectedId);
  if (!row) {
    host.innerHTML = `<section class="frame inspector-frame" aria-label="Step details">
      <div class="inspector-card">
        <div class="inspector-head">
          <span class="inspector-disc">${icon('activity')}</span>
          <div class="inspector-title-wrap">
            <p class="inspector-kind">Inspector</p>
            <h2 class="inspector-title">No step selected</h2>
          </div>
        </div>
        <div class="inspector-progress">
          <p class="progress-labels"><span>Select a row in the trace to inspect it.</span></p>
        </div>
      </div>
    </section>`;
    return;
  }
  const tabs = ['browser', 'observation'];
  if (row.outcome) tabs.push('error');
  let tab = detail.tabByRow.get(row.id);
  if (!tab || !tabs.includes(tab)) {
    tab = row.outcome && row.outcome.failed ? 'error' : 'browser';
    detail.tabByRow.set(row.id, tab);
  }
  const total = detail.traceTotal || 1;
  const left = Math.max(0, Math.min(100, (row.startMs / total) * 100));
  const width = Math.max(0, Math.min(100 - left, (row.durationMs / total) * 100));
  const percent = Math.round((row.durationMs / total) * 100);
  const tabsHtml = tabs
    .map((item) => {
      const labels = { browser: 'Browser', observation: 'Observation', error: 'Error' };
      const active = item === tab;
      return `<button type="button" class="seg-btn" role="tab" aria-selected="${active}" data-action="inspector-tab" data-tab="${item}">${active ? '<span class="seg-thumb"></span>' : ''}<span>${labels[item]}</span></button>`;
    })
    .join('');

  let content = '';
  if (tab === 'browser') {
    let source = '';
    let caption = '';
    if (row.screenshot) source = row.screenshot;
    else if (row.verificationRow && detail.replayScreenshot) source = detail.replayScreenshot;
    else if (detail.finished || detail.events.some((event) => event.type === 'step' || event.type === 'screenshot')) {
      source = `/api/runs/${encodeURIComponent(detail.id)}/screenshot.png?t=${detail.screenshotVersion}`;
      if (detail.finished) caption = 'Final browser state (per-step frames are kept only while the run is live)';
    }
    content = `<div class="browser-frame">
      <div class="browser-empty">${icon('image', 'icon-20')}<span>Waiting for a browser screenshot…</span></div>
      ${source ? `<img class="browser-img" src="${esc(source)}" alt="Browser screenshot for ${esc(row.title)}" />` : ''}
      ${caption ? `<p class="browser-caption">${esc(caption)}</p>` : ''}
    </div>`;
  } else if (tab === 'observation') {
    content = `<pre class="mono-block">${esc(stripAnsi(row.observation || 'No observation recorded.'))}</pre>`;
  } else {
    const parsed = parseExpectedReceived(row.outcome?.message);
    if (parsed) {
      content = `<div class="error-pair">
        <div class="soft-block"><p class="soft-label">Expected</p><p class="soft-text">${esc(parsed.expected)}</p></div>
        <div class="soft-block"><p class="soft-label">Received</p><p class="soft-text">${esc(parsed.received)}</p></div>
      </div>
      ${parsed.rest ? `<details class="error-raw"><summary>Full error</summary><pre class="mono-block">${esc(parsed.rest)}</pre></details>` : ''}`;
    } else {
      content = `<pre class="mono-block">${esc(stripAnsi(row.outcome?.message || 'No error output recorded.'))}</pre>`;
    }
  }

  host.innerHTML = `<section class="frame inspector-frame" aria-label="${esc(row.title)} details">
    <div class="inspector-card">
      <div class="inspector-head">
        <span class="inspector-disc" style="--row-color:${row.color}">${icon(row.icon)}</span>
        <div class="inspector-title-wrap">
          <p class="inspector-kind" style="--row-color:${row.color}">${esc(row.kindLabel)}</p>
          <h2 class="inspector-title" title="${esc(row.title)}">${esc(row.title)}</h2>
        </div>
        <span class="badge"><span class="badge-dot ${row.statusDot}"><span></span></span>${esc(row.statusLabel)}</span>
      </div>
      <div class="inspector-progress">
        <div class="progress-track"><span class="progress-fill" style="left:${left}%;width:${width}%;--row-color:${row.color}"></span></div>
        <p class="progress-labels">
          <span>Starts at +${esc(formatDurationMs(row.startMs))}</span>
          <span>${percent}% of the run</span>
        </p>
      </div>
    </div>
    <dl class="inspector-pair">
      <div><dt>Duration</dt><dd>${esc(formatDurationMs(row.durationMs))}</dd></div>
      <div><dt>Model</dt><dd title="${esc(row.model || '—')}">${esc(row.model || '—')}</dd></div>
    </dl>
    <div class="inspector-content">
      <div class="inspector-tabs-row">
        <div class="segmented segmented-sm" role="tablist" aria-label="Inspector view">${tabsHtml}</div>
        <button type="button" class="copy-icon-button" data-action="inspector-copy" aria-label="Copy" title="Copy">${icon('copy', 'icon-14')}</button>
      </div>
      <div class="inspector-tab-content">${content}</div>
    </div>
  </section>`;
  const image = host.querySelector('.browser-img');
  if (image) {
    image.addEventListener('error', () => {
      image.style.display = 'none';
    });
  }
}

/* Proof */

function highlight(code) {
  const escaped = esc(code);
  const pattern =
    /(\/\/[^\n]*)|('(?:\\[\s\S]|[^'\\])*'|`(?:\\[\s\S]|[^`\\])*`)|(\b(?:import|from|await|async|const|let|new|return|function)\b)|(\b(?:test|expect)\b)|(\.\s*(?:getBy\w+|locator|goto|click|fill|selectOption|press|keyboard|to\w+)\b)/g;
  return escaped.replace(pattern, (match, comment, str, kw, fn, method) => {
    if (comment) return `<span class="tok-comment">${comment}</span>`;
    if (str) return `<span class="tok-str">${str}</span>`;
    if (kw) return `<span class="tok-kw">${kw}</span>`;
    if (fn) return `<span class="tok-fn">${fn}</span>`;
    if (method) return `<span class="tok-method">${method}</span>`;
    return match;
  });
}

function specAssertionLine(spec, proof) {
  const lines = String(spec || '').split('\n');
  const runs = proof.verification?.runs || [];
  for (const run of runs) {
    if (typeof run.line === 'number' && run.line >= 1 && run.line <= lines.length) {
      if (/expect\(/.test(lines[run.line - 1] || '')) return run.line;
    }
  }
  for (let index = lines.length - 1; index >= 0; index--) {
    if (/^\s*(?:await\s+)?expect\(/.test(lines[index] || '')) return index + 1;
  }
  return -1;
}

function renderSpecLines(spec, assertionLine) {
  const lines = String(spec || '').split('\n');
  while (lines.length > 0 && lines[lines.length - 1].trim() === '') lines.pop();
  return lines
    .map((line, index) => {
      const number = index + 1;
      const isAssertion = number === assertionLine;
      return `<div class="spec-line ${isAssertion ? 'is-assertion' : ''}">
        <span class="spec-line-no">${number}</span>
        <span class="spec-line-code">${highlight(line)}</span>
        ${isAssertion ? '<span class="fails-chip">fails here</span>' : ''}
      </div>`;
    })
    .join('');
}

function inlineMarkdown(text) {
  return esc(text)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noreferrer">$1</a>');
}

function renderMarkdown(markdown) {
  const lines = String(markdown || '').split('\n');
  const html = [];
  let inCode = false;
  let codeLines = [];
  let listType = null;
  let paragraph = [];

  const flushParagraph = () => {
    if (paragraph.length) {
      html.push(`<p>${inlineMarkdown(paragraph.join(' '))}</p>`);
      paragraph = [];
    }
  };
  const closeList = () => {
    if (listType) {
      html.push(`</${listType}>`);
      listType = null;
    }
  };
  const flush = () => {
    flushParagraph();
    closeList();
  };

  for (const raw of lines) {
    const line = raw.replace(/\r$/, '');
    const trimmed = line.trim();
    if (inCode) {
      if (/^```/.test(trimmed)) {
        html.push(`<pre><code>${esc(codeLines.join('\n'))}</code></pre>`);
        inCode = false;
        codeLines = [];
      } else {
        codeLines.push(line);
      }
      continue;
    }
    if (/^```/.test(trimmed)) {
      flush();
      inCode = true;
      continue;
    }
    if (!trimmed) {
      flush();
      continue;
    }
    if (/^###\s+/.test(line)) {
      flush();
      html.push(`<h4>${inlineMarkdown(line.replace(/^###\s+/, ''))}</h4>`);
      continue;
    }
    if (/^##\s+/.test(line)) {
      flush();
      html.push(`<h3>${inlineMarkdown(line.replace(/^##\s+/, ''))}</h3>`);
      continue;
    }
    if (/^---+\s*$/.test(trimmed)) {
      flush();
      html.push('<hr />');
      continue;
    }
    if (trimmed === '<details open>') {
      flush();
      html.push('<details open>');
      continue;
    }
    if (trimmed === '</details>') {
      flush();
      html.push('</details>');
      continue;
    }
    const summary = /^<summary>(.*)<\/summary>$/.exec(trimmed);
    if (summary) {
      flush();
      html.push(`<summary>${esc(summary[1])}</summary>`);
      continue;
    }
    const ordered = /^\s*\d+\.\s+(.*)$/.exec(line);
    if (ordered) {
      flushParagraph();
      if (listType !== 'ol') {
        closeList();
        html.push('<ol>');
        listType = 'ol';
      }
      html.push(`<li>${inlineMarkdown(ordered[1])}</li>`);
      continue;
    }
    const bullet = /^\s*[-*]\s+(.*)$/.exec(line);
    if (bullet) {
      flushParagraph();
      if (listType !== 'ul') {
        closeList();
        html.push('<ul>');
        listType = 'ul';
      }
      html.push(`<li>${inlineMarkdown(bullet[1])}</li>`);
      continue;
    }
    closeList();
    paragraph.push(trimmed);
  }
  if (inCode) html.push(`<pre><code>${esc(codeLines.join('\n'))}</code></pre>`);
  flush();
  return html.join('\n');
}

function postNotice(detail) {
  if (!detail.finished) return 'Wait for the run to finish before posting.';
  if (!detail.issueDetails && !detail.issueRef) {
    return 'Run an issue reference to post a comment to GitHub.';
  }
  const post = detail.post;
  if (!post) return 'Posting permission is not available for this issue.';
  if (!post.allowed) {
    if (post.reason) return post.reason;
    const allow = state.config.postAllow || [];
    const target = detail.issueRef || 'this repository';
    return allow.length
      ? `Posting is disabled for ${target}. Allowed repositories: ${allow.join(', ')}.`
      : `Posting is disabled until a repository is listed in PROVENBUG_POST_ALLOW. Add ${target} to the allow-list to enable comments.`;
  }
  return '';
}

function renderProof(detail) {
  const host = document.getElementById('detail-proof');
  if (!host) return;
  const proof = getProofData(detail);
  const status = getDetailStatus(detail);
  const notReproduced = status === 'not_reproduced' && detail.result;
  const tabs = notReproduced
    ? [
        { id: 'notreproduced', label: 'Why it was not reproduced' },
        { id: 'comment', label: 'Issue comment' },
      ]
    : [
        { id: 'test', label: 'Test' },
        { id: 'expected', label: 'Expected vs observed' },
        { id: 'comment', label: 'Issue comment' },
      ];
  if (!tabs.some((tab) => tab.id === detail.proofTab)) detail.proofTab = tabs[0].id;
  const activeTab = detail.proofTab;
  const tabsHtml = tabs
    .map((tab) => {
      const active = tab.id === activeTab;
      return `<button type="button" class="seg-btn" role="tab" aria-selected="${active}" data-action="proof-tab" data-tab="${tab.id}">${active ? '<span class="seg-thumb"></span>' : ''}<span>${esc(tab.label)}</span></button>`;
    })
    .join('');

  let content = '';
  let copyButton = '';
  if (activeTab === 'notreproduced') {
    const tried = proof.tried || [];
    const missing = proof.missing || 'The report did not provide enough detail to reproduce the issue.';
    content = `<div class="proof-columns">
      <div class="soft-block">
        <p class="soft-label">What was tried</p>
        <ul class="soft-list">${(tried.length ? tried : ['Explored the page and attempted the reported flow']).map((item) => `<li>${esc(item)}</li>`).join('')}</ul>
      </div>
      <div class="soft-block">
        <p class="soft-label">What is missing</p>
        <p class="soft-text">${esc(missing)}</p>
      </div>
    </div>`;
  } else if (activeTab === 'test') {
    copyButton = `<button type="button" class="copy-icon-button" data-action="copy-spec" aria-label="Copy test" title="Copy test" ${proof.spec ? '' : 'disabled'}>${icon('copy', 'icon-14')}</button>`;
    if (proof.spec) {
      const assertionLine = specAssertionLine(proof.spec, proof);
      content = `<div class="spec-block" role="region" aria-label="Generated Playwright test">${renderSpecLines(proof.spec, assertionLine)}</div>`;
    } else if (detail.finished) {
      content = `<div class="soft-block"><p class="soft-text">No generated test is available for this run.</p></div>`;
    } else {
      content = `<div class="soft-block"><p class="soft-text">The generated test will appear when the run reaches a verdict.</p></div>`;
    }
  } else if (activeTab === 'expected') {
    content = `<div class="proof-columns">
      <div class="soft-block"><p class="soft-label">Expected</p><p class="soft-text">${esc(proof.expected || '—')}</p></div>
      <div class="soft-block"><p class="soft-label">Observed</p><p class="soft-text">${esc(proof.actual || '—')}</p></div>
    </div>`;
  } else {
    const comment = proof.comment || '';
    const notice = postNotice(detail);
    const postState = detail.postState;
    const postLabel = postState?.status === 'posting' ? 'Posting…' : postState?.status === 'posted' ? 'Posted' : 'Post';
    const disabled = Boolean(notice) || !comment || postState?.status === 'posting' || postState?.status === 'posted';
    let helper = notice;
    let helperClass = '';
    if (postState?.status === 'error') {
      helper = postState.message || 'Posting failed.';
      helperClass = 'error';
    } else if (postState?.status === 'posted') {
      helper = '';
    }
    content = `
      <div class="comment-actions">
        <button type="button" class="btn btn-outline" data-action="copy-comment" ${comment ? '' : 'disabled'}>${icon('copy', 'icon-16')}<span class="btn-label">Copy</span></button>
        <button type="button" class="btn btn-primary" data-action="post-comment" ${disabled ? 'disabled' : ''}>${esc(postLabel)}</button>
      </div>
      ${helper ? `<p class="post-helper ${helperClass}">${esc(helper)}${postState?.status === 'posted' && postState.htmlUrl ? '' : ''}</p>` : ''}
      ${postState?.status === 'posted' && postState.htmlUrl ? `<p class="post-helper"><a href="${esc(postState.htmlUrl)}" target="_blank" rel="noreferrer">View comment</a></p>` : ''}
      ${comment ? `<div class="comment-rendered markdown">${renderMarkdown(comment)}</div>
        <details class="comment-raw"><summary>Markdown</summary><pre class="mono-block">${esc(comment)}</pre></details>`
        : `<div class="soft-block" style="margin-top:12px"><p class="soft-text">${detail.finished ? 'No issue comment was generated for this run.' : 'The issue comment will appear when the run finishes.'}</p></div>`}
    `;
  }

  host.innerHTML = `<div class="frame-inner proof-inner">
    <div class="proof-head"><h2>The proof</h2></div>
    <div class="proof-toolbar">
      <div class="segmented segmented-sm" role="tablist" aria-label="Proof view">${tabsHtml}</div>
      ${copyButton}
    </div>
    <div class="proof-content">${content}</div>
  </div>`;
}

function renderDetailError(detail) {
  const host = document.getElementById('detail-error');
  if (!host) return;
  const message = detail.rerunError || detail.error || '';
  host.textContent = message;
  host.hidden = !message;
}

function renderDetail() {
  const detail = state.detail;
  if (!detail) return;
  renderDetailTopbar(detail);
  renderDetailError(detail);
  renderDetailStats(detail);
  renderTrace(detail);
  renderInspector(detail);
  renderProof(detail);
  document.title = `${detailTitle(detail)} · ProvenBug`;
}

/* Detail actions */

async function copyText(text) {
  if (!text) return false;
  let copied = false;
  if (navigator.clipboard && navigator.clipboard.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      copied = true;
    } catch {
      copied = false;
    }
  }
  if (!copied) {
    const area = document.createElement('textarea');
    area.value = text;
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    try {
      copied = document.execCommand('copy');
    } catch {
      copied = false;
    }
    area.remove();
  }
  return copied;
}

async function copyWithFeedback(button, text) {
  if (!button || !text) return;
  const copied = await copyText(text);
  const original = button.innerHTML;
  if (button.classList.contains('copy-icon-button')) {
    button.innerHTML = icon(copied ? 'check' : 'x-circle', 'icon-14');
  } else {
    const label = button.querySelector('.btn-label');
    if (label) label.textContent = copied ? 'Copied' : 'Copy failed';
    else button.textContent = copied ? 'Copied' : 'Copy failed';
  }
  window.setTimeout(() => {
    if (button.isConnected) button.innerHTML = original;
  }, 1400);
}

async function runAgain(detail) {
  if (detail.rerunBusy) return;
  const url = detail.meta?.url || detail.summary?.url || detail.url || '';
  const fixedUrl = detail.meta?.fixedUrl || detail.fixedUrl || '';
  const issueRef = detail.meta?.issue || detail.summary?.issue || detail.issueRef || detail.issueDetails?.ref || '';
  const report = detail.meta?.report || detail.report || '';
  if (!url) {
    detail.rerunError = 'The original run URL is not available.';
    renderDetailError(detail);
    return;
  }
  const payload = issueRef ? { url, issue: issueRef } : { url, report };
  if (fixedUrl) payload.fixedUrl = fixedUrl;
  const title = detail.meta?.title || detail.summary?.title || '';
  if (title) payload.title = title;
  detail.rerunBusy = true;
  detail.rerunError = '';
  renderDetailTopbar(detail);
  renderDetailError(detail);
  try {
    const response = await fetch('/api/runs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    let data = null;
    try {
      data = await response.json();
    } catch {
      data = null;
    }
    if (!response.ok) {
      detail.rerunBusy = false;
      detail.rerunError = (data && data.error) || `Server error (${response.status})`;
      renderDetailTopbar(detail);
      renderDetailError(detail);
      return;
    }
    detail.rerunBusy = false;
    location.hash = `#/runs/${encodeURIComponent(data.id)}`;
  } catch (error) {
    detail.rerunBusy = false;
    detail.rerunError = `Could not reach the server: ${error.message}`;
    renderDetailTopbar(detail);
    renderDetailError(detail);
  }
}

async function postComment(detail) {
  if (!detail || detail.postState?.status === 'posting') return;
  const notice = postNotice(detail);
  if (notice) return;
  detail.postState = { status: 'posting' };
  renderProof(detail);
  try {
    const response = await fetch(`/api/runs/${encodeURIComponent(detail.id)}/post`, { method: 'POST' });
    let data = null;
    try {
      data = await response.json();
    } catch {
      data = null;
    }
    if (!response.ok) {
      detail.postState = { status: 'error', message: (data && data.error) || `Posting failed (${response.status})` };
      renderProof(detail);
      return;
    }
    detail.postState = { status: 'posted', htmlUrl: data?.htmlUrl || '' };
    renderProof(detail);
  } catch (error) {
    detail.postState = { status: 'error', message: `Could not reach the server: ${error.message}` };
    renderProof(detail);
  }
}

/* Delegated interactions */

viewEl.addEventListener('click', (event) => {
  const target = event.target instanceof Element ? event.target.closest('[data-action]') : null;
  if (!target) return;
  const action = target.dataset.action;
  if (action === 'preset-filter') {
    state.presetsFilter = target.dataset.filter || 'all';
    renderPresetTabs();
    renderPresetGrid();
    return;
  }
  if (action === 'preset-pick' || action === 'preset-play') {
    const preset = PRESETS.find((item) => item.id === target.dataset.preset);
    if (!preset) return;
    event.preventDefault();
    applyPreset(preset, action === 'preset-play');
    return;
  }
  if (action === 'clear-preset-filters') {
    state.presetsFilter = 'all';
    state.presetsQuery = '';
    const input = document.getElementById('preset-search');
    if (input) input.value = '';
    renderPresetTabs();
    renderPresetGrid();
    return;
  }
  if (action === 'runs-filter') {
    state.runsFilter = target.dataset.filter || 'all';
    renderRunsTabs();
    renderRunsTable();
    return;
  }
  if (action === 'clear-run-filters') {
    state.runsFilter = 'all';
    state.runsQuery = '';
    const input = document.getElementById('runs-search');
    if (input) input.value = '';
    renderRunsTabs();
    renderRunsTable();
    return;
  }
  if (action === 'detail-row') {
    const detail = state.detail;
    if (!detail) return;
    const rowId = target.dataset.rowId;
    if (!rowId) return;
    detail.selectedId = rowId;
    detail.follow = false;
    renderTrace(detail);
    renderInspector(detail);
    return;
  }
  if (action === 'inspector-tab') {
    const detail = state.detail;
    if (!detail || !detail.selectedId) return;
    detail.tabByRow.set(detail.selectedId, target.dataset.tab);
    renderInspector(detail);
    return;
  }
  if (action === 'inspector-copy') {
    const detail = state.detail;
    if (!detail) return;
    const row = (detail.rows || []).find((item) => item.id === detail.selectedId);
    if (!row) return;
    const tab = detail.tabByRow.get(row.id) || (row.outcome?.failed ? 'error' : 'browser');
    void copyWithFeedback(target, inspectorCopyText(row, tab));
    return;
  }
  if (action === 'proof-tab') {
    const detail = state.detail;
    if (!detail) return;
    detail.proofTab = target.dataset.tab || 'test';
    renderProof(detail);
    return;
  }
  if (action === 'copy-test-top') {
    const detail = state.detail;
    if (!detail) return;
    const proof = getProofData(detail);
    void copyWithFeedback(target, proof.spec || '');
    return;
  }
  if (action === 'copy-spec') {
    const detail = state.detail;
    if (!detail) return;
    const proof = getProofData(detail);
    void copyWithFeedback(target, proof.spec || '');
    return;
  }
  if (action === 'copy-comment') {
    const detail = state.detail;
    if (!detail) return;
    const proof = getProofData(detail);
    void copyWithFeedback(target, proof.comment || '');
    return;
  }
  if (action === 'post-comment') {
    if (state.detail) void postComment(state.detail);
    return;
  }
  if (action === 'run-again') {
    if (state.detail) void runAgain(state.detail);
  }
});

viewEl.addEventListener('keydown', (event) => {
  const target = event.target instanceof Element ? event.target.closest('[data-action="detail-row"]') : null;
  if (target && (event.key === 'Enter' || event.key === ' ')) {
    event.preventDefault();
    target.click();
    return;
  }
  if (target && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
    event.preventDefault();
    const rows = [...viewEl.querySelectorAll('[data-action="detail-row"]')];
    const index = rows.indexOf(target);
    const next = rows[index + (event.key === 'ArrowDown' ? 1 : -1)];
    if (next) {
      next.focus();
      next.click();
    }
  }
});

/* Boot */

function boot() {
  decorateShell();
  initTheme();
  initSidebar();
  loadConfig();
  window.addEventListener('hashchange', handleRoute);
  if (!location.hash) {
    history.replaceState(null, '', '#/new');
  }
  handleRoute();
}

boot();
