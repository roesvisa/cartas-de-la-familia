// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { beforeEach, expect, it, vi } from 'vitest';
import { createFixture } from '../data/fixtures';
import { TradeMvpView, tradeChoices } from './TradeMvpView';
import type { Trade } from '../domain/models';

const rpc = vi.fn();
vi.mock('../data/supabaseClient', () => ({ supabase: { rpc: (...args: unknown[]) => rpc(...args) } }));
vi.mock('./useMemberPresence', () => ({ notifyMetricsChanged: vi.fn(), useMetricsUpdates: vi.fn() }));

beforeEach(() => rpc.mockReset());

it('separa la carta ofrecida sin reciprocidad de una coincidencia real', () => {
  const cards = createFixture().cards;
  const partner = { id: 'other', name: 'Otra persona', initials: 'OP', duplicates: [{ cardId: cards[1].id, spare: 1 }], needs: [] };
  const result = tradeChoices(cards[1], [partner], cards, { [cards[0].id]: 2 }, [cards[1].id]);
  expect(result.available).toBe(true);
  expect(result.matches).toHaveLength(0);
});

it('avisa al remitente que recibió una carta y conserva el aviso hasta marcarlo visto', async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  const data = createFixture();
  const cards = data.cards.slice(0, 2);
  let seen = false;
  const trade: Trade = {
    id: 'accepted-trade', collectionId: 'familia-2026', fromUser: data.user,
    toUser: { id: 'other', name: 'Otra persona', initials: 'OP' },
    offeredCards: [cards[0].id], requestedCards: [cards[1].id],
    offeredPoints: 1, requestedPoints: 1, status: 'accepted',
    createdAt: new Date().toISOString(), fromSeenAt: null,
  };
  rpc.mockImplementation(async (name: string) => {
    if (name === 'ack_trade_mvp_acceptance') seen = true;
    return { error: null, data: name === 'trade_mvp_state' ? { enabled: true, watchIds: [], availableCardIds: [] }
      : name === 'trade_partners' ? [] : name === 'list_trades' ? [{ ...trade, fromSeenAt: seen ? new Date().toISOString() : null }] : { seenAt: new Date().toISOString() } };
  });
  const el = document.createElement('div'); document.body.append(el);
  const root = createRoot(el);
  try {
    await act(async () => root.render(<TradeMvpView collectionId="familia-2026" currentUser={data.user} cards={cards} quantities={{ [cards[0].id]: 1, [cards[1].id]: 1 }} authenticated onChanged={vi.fn()} />));
    expect(el.textContent).toContain('¡Intercambio aceptado!');
    expect(el.textContent).toContain(cards[1].title);
    const button = [...el.querySelectorAll('button')].find(b => b.textContent === 'Entendido');
    expect(button).toBeTruthy();
    await act(async () => { button!.click(); });
    expect(rpc).toHaveBeenCalledWith('ack_trade_mvp_acceptance', { tid: trade.id });
    expect(el.textContent).not.toContain('¡Intercambio aceptado!');
  } finally { await act(async () => root.unmount()); el.remove(); }
});

it('recorre carta, persona y propuesta sin mostrar el arte de la carta desconocida', async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  const data = createFixture();
  const cards = data.cards.slice(0, 2);
  const partner = { id: 'other', name: 'Otra persona', initials: 'OP', duplicates: [{ cardId: cards[1].id, spare: 1 }], needs: [cards[0].id] };
  const state = { enabled: true, watchIds: [], availableCardIds: [cards[1].id] };
  rpc.mockImplementation(async (name: string) => ({ error: null, data: name === 'trade_mvp_state' ? state : name === 'trade_partners' ? [partner] : name === 'list_trades' ? [] : { id: 'trade' } }));
  const el = document.createElement('div'); document.body.append(el);
  const root = createRoot(el);
  const click = async (label: string) => {
    const button = [...el.querySelectorAll('button')].find(b => b.getAttribute('aria-label') === label || b.textContent?.includes(label));
    expect(button, label).toBeTruthy();
    await act(async () => { (button as HTMLButtonElement).click(); });
  };
  try {
    await act(async () => root.render(<TradeMvpView collectionId="familia-2026" currentUser={data.user} cards={cards} quantities={{ [cards[0].id]: 2 }} authenticated onChanged={vi.fn()} />));
    expect(el.textContent).toContain('Puedes intercambiar ahora');
    await click(`Ver intercambios para ${cards[1].title}`);
    expect(el.textContent).toContain('¿Con quién quieres intercambiar?');
    expect(el.querySelector(`img[src="${cards[1].imageUrl}"]`)).toBeNull();
    await click('Otra persona');
    await click(cards[0].title);
    expect(el.textContent).toContain('La propuesta vence en 48 horas');
    await click('Enviar propuesta');
    expect(rpc).toHaveBeenCalledWith('create_trade', { cid: 'familia-2026', to_uid: 'other', offered: [cards[0].id], requested: [cards[1].id] });
  } finally { await act(async () => root.unmount()); el.remove(); }
});
