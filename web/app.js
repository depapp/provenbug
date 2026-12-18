const SHOP_URL = 'http://127.0.0.1:4173';
const SHOP_FIXED = 'http://127.0.0.1:4174';

const PRESETS = [
  {
    group: 'Real issues',
    label: 'TodoMVC jQuery #1869',
    issue: 'tastejs/todomvc#1869',
    url: 'http://127.0.0.1:4273',
    fixedUrl: 'http://127.0.0.1:4274',
  },
  {
    group: 'Real issues',
    label: 'TodoMVC Vue #1736',
    issue: 'tastejs/todomvc#1736',
    url: 'http://127.0.0.1:4373',
    fixedUrl: 'http://127.0.0.1:4374',
  },
  {
    group: 'Demo shop',
    label: 'Remove leaves total',
    report:
      'I added a Widget to my cart and the total showed $5.00. Then I clicked Remove on the Widget line. The line disappeared, but the total still says Total: $5.00 instead of $0.00.',
    url: SHOP_URL,
    fixedUrl: SHOP_FIXED,
  },
  {
    group: 'Demo shop',
    label: 'Coupon applied twice',
    report:
      'I added a Widget ($5.00) and applied coupon SAVE10. The total went to $4.50. I clicked Apply again with the same coupon and the total dropped to $4.00. The coupon should only apply once, so the total should stay $4.50.',
    url: SHOP_URL,
    fixedUrl: SHOP_FIXED,
  },
  {
    group: 'Demo shop',
    label: 'Quantity 10 total',
    report:
      'I added a Widget to my cart and set the quantity to 10. The line total and cart total still show $5.00, but 10 Widgets at $5.00 each should be $50.00. Multi-digit quantities seem to be treated as text.',
    url: SHOP_URL,
    fixedUrl: SHOP_FIXED,
  },
  {
    group: 'Demo shop',
    label: 'Invalid coupon (not a bug)',
    report:
      'I added a Gadget to my cart and typed NOTREAL in the coupon field, then clicked Apply. The page applied a discount and lowered the total. Invalid coupons should show an error and leave the total at $12.50.',
    url: SHOP_URL,
    fixedUrl: SHOP_FIXED,
  },
];

const el = (id) => document.getElementById(id);

const form = el('run-form');
const filing = el('filing');
const filingSummary = el('filing-summary');
const filingSummaryValue = el('filing-summary-value');
const urlInput = el('url');
const issueInput = el('issue-ref');
const issueStatus = el('issue-status');
const reportInput = el('report');
const fixedUrlInput = el('fixed-url');
const presetContainer = el('presets');
const runButton = el('run-button');
const formStatus = el('form-status');
const formError = el('form-error');
const timerWrap = document.querySelector('.timer-wrap');
const timerEl = el('timer');
const phaseEl = el('phase');
const sheet = el('sheet');
const liveDot = el('live-dot');
const screenshotImg = el('screenshot');
const screenshotEmpty = el('screenshot-empty');
const screenshotCaption = el('screenshot-caption');
const timeline = el('timeline');
const timelineCount = el('timeline-count');
const timelineEmpty = el('timeline-empty');
const issueBadge = el('issue-badge');
const issueRepo = el('issue-repo');
const issueState = el('issue-state');
const issueTitle = el('issue-title');
const issueMeta = el('issue-meta');
const issueAvatar = el('issue-avatar');
const issueAuthor = el('issue-author');
const issueCreated = el('issue-created');
const issueLabels = el('issue-labels');
const issueBody = el('issue-body');
const verdictBanner = el('verdict-banner');
const resultBody = el('result-body');
const resultEmpty = el('result-empty');
const resultTabs = el('result-tabs');
const tabDetails = el('tab-details');
const tabComment = el('tab-comment');
const resultDetails = el('result-details');
const resultComment = el('result-comment');
const exhibitA = el('exhibit-a');
const exhibitB = el('exhibit-b');
const exhibitBName = el('exhibit-b-name');
const exhibitC = el('exhibit-c');
const expectedActual = el('expected-actual');
const expectedText = el('expected-text');
const actualText = el('actual-text');
const notReproduced = el('not-reproduced');
const triedList = el('tried-list');
const missingText = el('missing-text');
const specBlock = el('spec-block');
const specCode = el('spec-code');
const copyButton = el('copy-button');
const runsBlock = el('runs-block');
const runsTitle = el('runs-title');
const runChips = el('run-chips');
const fixedChips = el('fixed-chips');
const statsRow = el('stats-row');
const runError = el('run-error');
const commentRendered = el('comment-rendered');
const commentRaw = el('comment-raw');
const copyCommentButton = el('copy-comment-button');
const postCommentButton = el('post-comment-button');
const postReason = el('post-reason');

let currentId = null;
let eventSource = null;
let timerStart = 0;
let timerHandle = null;
let finished = true;
let sawVerify = false;
let chipTimers = [];
let screenshotRequest = 0;
let currentIssue = null;
let currentPost = null;
let issuePreviewRef = '';
let previewRequest = 0;
let issueDebounce = null;
let currentUrl = '';
let currentFilingLabel = '';
let currentSpecText = '';

/* Timer */

function setTimerValue(seconds) {
  timerEl.textContent = seconds.toFixed(1);
}

function startTimer() {
  stopTimer();
  timerStart = performance.now();
  setTimerValue(0);
  timerWrap.classList.add('running');
  timerHandle = window.setInterval(() => {
    setTimerValue((performance.now() - timerStart) / 1000);
  }, 50);
}

function stopTimer() {
  if (timerHandle !== null) {
    window.clearInterval(timerHandle);
    timerHandle = null;
  }
  timerWrap.classList.remove('running');
}

/* Phase indicator */

function setPhase(text, phase) {
  phaseEl.textContent = text;
  phaseEl.dataset.phase = phase;
}

/* Form */

function setLocked(locked) {
  for (const element of form.elements) element.disabled = locked;
  for (const button of presetContainer.querySelectorAll('button')) button.disabled = locked;
  runButton.textContent = locked ? 'Running…' : 'Run repro';
}

function setFormStatus(text) {
  formStatus.textContent = text;
}

function showFormError(message) {
  formError.textContent = message;
  formError.hidden = !message;
}

function updateFilingSummary() {
  if (!filingSummaryValue) return;
  const label = currentFilingLabel || 'New report';
  filingSummaryValue.textContent = label.length > 54 ? `${label.slice(0, 51)}…` : label;
}

function setFilingCollapsed(collapsed) {
  filing.classList.toggle('is-collapsed', collapsed);
  filingSummary.setAttribute('aria-expanded', String(!collapsed));
}

/* Report card */

function setRepoLink(text, href) {
  issueRepo.textContent = text;
  if (href) {
    issueRepo.href = href;
    issueRepo.target = '_blank';
    issueRepo.rel = 'noreferrer';
  } else {
    issueRepo.removeAttribute('href');
    issueRepo.removeAttribute('target');
    issueRepo.removeAttribute('rel');
  }
}

function formatDate(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

function renderPastedReport(report) {
  currentIssue = null;
  currentPost = null;
  const text = String(report ?? '').trim();
  issueBadge.textContent = 'Case';
  setRepoLink('pasted report', null);
  issueState.textContent = '';
  issueState.className = 'issue-state';
  issueLabels.hidden = true;
  issueLabels.textContent = '';
  issueAvatar.removeAttribute('src');
  issueAvatar.hidden = true;
  if (!text) {
    issueTitle.textContent = 'No case open.';
    issueMeta.hidden = true;
    issueBody.textContent = 'No case open. Choose a report on the left.';
    return;
  }
  const firstLine = text.split('\n')[0] || 'Bug report';
  const clipped = firstLine.slice(0, 87).trimEnd().replace(/[.,;:]+$/, '');
  issueTitle.textContent = firstLine.length > 90 ? `${clipped}…` : firstLine;
  issueMeta.hidden = false;
  issueAuthor.textContent = 'Pasted report';
  issueCreated.textContent = formatDate(new Date().toISOString());
  issueBody.textContent = text;
}

function renderIssueCard(issue, post) {
  currentIssue = issue;
  currentPost = post || null;
  issueBadge.textContent = 'Case';
  setRepoLink(`${issue.owner}/${issue.repo}#${issue.number}`, issue.htmlUrl);
  issueState.textContent = issue.state || 'open';
  issueState.className = `issue-state${issue.state === 'closed' ? ' closed' : ''}`;
  issueTitle.textContent = issue.title || `${issue.owner}/${issue.repo}#${issue.number}`;
  issueMeta.hidden = false;
  if (issue.authorAvatarUrl) {
    issueAvatar.src = issue.authorAvatarUrl;
    issueAvatar.alt = issue.authorLogin ? `${issue.authorLogin} avatar` : '';
    issueAvatar.hidden = false;
  } else {
    issueAvatar.removeAttribute('src');
    issueAvatar.hidden = true;
  }
  issueAuthor.textContent = issue.authorLogin ? `@${issue.authorLogin}` : '';
  issueCreated.textContent = formatDate(issue.createdAt);
  issueLabels.textContent = '';
  const labels = issue.labels || [];
  issueLabels.hidden = labels.length === 0;
  for (const label of labels) {
    const chip = document.createElement('span');
    chip.className = 'issue-label';
    chip.textContent = label;
    issueLabels.appendChild(chip);
  }
  issueBody.textContent = issue.body || issue.report || '';
}

function updateReportCard(report) {
  if (currentIssue) return;
  renderPastedReport(report);
}

async function loadIssuePreview(ref, options = {}) {
  const value = String(ref ?? '').trim();
  if (!value) {
    issueStatus.textContent = '';
    return null;
  }
  const request = ++previewRequest;
  issueStatus.textContent = 'Loading issue…';
  if (!currentIssue || issuePreviewRef !== value) {
    issueBadge.textContent = 'Case';
    setRepoLink(value, null);
    issueState.textContent = '';
    issueTitle.textContent = 'Loading issue…';
    issueBody.textContent = '';
  }
  try {
    const response = await fetch(`/api/issue?ref=${encodeURIComponent(value)}`);
    let data = null;
    try {
      data = await response.json();
    } catch {
      data = null;
    }
    if (request !== previewRequest) return null;
    if (!response.ok) {
      const message = (data && data.error) || `Could not load issue (${response.status})`;
      issueStatus.textContent = '';
      if (!options.silent) showFormError(message);
      issueTitle.textContent = 'Issue could not be loaded';
      issueBody.textContent = message;
      return null;
    }
    issuePreviewRef = value;
    issueStatus.textContent = '';
    showFormError('');
    renderIssueCard(data.issue, data.post);
    return data;
  } catch (error) {
    if (request !== previewRequest) return null;
    issueStatus.textContent = '';
    if (!options.silent) showFormError(`Could not reach the server: ${error.message}`);
    return null;
  }
}

issueInput.addEventListener('input', () => {
  if (issueDebounce !== null) window.clearTimeout(issueDebounce);
  currentFilingLabel = '';
  const value = issueInput.value.trim();
  if (!value) {
    issueStatus.textContent = '';
    previewRequest++;
    return;
  }
  issueDebounce = window.setTimeout(() => {
    if (issueInput.value.trim() === value) loadIssuePreview(value);
  }, 450);
});

issueInput.addEventListener('blur', () => {
  const value = issueInput.value.trim();
  if (value && value !== issuePreviewRef) loadIssuePreview(value);
});

reportInput.addEventListener('input', () => {
  currentFilingLabel = '';
  if (issueInput.value) {
    issueInput.value = '';
    issuePreviewRef = '';
    issueStatus.textContent = '';
    previewRequest++;
    currentIssue = null;
    currentPost = null;
  }
});

/* Presets */

function applyPreset(preset) {
  if (!finished) return;
  urlInput.value = preset.url;
  fixedUrlInput.value = preset.fixedUrl || '';
  currentFilingLabel = preset.label;
  updateFilingSummary();
  showFormError('');
  if (preset.issue) {
    issueInput.value = preset.issue;
    reportInput.value = '';
    issuePreviewRef = '';
    loadIssuePreview(preset.issue);
  } else {
    issueInput.value = '';
    issuePreviewRef = '';
    issueStatus.textContent = '';
    previewRequest++;
    reportInput.value = preset.report || '';
    renderPastedReport(preset.report);
  }
}

function renderPresets() {
  const groups = new Map();
  for (const preset of PRESETS) {
    if (!groups.has(preset.group)) groups.set(preset.group, []);
    groups.get(preset.group).push(preset);
  }
  for (const [group, items] of groups) {
    const wrap = document.createElement('div');
    wrap.className = 'preset-group';
    const label = document.createElement('h3');
    label.className = 'preset-group-label';
    label.textContent = group;
    wrap.appendChild(label);
    const buttons = document.createElement('div');
    buttons.className = 'preset-buttons';
    for (const preset of items) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'preset';
      button.textContent = preset.label;
      button.addEventListener('click', () => applyPreset(preset));
      buttons.appendChild(button);
    }
    wrap.appendChild(buttons);
    presetContainer.appendChild(wrap);
  }
}

renderPresets();

/* Run view */

function clearChipTimers() {
  for (const timer of chipTimers) window.clearTimeout(timer);
  chipTimers = [];
}

function showResultPanel() {
  resultBody.hidden = false;
  resultEmpty.hidden = true;
  resultTabs.hidden = false;
  resultDetails.hidden = resultComment.hidden === false;
}

function activateSheet() {
  sheet.classList.remove('is-idle');
  resultBody.hidden = false;
  resultEmpty.hidden = true;
  resultDetails.hidden = false;
  resultComment.hidden = true;
  resultTabs.hidden = true;
  exhibitA.hidden = false;
}

function setIdleSheet() {
  sheet.classList.add('is-idle');
  resultBody.hidden = true;
}

function setActiveTab(tab) {
  const comment = tab === 'comment';
  tabDetails.classList.toggle('is-active', !comment);
  tabComment.classList.toggle('is-active', comment);
  resultDetails.hidden = comment;
  resultComment.hidden = !comment;
}

function resetRunView() {
  clearChipTimers();
  timeline.textContent = '';
  timeline.scrollTop = 0;
  timelineCount.textContent = '0 steps';
  timelineEmpty.hidden = false;
  clearScreenshot();
  liveDot.classList.remove('active');
  currentUrl = '';
  currentSpecText = '';
  if (exhibitBName) exhibitBName.textContent = 'The test';
  verdictBanner.hidden = true;
  verdictBanner.className = 'verdict';
  verdictBanner.textContent = '';
  resultBody.hidden = true;
  resultEmpty.hidden = true;
  resultTabs.hidden = true;
  resultDetails.hidden = false;
  resultComment.hidden = true;
  setActiveTab('details');
  exhibitB.hidden = true;
  exhibitC.hidden = true;
  exhibitA.hidden = false;
  expectedActual.hidden = true;
  notReproduced.hidden = true;
  specBlock.hidden = true;
  runsBlock.hidden = true;
  runChips.textContent = '';
  fixedChips.textContent = '';
  statsRow.hidden = true;
  statsRow.textContent = '';
  commentRendered.textContent = '';
  commentRaw.textContent = '';
  postCommentButton.disabled = true;
  postCommentButton.textContent = 'Post comment';
  postReason.hidden = true;
  postReason.textContent = '';
  runError.hidden = true;
  runError.textContent = '';
  sawVerify = false;
  setIdleSheet();
  setPhase('Idle', 'idle');
}

function clearScreenshot() {
  screenshotRequest++;
  screenshotImg.hidden = true;
  screenshotImg.removeAttribute('src');
  screenshotEmpty.hidden = false;
  if (screenshotCaption) screenshotCaption.textContent = 'No frame yet.';
}

function showScreenshot(source) {
  if (!source) return;
  const request = ++screenshotRequest;
  const probe = new Image();
  probe.onload = () => {
    if (request !== screenshotRequest) return;
    screenshotImg.src = source;
    screenshotImg.hidden = false;
    screenshotEmpty.hidden = true;
  };
  probe.onerror = () => {
    if (request !== screenshotRequest) return;
    screenshotImg.hidden = true;
    screenshotImg.removeAttribute('src');
    screenshotEmpty.hidden = false;
  };
  probe.src = source;
}

screenshotImg.addEventListener('error', () => {
  screenshotImg.hidden = true;
  screenshotImg.removeAttribute('src');
  screenshotEmpty.hidden = false;
});

/* Timeline */

function addStep(event) {
  timelineEmpty.hidden = true;
  for (const child of timeline.children) child.classList.remove('is-current');
  const item = document.createElement('li');
  item.className = 'step is-current';

  const marker = document.createElement('span');
  marker.className = 'step-marker';
  marker.setAttribute('aria-hidden', 'true');

  const badge = document.createElement('span');
  badge.className = 'step-badge';
  if (event.phase === 'repair' || event.repair) {
    badge.textContent = 'Repair';
    badge.classList.add('repair');
  } else if (event.actionNumber) {
    badge.textContent = `#${event.actionNumber}`;
  } else {
    badge.textContent = '·';
    badge.classList.add('muted');
  }

  const main = document.createElement('div');
  main.className = 'step-main';
  const line = document.createElement('div');
  line.className = 'step-line';
  const description = document.createElement('span');
  description.className = 'step-desc';
  description.textContent = event.description || event.tool || 'Step';
  const model = document.createElement('span');
  model.className = 'step-model';
  model.textContent = event.model || '—';
  const ms = document.createElement('span');
  ms.className = 'step-ms';
  ms.textContent = typeof event.ms === 'number' ? `${Math.round(event.ms)} ms` : '—';
  line.append(description, model, ms);
  main.appendChild(line);

  if (event.observation) {
    const details = document.createElement('details');
    details.className = 'step-observation';
    const summary = document.createElement('summary');
    summary.textContent = 'Observation';
    const pre = document.createElement('pre');
    pre.textContent = event.observation;
    details.append(summary, pre);
    main.appendChild(details);
  }

  item.append(marker, badge, main);
  timeline.appendChild(item);
  timeline.scrollTop = timeline.scrollHeight;
  timelineCount.textContent = `${timeline.children.length} step${timeline.children.length === 1 ? '' : 's'}`;
  const stepLabel = event.actionNumber ? `Step ${event.actionNumber}` : 'Step';
  screenshotCaption.textContent = [currentUrl, stepLabel, event.description || event.tool].filter(Boolean).join(' · ');
}

/* Spec rendering */

function escapeHtml(value) {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function highlight(code) {
  const escaped = escapeHtml(code);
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

function renderConclusion(expected, actual) {
  expectedActual.hidden = false;
  exhibitB.hidden = false;
  showResultPanel();
  expectedText.textContent = expected || '—';
  actualText.textContent = actual || '—';
}

function renderSpec(spec) {
  currentSpecText = String(spec ?? '');
  specBlock.hidden = false;
  exhibitB.hidden = false;
  showResultPanel();
  const lines = currentSpecText.replace(/\r/g, '').split('\n');
  if (lines.length > 0 && lines[lines.length - 1] === '') lines.pop();
  let assertionIndex = -1;
  for (let index = lines.length - 1; index >= 0; index--) {
    if (/\bexpect\s*\(/.test(lines[index])) {
      assertionIndex = index;
      break;
    }
  }
  specCode.innerHTML = lines
    .map((line, index) => {
      const assertion = index === assertionIndex;
      const cls = assertion ? 'code-line assertion-line' : 'code-line';
      const note = assertion ? '<span class="fails-note">fails here</span>' : '';
      return `<span class="${cls}">${highlight(line) || ' '}${note}</span>`;
    })
    .join('\n');
}

/* Markdown rendering for the issue comment */

function inlineMarkdown(text) {
  return escapeHtml(text)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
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
        html.push(`<pre class="code"><code>${escapeHtml(codeLines.join('\n'))}</code></pre>`);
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
      html.push(`<summary>${escapeHtml(summary[1])}</summary>`);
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
  if (inCode) {
    html.push(`<pre class="code"><code>${escapeHtml(codeLines.join('\n'))}</code></pre>`);
  }
  flush();
  return html.join('\n');
}

/* Verification table */

function runChipLabel(run) {
  switch (run.kind) {
    case 'passed':
      return 'passed';
    case 'assertion':
      return 'failed on assertion';
    case 'broken':
      return 'broken locator';
    case 'earlier':
      return 'failed before assertion';
    default:
      return 'error';
  }
}

function makeRunChip(run, index) {
  const row = document.createElement('tr');
  const style = run.kind === 'passed' ? 'pass' : run.kind === 'assertion' ? 'fail' : 'broken';
  row.className = `run-row ${style} chip-in`;

  const markCell = document.createElement('td');
  markCell.className = 'run-mark-cell';
  const mark = document.createElement('span');
  mark.className = 'run-mark';
  mark.setAttribute('aria-hidden', 'true');
  mark.textContent = run.kind === 'passed' ? '✓' : '×';
  markCell.appendChild(mark);

  const labelCell = document.createElement('td');
  labelCell.className = 'run-label';
  labelCell.textContent = `Run ${index + 1}`;

  const resultCell = document.createElement('td');
  resultCell.className = 'run-result';
  resultCell.textContent = runChipLabel(run);

  const timeCell = document.createElement('td');
  timeCell.className = 'run-time';
  timeCell.textContent = typeof run.durationMs === 'number' ? `${(run.durationMs / 1000).toFixed(2)} s` : '—';

  row.append(markCell, labelCell, resultCell, timeCell);
  return row;
}

function renderVerification(attempt, result) {
  sawVerify = true;
  runsBlock.hidden = false;
  exhibitC.hidden = false;
  showResultPanel();
  runsTitle.textContent = `Verification runs · attempt ${attempt}`;
  runChips.textContent = '';
  clearChipTimers();
  const runs = (result && result.runs) || [];
  runs.forEach((run, index) => {
    chipTimers.push(
      window.setTimeout(() => {
        runChips.appendChild(makeRunChip(run, index));
      }, index * 180),
    );
  });
}

function renderFixed(event) {
  runsBlock.hidden = false;
  exhibitC.hidden = false;
  showResultPanel();
  fixedChips.textContent = '';
  const passes = Boolean(event.passes);
  const row = document.createElement('tr');
  row.className = `run-row fixed-row ${passes ? 'pass' : 'fail'} chip-in`;

  const markCell = document.createElement('td');
  markCell.className = 'run-mark-cell';
  const mark = document.createElement('span');
  mark.className = 'run-mark';
  mark.setAttribute('aria-hidden', 'true');
  mark.textContent = passes ? '✓' : '×';
  markCell.appendChild(mark);

  const labelCell = document.createElement('td');
  labelCell.className = 'run-label';
  labelCell.textContent = 'Fixed build';

  const resultCell = document.createElement('td');
  resultCell.className = 'run-result';
  resultCell.textContent = passes ? 'passed' : 'did not pass';

  const timeCell = document.createElement('td');
  timeCell.className = 'run-time';
  timeCell.textContent = typeof event.seconds === 'number' ? `${Number(event.seconds).toFixed(2)} s` : '—';

  row.append(markCell, labelCell, resultCell, timeCell);
  fixedChips.appendChild(row);
}

/* Comment tab */

function updatePostButton() {
  let reason = '';
  if (!currentIssue) {
    reason = 'Run an issue reference to post a comment to GitHub.';
  } else if (currentPost && !currentPost.allowed) {
    reason = currentPost.reason || 'Posting is disabled for this repository.';
  } else if (!currentPost) {
    reason = 'Posting permission is not available for this issue.';
  }
  if (!finished) {
    postCommentButton.disabled = true;
    postReason.hidden = false;
    postReason.textContent = 'Wait for the run to finish before posting.';
    return;
  }
  if (reason) {
    postCommentButton.disabled = true;
    postReason.hidden = false;
    postReason.textContent = reason;
  } else {
    postCommentButton.disabled = false;
    postReason.hidden = true;
    postReason.textContent = '';
  }
}

function renderComment(result) {
  const comment = result.comment || '';
  commentRendered.innerHTML = renderMarkdown(comment);
  commentRaw.textContent = comment;
  postCommentButton.textContent = 'Post comment';
  updatePostButton();
}

/* Verdict */

function formatCost(cost) {
  const value = Number(cost);
  if (!Number.isFinite(value) || value === 0) return '$0.00';
  return `$${value.toFixed(4)}`;
}

function formatTokens(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return '0';
  return number >= 10000 ? `${(number / 1000).toFixed(1)}k` : String(number);
}

function renderStats(stats) {
  const turns = Number(stats.turns ?? stats.llmCalls ?? 0);
  const actions = Number(stats.actions ?? 0);
  const seconds = Number(stats.seconds ?? stats.agent?.seconds ?? 0);
  const modelList = (stats.models || [])
    .filter((entry) => entry.model)
    .map((entry) => `${entry.model} ×${entry.calls}`);
  const models = modelList.length > 0 ? modelList.join(' and ') : stats.model || 'unknown';
  const parts = [
    `${turns} model turn${turns === 1 ? '' : 's'}`,
    `${actions} browser action${actions === 1 ? '' : 's'}`,
    `${seconds.toFixed(1)} s`,
    `${formatTokens(stats.tokens)} tokens`,
    formatCost(stats.cost),
  ];
  statsRow.textContent = `${parts.join(', ')}; served by ${models}.`;
  statsRow.hidden = false;
  exhibitC.hidden = false;
}

function renderVerdict(result) {
  showResultPanel();
  verdictBanner.hidden = false;
  if (result.verdict === 'proven') {
    verdictBanner.className = 'verdict proven';
    verdictBanner.textContent = 'PROVEN';
    setPhase('Proven', 'proven');
  } else if (result.verdict === 'not_reproduced') {
    verdictBanner.className = 'verdict not-reproduced';
    verdictBanner.textContent = 'NOT REPRODUCED';
    setPhase('Not reproduced', 'not_reproduced');
  } else {
    verdictBanner.className = 'verdict unproven';
    verdictBanner.textContent = 'UNPROVEN';
    setPhase('Unproven', 'unproven');
  }

  if (result.verdict === 'not_reproduced') {
    if (exhibitBName) exhibitBName.textContent = 'Findings';
    expectedActual.hidden = true;
    specBlock.hidden = true;
    notReproduced.hidden = false;
    exhibitB.hidden = false;
    triedList.textContent = '';
    for (const item of result.tried || []) {
      const li = document.createElement('li');
      li.textContent = item;
      triedList.appendChild(li);
    }
    if (!triedList.children.length) {
      const li = document.createElement('li');
      li.textContent = 'Explored the page and attempted the reported flow';
      triedList.appendChild(li);
    }
    missingText.textContent = '';
    const missing = String(
      result.missing || 'The report did not provide enough detail to reproduce the issue.',
    ).trim();
    const missingItems = missing
      .split(/\n+/)
      .flatMap((line) => line.split(/(?<=[.!?])\s+(?=[A-Z0-9])/))
      .map((entry) => entry.trim())
      .filter(Boolean);
    for (const item of missingItems.length ? missingItems : [missing]) {
      const li = document.createElement('li');
      li.textContent = item;
      missingText.appendChild(li);
    }
  } else {
    if (exhibitBName) exhibitBName.textContent = 'The test';
    notReproduced.hidden = true;
    expectedActual.hidden = false;
    exhibitB.hidden = false;
    expectedText.textContent = result.expected || '—';
    actualText.textContent = result.actual || '—';
    if (result.spec) renderSpec(result.spec);
    else specBlock.hidden = true;
  }

  if (!sawVerify && result.verification) {
    renderVerification(1, result.verification);
  }
  if (result.fixedBuild && !fixedChips.children.length) {
    renderFixed({ passes: result.fixedBuild.passes });
  }
  if (result.stats) {
    renderStats(result.stats);
  }

  stopTimer();
  finished = true;
  renderComment(result);
  setLocked(false);
  liveDot.classList.remove('active');
  if (!currentIssue) issueState.textContent = '';
  setFormStatus(
    result.verdict === 'proven'
      ? 'Proven'
      : result.verdict === 'not_reproduced'
        ? 'Not reproduced'
        : 'Unproven',
  );
  if (eventSource) {
    eventSource.close();
    eventSource = null;
  }
}

function finishWithError(message) {
  showFormError(message);
  runError.textContent = message;
  runError.hidden = false;
  resultEmpty.hidden = true;
  stopTimer();
  finished = true;
  setLocked(false);
  liveDot.classList.remove('active');
  setFormStatus('Failed');
  setPhase('Failed', 'idle');
  if (eventSource) {
    eventSource.close();
    eventSource = null;
  }
}

/* Event stream */

function applyEvent(event) {
  switch (event.type) {
    case 'start':
      if (event.issue) {
        renderIssueCard(event.issue, event.post);
      } else {
        updateReportCard(event.report);
      }
      activateSheet();
      currentUrl = event.url || '';
      screenshotCaption.textContent = currentUrl || 'No frame yet.';
      setPhase('Reproducing', 'reproducing');
      break;
    case 'phase':
      if (event.phase === 'reproducing') {
        setPhase('Reproducing', 'reproducing');
      } else if (event.phase === 'replaying') {
        setPhase('Replaying', 'replaying');
      } else if (event.phase === 'verifying') {
        setPhase(
          event.run && event.total ? `Verifying ${event.run}/${event.total}` : 'Verifying',
          'verifying',
        );
      } else if (event.phase === 'proven') {
        setPhase('Proven', 'proven');
      } else if (event.phase === 'not_reproduced') {
        setPhase('Not reproduced', 'not_reproduced');
      } else if (event.phase === 'unverified') {
        setPhase('Unproven', 'unverified');
      }
      break;
    case 'step':
      addStep(event);
      liveDot.classList.add('active');
      if (event.screenshot) {
        showScreenshot(event.screenshot);
      } else if (event.actionNumber && currentId) {
        showScreenshot(`/api/runs/${encodeURIComponent(currentId)}/screenshot.png?t=${Date.now()}`);
      }
      break;
    case 'screenshot':
      showScreenshot(event.screenshot);
      liveDot.classList.add('active');
      break;
    case 'spec':
      if (event.expected !== undefined || event.actual !== undefined) {
        renderConclusion(event.expected, event.actual);
      }
      renderSpec(event.spec);
      break;
    case 'verify':
      renderVerification(event.attempt, event.result);
      break;
    case 'fixed':
      renderFixed(event);
      break;
    case 'verdict':
      renderVerdict(event.result);
      break;
    case 'error':
      finishWithError(event.message);
      break;
  }
}

function connectEvents(id) {
  if (eventSource) eventSource.close();
  const source = new EventSource(`/api/runs/${encodeURIComponent(id)}/events`);
  eventSource = source;
  source.onopen = () => {
    if (source !== eventSource || finished) return;
    // The server replays every event from the start on each (re)connect.
    resetRunView();
    setFormStatus('Streaming…');
  };
  source.onmessage = (message) => {
    if (source !== eventSource) return;
    let payload;
    try {
      payload = JSON.parse(message.data);
    } catch {
      return;
    }
    applyEvent(payload);
  };
  source.onerror = () => {
    if (source !== eventSource) return;
    if (finished) {
      source.close();
      return;
    }
    setFormStatus('Reconnecting…');
  };
}

/* Submit */

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!finished) return;
  const url = urlInput.value.trim();
  const issueRef = issueInput.value.trim();
  const report = reportInput.value.trim();
  const fixedUrl = fixedUrlInput.value.trim();
  showFormError('');
  if (!url) {
    showFormError('App URL is required.');
    return;
  }
  if (!issueRef && !report) {
    showFormError('Paste a bug report or enter a GitHub issue reference.');
    return;
  }
  if (issueRef) {
    const loaded =
      currentIssue && issuePreviewRef === issueRef
        ? { issue: currentIssue, post: currentPost }
        : await loadIssuePreview(issueRef, { silent: true });
    if (!loaded) {
      if (!formError.textContent) showFormError('Could not load the issue preview.');
      return;
    }
  }

  if (!currentFilingLabel) {
    currentFilingLabel = issueRef || (report.split('\n')[0] || 'Report').slice(0, 60);
  }
  updateFilingSummary();
  resetRunView();
  if (!issueRef) renderPastedReport(report);
  activateSheet();
  if (window.matchMedia('(max-width: 900px)').matches) setFilingCollapsed(true);
  issueState.textContent = currentIssue ? 'reproducing' : '';
  finished = false;
  sawVerify = false;
  setLocked(true);
  setFormStatus('Starting…');
  setPhase('Reproducing', 'reproducing');
  startTimer();

  const payload = issueRef ? { url, issue: issueRef } : { url, report };
  if (fixedUrl) payload.fixedUrl = fixedUrl;

  let response;
  try {
    response = await fetch('/api/runs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  } catch (error) {
    finishWithError(`Could not reach the server: ${error.message}`);
    return;
  }

  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }
  if (!response.ok) {
    finishWithError((data && data.error) || `Server error (${response.status})`);
    return;
  }

  currentId = data.id;
  setFormStatus('Streaming…');
  connectEvents(currentId);
});

/* Tabs, filing summary and copy buttons */

tabDetails.addEventListener('click', () => setActiveTab('details'));
tabComment.addEventListener('click', () => setActiveTab('comment'));

filingSummary.addEventListener('click', () => {
  const collapsed = filing.classList.contains('is-collapsed');
  setFilingCollapsed(!collapsed);
});

async function copyText(text, button) {
  if (!text) return;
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
  const original = button.textContent;
  button.textContent = copied ? 'Copied' : 'Copy failed';
  window.setTimeout(() => {
    button.textContent = original;
  }, 1400);
}

copyButton.addEventListener('click', () => copyText(currentSpecText || specCode.textContent || '', copyButton));
copyCommentButton.addEventListener('click', () => copyText(commentRaw.textContent || '', copyCommentButton));

postCommentButton.addEventListener('click', async () => {
  if (!currentId || postCommentButton.disabled) return;
  postCommentButton.disabled = true;
  postCommentButton.textContent = 'Posting…';
  postReason.hidden = true;
  postReason.textContent = '';
  try {
    const response = await fetch(`/api/runs/${encodeURIComponent(currentId)}/post`, { method: 'POST' });
    let data = null;
    try {
      data = await response.json();
    } catch {
      data = null;
    }
    if (!response.ok) {
      postCommentButton.textContent = 'Post comment';
      postReason.hidden = false;
      postReason.textContent = (data && data.error) || `Posting failed (${response.status})`;
      postCommentButton.disabled = false;
      return;
    }
    postCommentButton.textContent = 'Posted';
    if (data && data.htmlUrl) {
      postReason.hidden = false;
      postReason.textContent = '';
      const link = document.createElement('a');
      link.href = data.htmlUrl;
      link.target = '_blank';
      link.rel = 'noreferrer';
      link.textContent = 'View comment';
      postReason.appendChild(link);
    }
  } catch (error) {
    postCommentButton.textContent = 'Post comment';
    postReason.hidden = false;
    postReason.textContent = `Could not reach the server: ${error.message}`;
    postCommentButton.disabled = false;
  }
});
