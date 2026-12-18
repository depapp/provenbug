import http from 'node:http';
import { describe, expect, it } from 'vitest';
import { serializeAction } from '../src/assertion.js';
import { BrowserSession } from '../src/browser.js';

function refFor(snapshot: string, text: string): string {
  const lines = snapshot.split('\n');
  const line = lines.find((entry) => entry.startsWith('[') && entry.includes(text));
  if (!line) throw new Error(`No snapshot element line containing ${text}:\n${snapshot}`);
  const match = line.match(/^\[(e\d+)\]/);
  if (!match?.[1]) throw new Error(`No ref on line: ${line}`);
  return match[1];
}

async function withServer<T>(html: string, run: (url: string) => Promise<T>): Promise<T> {
  const server = http.createServer((_request, response) => {
    response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    response.end(html);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('no address');
  try {
    return await run(`http://127.0.0.1:${address.port}`);
  } finally {
    server.closeAllConnections?.();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

describe('BrowserSession snapshot refs', () => {
  it('keeps refs stable for existing elements and allocates new refs for new elements', async () => {
    const html = `<button onclick="document.getElementById('status').textContent='clicked'; const b=document.createElement('button'); b.textContent='Second'; document.body.appendChild(b);">Press me</button>
<p id="status">idle</p>`;
    const session = await BrowserSession.launch();
    try {
      await session.goto(`data:text/html,${encodeURIComponent(html)}`);
      const first = await session.snapshot();
      const second = await session.snapshot();
      const pressRef = refFor(first, 'button "Press me"');

      expect(first).toContain('text "idle"');
      expect(refFor(second, 'button "Press me"')).toBe(pressRef);
      expect(refFor(second, 'text "idle"')).toBe(refFor(first, 'text "idle"'));

      await session.click(pressRef);
      const after = await session.snapshot();
      const secondRef = refFor(after, 'button "Second"');

      expect(await session.read()).toContain('clicked');
      expect(after).toMatch(/added .*button "Second"/);
      expect(refFor(after, 'button "Press me"')).toBe(pressRef);
      expect(secondRef).not.toBe(pressRef);
      expect(serializeAction(session.steps[1]!)).toBe("await page.getByRole('button', { name: 'Press me' }).click()");
    } finally {
      await session.close();
    }
  });

  it('starts snapshots with URL and title, shows states/classes/href, and marks text and diff changes', async () => {
    const html = `<!doctype html>
<title>Demo page</title>
<a id="all" href="#/all" class="selected">All</a>
<a id="done" href="#/completed">Completed</a>
<button disabled>Save</button>
<div role="button" aria-pressed="true" aria-expanded="false" aria-current="page" aria-current="page" id="toggle">Toggle</div>
<input id="check" type="checkbox" aria-label="Done" autofocus>
<p id="status">idle</p>
<script>
document.querySelector('#done').addEventListener('click', () => {
  document.querySelector('#all').classList.remove('selected');
  document.querySelector('#done').classList.add('selected');
  document.querySelector('#status').textContent = 'changed';
});
</script>`;
    await withServer(html, async (url) => {
      const session = await BrowserSession.launch();
      try {
        await session.open(url);
        const first = await session.snapshot();
        expect(first.split('\n')[0]).toBe(`URL: ${url}/`);
        expect(first).toContain('Title: Demo page');
        expect(first).toContain('Diff: initial snapshot');
        expect(first).toMatch(/link "All".*class="selected".*href="#\/all"/);
        expect(first).toMatch(/link "Completed".*href="#\/completed"/);
        expect(first).toMatch(/button "Save".*disabled=true/);
        expect(first).toMatch(/button "Toggle".*expanded=false.*pressed=true.*aria-current="page"/);
        expect(first).toMatch(/checkbox "Done".*checked=false.*focused=true/);

        const doneRef = refFor(first, 'link "Completed"');
        await session.click(doneRef);
        const second = await session.snapshot();
        expect(second).toContain('URL: ' + url + '/#/completed');
        expect(second).toContain('Diff:');
        expect(second).toContain('URL ' + url + '/ -> ' + url + '/#/completed');
        expect(second).toContain('class "selected" -> ""');
        expect(second).toContain('class "" -> "selected"');
        expect(second).toContain('text "idle" -> "changed"');
        expect(second).toContain('text "changed" (text changed)');
      } finally {
        await session.close();
      }
    });
  });

  it('caps snapshots and says when they are truncated', async () => {
    const buttons = Array.from({ length: 160 }, (_, index) => `<button>Item ${index + 1}</button>`).join('\n');
    await withServer(`<!doctype html><title>Many</title>${buttons}`, async (url) => {
      const session = await BrowserSession.launch();
      try {
        await session.open(url);
        const snapshot = await session.snapshot();
        expect(snapshot).toContain('... snapshot truncated: showing 150 of 160 elements');
        expect(snapshot).not.toContain('button "Item 160"');
      } finally {
        await session.close();
      }
    });
  });

  it('inspects outerHTML, attributes, classes and computed styles with truncation', async () => {
    const html = `<!doctype html><title>Inspect</title>
<button class="primary" style="display:inline-block;visibility:visible;color:rgb(1, 2, 3);text-decoration:underline">${'Press '.repeat(300)}</button>`;
    await withServer(html, async (url) => {
      const session = await BrowserSession.launch();
      try {
        await session.open(url);
        const snapshot = await session.snapshot();
        const ref = refFor(snapshot, 'button');
        const details = await session.inspect(ref);
        expect(details).toContain('Attributes: class="primary"');
        expect(details).toContain('Classes: primary');
        expect(details).toContain('display=inline-block');
        expect(details).toContain('visibility=visible');
        expect(details).toContain('color=rgb(1, 2, 3)');
        expect(details).toContain('text-decoration=underline');
        expect(details).toContain('<button class="primary"');
        expect(details).toContain('(truncated,');
      } finally {
        await session.close();
      }
    });
  });

  it('prefers a text-scoped role locator for an unlabeled checkbox in a list row', async () => {
    const html = `<!doctype html><title>Rows</title><ul>
<li><input type="checkbox"><span>task one</span></li>
<li><input type="checkbox"><span>task two</span></li>
</ul>`;
    await withServer(html, async (url) => {
      const session = await BrowserSession.launch();
      try {
        await session.open(url);
        const snapshot = await session.snapshot();
        const checkboxRef = refFor(snapshot, 'checkbox');
        await session.click(checkboxRef);
        expect(serializeAction(session.steps[0]!)).toBe(
          "await page.getByRole('listitem').filter({ hasText: 'task one' }).getByRole('checkbox').click()",
        );
      } finally {
        await session.close();
      }
    });
  });

  it('records press on the focused element locator instead of page.keyboard', async () => {
    const html = `<!doctype html><title>Press</title><input aria-label="Name" autofocus>`;
    await withServer(html, async (url) => {
      const session = await BrowserSession.launch();
      try {
        await session.open(url);
        const snapshot = await session.snapshot();
        expect(snapshot).toMatch(/textbox "Name".*focused=true/);
        await session.press('Enter');
        expect(serializeAction(session.steps[0]!)).toBe(
          "await page.getByRole('textbox', { name: 'Name' }).press('Enter')",
        );
      } finally {
        await session.close();
      }
    });
  });


  it('emits exact: true when a role name substring matches more than one element', async () => {
    const html = `<!doctype html><title>Save</title>
<button id="save" onclick="document.getElementById('status').textContent='saved'">Save</button>
<button id="save-as" onclick="document.getElementById('status').textContent='saved as'">Save as</button>
<p id="status">idle</p>`;
    await withServer(html, async (url) => {
      const session = await BrowserSession.launch();
      try {
        await session.open(url);
        const snapshot = await session.snapshot();
        const line = snapshot
          .split('\n')
          .find((entry) => entry.startsWith('[') && /button "Save"/.test(entry));
        const ref = line?.match(/^\[(e\d+)\]/)?.[1];
        if (!ref) throw new Error(`No Save button in snapshot:\n${snapshot}`);
        await session.click(ref);
        expect(serializeAction(session.steps[0]!)).toBe(
          "await page.getByRole('button', { name: 'Save', exact: true }).click()",
        );
        expect(await session.read()).toContain('saved');
        expect(await session.read()).not.toContain('saved as');
      } finally {
        await session.close();
      }
    });
  });

  it('falls through to a locator that resolves to the acted-on element', async () => {
    const html = `<!doctype html><title>Delete</title>
<button onclick="document.getElementById('status').textContent='first'">Delete</button>
<button onclick="document.getElementById('status').textContent='second'">Delete</button>
<p id="status">idle</p>`;
    await withServer(html, async (url) => {
      const session = await BrowserSession.launch();
      try {
        await session.open(url);
        const snapshot = await session.snapshot();
        const lines = snapshot
          .split('\n')
          .filter((entry) => entry.startsWith('[') && entry.includes('button "Delete"'));
        expect(lines).toHaveLength(2);
        const ref = lines[1]?.match(/^\[(e\d+)\]/)?.[1];
        if (!ref) throw new Error(`No second Delete button in snapshot:\n${snapshot}`);
        await session.click(ref);
        expect(serializeAction(session.steps[0]!)).not.toContain('getByRole');
        expect(serializeAction(session.steps[0]!)).toContain('nth-of-type(2)');
        expect(await session.read()).toContain('second');
        expect(await session.read()).not.toContain('first');
      } finally {
        await session.close();
      }
    });
  });

  it('resets to a fresh context at the start URL, clearing localStorage, steps and refs', async () => {
    const html = `<!doctype html><title>Reset</title><p id="count">0</p><button id="bump">Bump</button>
<script>
const render = () => { document.getElementById('count').textContent = localStorage.getItem('count') ?? '0'; };
render();
document.getElementById('bump').onclick = () => {
  localStorage.setItem('count', String(Number(localStorage.getItem('count') ?? 0) + 1));
  render();
};
</script>`;
    await withServer(html, async (url) => {
      const session = await BrowserSession.launch();
      try {
        await session.open(url);
        let snapshot = await session.snapshot();
        await session.click(refFor(snapshot, 'button "Bump"'));
        snapshot = await session.snapshot();
        expect(snapshot).toContain('text "1"');
        expect(session.steps).toHaveLength(1);

        await session.reset();
        snapshot = await session.snapshot();
        expect(session.steps).toHaveLength(0);
        expect(snapshot).toContain(`URL: ${url}/`);
        expect(snapshot).toContain('Diff: initial snapshot');
        expect(snapshot).toContain('text "0"');
        expect(snapshot).not.toContain('text "1"');
      } finally {
        await session.close();
      }
    });
  });
});
