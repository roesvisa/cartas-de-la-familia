// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { createFixture } from '../data/fixtures';
import type { Trade } from '../domain/models';
import { App } from './App';

const rpc = vi.fn();
vi.mock('../data/supabaseClient', () => ({ supabase: { rpc: (...args: unknown[]) => rpc(...args) } }));

it('mantiene Inicio limpio y enciende el indicador del navbar cuando aceptan una propuesta', async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  history.replaceState(null, '', '#/inicio');
  const data = createFixture();
  data.tradesAccess = true;
  const received = data.cards[1];
  const trade: Trade = {
    id: 'accepted-trade', collectionId: data.collection.id, fromUser: data.user,
    toUser: { id: 'other', name: 'Otra persona', initials: 'OP' },
    offeredCards: [data.cards[0].id], requestedCards: [received.id],
    offeredPoints: 1, requestedPoints: 1, status: 'accepted',
    createdAt: new Date().toISOString(), fromSeenAt: null,
  };
  rpc.mockImplementation(async (name: string) => ({
    error: null,
    data: name === 'list_trades' ? [trade] : name === 'trade_mvp_state' ? { enabled: true, watchIds: [], availableCardIds: [] } : [],
  }));
  const repository = { load: async () => data, open: vi.fn() };
  const el = document.createElement('div');
  document.body.append(el);
  const root = createRoot(el);
  try {
    await act(async () => root.render(<App repository={repository} authenticated />));
    expect(el.textContent).not.toContain('¡Intercambio aceptado!');
    expect(el.querySelector('[aria-label="1 pendientes"]')).toBeTruthy();
    const tradesNav = [...el.querySelectorAll('nav button')].find(b => b.textContent?.includes('Intercambios'));
    expect(tradesNav).toBeTruthy();
    await act(async () => { (tradesNav as HTMLButtonElement).click(); });
    expect(location.hash).toBe('#/intercambios');
    const banner = [...el.querySelectorAll('button')].find(b => b.textContent?.includes('¡Intercambio aceptado!'));
    expect(banner).toBeTruthy();
    expect(banner!.textContent).toContain('Revelar');
    expect(banner!.textContent).not.toContain(received.title);
  } finally {
    await act(async () => root.unmount());
    el.remove();
  }
});
