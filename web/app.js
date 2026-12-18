const SHOP_URL = 'http://127.0.0.1:4173';
const FIXED_URL = 'http://127.0.0.1:4174';

const PRESETS = [
  {
    label: 'Remove leaves total',
    report:
      'I added a Widget to my cart and the total showed $5.00. Then I clicked Remove on the Widget line. The line disappeared, but the total still says Total: $5.00 instead of $0.00.',
  },
  {
    label: 'Coupon applied twice',
    report:
      'I added a Widget ($5.00) and applied coupon SAVE10. The total went to $4.50. I clicked Apply again with the same coupon and the total dropped to $4.00. The coupon should only apply once, so the total should stay $4.50.',
  },
  {
    label: 'Quantity 10 total',
    report:
      'I added a Widget to my cart and set the quantity to 10. The line total and cart total still show $5.00, but 10 Widgets at $5.00 each should be $50.00. Multi-digit quantities seem to be treated as text.',
  },
  {
    label: 'Invalid coupon (not a bug)',
    report:
      'I added a Gadget to my cart and typed NOTREAL in the coupon field, then clicked Apply. The page applied a discount and lowered the total. Invalid coupons should show an error and leave the total at $12.50.',
  },
];

const el = (id) => document.getElementById(id);

const form = el('run-form');
const urlInput = el('url');
const reportInput = el('report');
const fixedUrlInput = el('fixed-url');
const presetContainer = el('presets');
const runButton = el('run-button');
const formStatus = el('form-status');
const formError = el('form-error');
const timerWrap = document.querySelector('.timer-wrap');
const timerEl = el('timer');
const phaseEl = el('phase');
const liveDot = el('live-dot');
const screenshotImg = el('screenshot');
const screenshotEmpty = el('screenshot-empty');
const timeline = el('timeline');
const timelineCount = el('timeline-count');
const timelineEmpty = el('timeline-empty');
const issueTitle = el('issue-title');
const issueBody = el('issue-body');
const issueState = el('issue-state');
const verdictBanner = el('verdict-banner');
const resultBody = el('result-body');
const resultEmpty = el('result-empty');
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

let currentId = null;
let eventSource = null;
let timerStart = 0;
let timerHandle = null;
let finished = true;
let sawVerify = false;
let chipTimers = [];
let screenshotRequest = 0;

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

function updateReportCard(report) {
  const text = String(report ?? '').trim();
  if (!text) {
    issueTitle.textContent = 'Bug report';
    issueBody.textContent = 'Pick a preset or paste a report to get started.';
    return;
  }
  const firstLine = text.split('\n')[0] || 'Bug report';
  issueTitle.textContent = firstLine.length > 90 ? `${firstLine.slice(0, 87)}…` : firstLine;
  issueBody.textContent = text;
}

const presetButtons = PRESETS.map((preset) => {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'preset';
  button.textContent = preset.label;
  button.addEventListener('click', () => {
    if (!finished) return;
    urlInput.value = SHOP_URL;
    fixedUrlInput.value = FIXED_URL;
    reportInput.value = preset.report;
    updateReportCard(preset.report);
    showFormError('');
  });
  presetContainer.appendChild(button);
  return button;
});

/* Run view */

function clearChipTimers() {
  for (const timer of chipTimers) window.clearTimeout(timer);
  chipTimers = [];
}

function resetRunView() {
  clearChipTimers();
  timeline.textContent = '';
  timelineCount.textContent = '0 steps';
  timelineEmpty.hidden = false;
  clearScreenshot();
  liveDot.classList.remove('active');
  verdictBanner.hidden = true;
  verdictBanner.className = 'verdict';
  verdictBanner.textContent = '';
  resultBody.hidden = true;
  resultEmpty.hidden = false;
  expectedActual.hidden = true;
  notReproduced.hidden = true;
  specBlock.hidden = true;
  runsBlock.hidden = true;
  runChips.textContent = '';
  fixedChips.textContent = '';
  statsRow.hidden = true;
  statsRow.textContent = '';
  runError.hidden = true;
  runError.textContent = '';
  sawVerify = false;
  setPhase('Idle', 'idle');
}

function clearScreenshot() {
  screenshotRequest++;
  screenshotImg.hidden = true;
  screenshotImg.removeAttribute('src');
  screenshotEmpty.hidden = false;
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
  const item = document.createElement('li');
  item.className = 'step';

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
  const meta = document.createElement('span');
  meta.className = 'step-meta';
  const parts = [];
  if (event.model) parts.push(event.model);
  if (typeof event.ms === 'number') parts.push(`${Math.round(event.ms)}ms`);
  parts.push(`step ${event.step}`);
  meta.textContent = parts.join(' · ');
  line.append(description, meta);
  main.appendChild(line);

  if (event.observation) {
    const details = document.createElement('details');
    const summary = document.createElement('summary');
    summary.textContent = 'observation';
    const pre = document.createElement('pre');
    pre.textContent = event.observation;
    details.append(summary, pre);
    main.appendChild(details);
  }

  item.append(badge, main);
  timeline.appendChild(item);
  timelineCount.textContent = `${timeline.children.length} step${timeline.children.length === 1 ? '' : 's'}`;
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
  resultBody.hidden = false;
  resultEmpty.hidden = true;
  expectedText.textContent = expected || '—';
  actualText.textContent = actual || '—';
}

function renderSpec(spec) {
  specBlock.hidden = false;
  resultBody.hidden = false;
  resultEmpty.hidden = true;
  specCode.innerHTML = highlight(spec);
}

/* Verification chips */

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
  const chip = document.createElement('span');
  const style = run.kind === 'passed' ? 'pass' : run.kind === 'assertion' ? 'fail' : 'broken';
  chip.className = `chip ${style} chip-in`;
  const seconds = typeof run.durationMs === 'number' ? ` · ${(run.durationMs / 1000).toFixed(2)}s` : '';
  chip.textContent = `Run ${index + 1} · ${runChipLabel(run)}${seconds}`;
  return chip;
}

function renderVerification(attempt, result) {
  sawVerify = true;
  runsBlock.hidden = false;
  resultBody.hidden = false;
  resultEmpty.hidden = true;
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
  resultBody.hidden = false;
  resultEmpty.hidden = true;
  fixedChips.textContent = '';
  const chip = document.createElement('span');
  chip.className = `chip ${event.passes ? 'pass' : 'fail'} chip-in`;
  const seconds = typeof event.seconds === 'number' ? ` · ${Number(event.seconds).toFixed(2)}s` : '';
  chip.textContent = `Fixed build · ${event.passes ? 'passed' : 'did not pass'}${seconds}`;
  fixedChips.appendChild(chip);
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
  const models = (stats.models || [])
    .map((entry) => `${entry.model} ×${entry.calls}`)
    .join(', ');
  const entries = [
    ['agent', `${stats.agent?.seconds ?? '—'}s`],
    ['verification', `${stats.verification?.seconds ?? '—'}s`],
    ['steps', String(stats.steps ?? '—')],
    ['tokens', formatTokens(stats.tokens)],
    ['cost', formatCost(stats.cost)],
    ['models', models || stats.model || 'unknown'],
  ];
  statsRow.textContent = '';
  for (const [label, value] of entries) {
    const stat = document.createElement('div');
    stat.className = 'stat';
    const statLabel = document.createElement('span');
    statLabel.className = 'stat-label';
    statLabel.textContent = label;
    const statValue = document.createElement('span');
    statValue.className = 'stat-value';
    statValue.textContent = value;
    stat.append(statLabel, statValue);
    statsRow.appendChild(stat);
  }
  statsRow.hidden = false;
}

function renderVerdict(result) {
  resultBody.hidden = false;
  resultEmpty.hidden = true;
  verdictBanner.hidden = false;
  if (result.verdict === 'proven') {
    verdictBanner.className = 'verdict proven';
    verdictBanner.textContent = 'PROVEN';
    setPhase('Proven', 'proven');
  } else if (result.verdict === 'not_reproduced') {
    verdictBanner.className = 'verdict neutral';
    verdictBanner.textContent = 'COULD NOT REPRODUCE';
    setPhase('Could not reproduce', 'not_reproduced');
  } else {
    verdictBanner.className = 'verdict neutral';
    verdictBanner.textContent = 'UNPROVEN';
    setPhase('Unverified', 'unverified');
  }

  if (result.verdict === 'not_reproduced') {
    expectedActual.hidden = true;
    specBlock.hidden = true;
    notReproduced.hidden = false;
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
    missingText.textContent = result.missing || 'The report did not provide enough detail to reproduce the issue.';
  } else {
    notReproduced.hidden = true;
    expectedActual.hidden = false;
    expectedText.textContent = result.expected || '—';
    actualText.textContent = result.actual || '—';
    if (result.spec) renderSpec(result.spec);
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
  setLocked(false);
  liveDot.classList.remove('active');
  issueState.textContent = 'open';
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
      updateReportCard(event.report);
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
        setPhase('Could not reproduce', 'not_reproduced');
      } else if (event.phase === 'unverified') {
        setPhase('Unverified', 'unverified');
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
  const report = reportInput.value.trim();
  const fixedUrl = fixedUrlInput.value.trim();
  showFormError('');
  if (!url || !report) {
    showFormError('App URL and bug report are required.');
    return;
  }

  resetRunView();
  updateReportCard(report);
  issueState.textContent = 'reproducing';
  finished = false;
  sawVerify = false;
  setLocked(true);
  setFormStatus('Starting…');
  setPhase('Reproducing', 'reproducing');
  startTimer();

  let response;
  try {
    response = await fetch('/api/runs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(fixedUrl ? { url, report, fixedUrl } : { url, report }),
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

/* Copy button */

copyButton.addEventListener('click', async () => {
  const spec = specCode.textContent || '';
  if (!spec) return;
  let copied = false;
  if (navigator.clipboard && navigator.clipboard.writeText) {
    try {
      await navigator.clipboard.writeText(spec);
      copied = true;
    } catch {
      copied = false;
    }
  }
  if (!copied) {
    const area = document.createElement('textarea');
    area.value = spec;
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
  copyButton.textContent = copied ? 'Copied' : 'Copy failed';
  window.setTimeout(() => {
    copyButton.textContent = 'Copy';
  }, 1400);
});
