// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { createFixture } from '../data/fixtures';
import type { Trade } from '../domain/models';
import { App } from './App';

const rpc = vi.fn();
vi.mock('../data/supabaseClient', () => ({ supabase: { rpc: (...args: unknown[]) => rpc(...args) } }));

it('avisa en Inicio cuando aceptan una propuesta y abre la colección tras verla', async () => {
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
  let seen = false;
  rpc.mockImplementation(async (name: string) => {
    if (name === 'ack_trade_mvp_acceptance') seen = true;
    return { error: null, data: name === 'list_trades' ? [{ ...trade, fromSeenAt: seen ? new Date().toISOString() : null }] : {} };
  });
  const repository = { load: async () => data, open: vi.fn() };
  const el = document.createElement('div'); document.body.append(el);
  const root = createRoot(el);
  try {
    await act(async () => root.render(<App repository={repository} authenticated />));
    expect(el.textContent).toContain('¡Intercambio aceptado!');
    expect(el.textContent).toContain(received.title);
    const button = [...el.querySelectorAll('button')].find(b => b.textContent?.includes('Ver mi colección'));
    expect(button).toBeTruthy();
    await act(async () => { button!.click(); });
    expect(rpc).toHaveBeenCalledWith('ack_trade_mvp_acceptance', { tid: trade.id });
    expect(location.hash).toBe('#/coleccion');
  } finally { await act(async () => root.unmount()); el.remove(); }
});
