import { describe, expect, it } from 'vitest';
import { BrowserSession } from '../src/browser.js';

function refFor(snapshot: string, text: string): string {
  const line = snapshot.split('\n').find((entry) => entry.includes(text));
  if (!line) throw new Error(`No snapshot line containing ${text}:\n${snapshot}`);
  const match = line.match(/\[(e\d+)\]/);
  if (!match?.[1]) throw new Error(`No ref on line: ${line}`);
  return match[1];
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
      expect(refFor(after, 'button "Press me"')).toBe(pressRef);
      expect(secondRef).not.toBe(pressRef);
      expect(session.steps[1]?.code).toBe("await page.getByRole('button', { name: 'Press me' }).click()");
    } finally {
      await session.close();
    }
  });
});
