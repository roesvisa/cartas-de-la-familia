// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it } from 'vitest';
import DailyOpeningsChart from './DailyOpeningsChart';

it('shows dates and counts on the day column even when its count is zero', () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  try {
    act(() => root.render(<DailyOpeningsChart days={[
      { day: '2026-12-24', packs: 0 }, { day: '2026-12-25', packs: 3 },
    ]} />));
    const [empty, busy] = host.querySelectorAll('button');
    const hover = new MouseEvent('pointerover', { bubbles: true });
    Object.defineProperty(hover, 'pointerType', { value: 'mouse' });
    act(() => { empty.dispatchEvent(hover); });
    expect(host.querySelector('time')?.dateTime).toBe('2026-12-24');
    expect(host.querySelector('time')?.textContent).toBe('jueves, 24 de diciembre de 2026');
    expect(empty.getAttribute('aria-label')).toBe('jueves, 24 de diciembre de 2026, 0 aperturas');
    expect(host.textContent).toContain('0 aperturas');
    act(() => busy.focus());
    expect(host.querySelector('time')?.dateTime).toBe('2026-12-25');
    expect(host.querySelector('time')?.textContent).toBe('viernes, 25 de diciembre de 2026');
    expect(host.textContent).toContain('3 aperturas');
  } finally {
    act(() => root.unmount());
    host.remove();
  }
});
