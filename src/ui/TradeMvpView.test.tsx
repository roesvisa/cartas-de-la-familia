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

it('avisa al remitente, revela la carta con Continuar y marca visto el intercambio', async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  const data = createFixture();
  const cards = data.cards.slice(0, 2);
  let seen = false;
  const trade: Trade = {
    id: 'accepted-trade', collectionId: 'familia-2026', fromUser: data.user,
    toUser: { id: 'other', name: 'Sofía Morales', initials: 'SM' },
    offeredCards: [cards[0].id], requestedCards: [cards[1].id],
    offeredPoints: 1, requestedPoints: 1, status: 'accepted',
    createdAt: new Date().toISOString(), fromSeenAt: null,
  };
  rpc.mockImplementation(async (name: string) => {
    if (name === 'ack_trade_mvp_acceptance') seen = true;
    return {
      error: null,
      data: name === 'trade_mvp_state'
        ? { enabled: true, watchIds: [], availableCardIds: [] }
        : name === 'trade_partners'
          ? []
          : name === 'list_trades'
            ? [{ ...trade, fromSeenAt: seen ? new Date().toISOString() : null }]
            : { seenAt: new Date().toISOString() },
    };
  });
  const el = document.createElement('div');
  document.body.append(el);
  const root = createRoot(el);
  try {
    vi.useFakeTimers();
    await act(async () => root.render(
      <TradeMvpView collectionId="familia-2026" currentUser={data.user} cards={cards} quantities={{ [cards[0].id]: 1, [cards[1].id]: 1 }} authenticated onChanged={vi.fn()} />,
    ));
    expect(el.textContent).toContain('¡Intercambio aceptado!');
    expect(el.textContent).not.toContain(cards[1].title);
    const openBanner = [...el.querySelectorAll('button')].find(b => b.textContent?.includes('Revelar'));
    expect(openBanner).toBeTruthy();
    await act(async () => { openBanner!.click(); });
    expect(el.textContent).toContain('¡Cambio en curso!');
    const skipBtn = [...el.querySelectorAll('button')].find(b => b.textContent === 'Saltar animación');
    expect(skipBtn).toBeTruthy();
    await act(async () => { skipBtn!.click(); });
    expect(el.textContent).toContain('Toca para voltear');
    expect([...el.querySelectorAll('button')].find(b => b.textContent === 'Continuar')).toBeUndefined();
    const flipBtn = [...el.querySelectorAll('button')].find(b => b.getAttribute('aria-label') === 'Voltear la carta recibida');
    expect(flipBtn).toBeTruthy();
    await act(async () => { flipBtn!.click(); });
    await act(async () => { vi.advanceTimersByTime(900); });
    expect(el.textContent).toContain('¡Intercambio completado!');
    expect(el.textContent).toContain('Ya está guardada en tu álbum · Desliza para girarla');
    const continueBtn = [...el.querySelectorAll('button')].find(b => b.textContent === 'Continuar');
    expect(continueBtn).toBeTruthy();
    await act(async () => { continueBtn!.click(); });
    expect(rpc).toHaveBeenCalledWith('ack_trade_mvp_acceptance', { tid: trade.id });
    expect(el.textContent).not.toContain('¡Intercambio aceptado!');
  } finally {
    vi.useRealTimers();
    await act(async () => root.unmount());
    el.remove();
  }
});

it('abre la mesa en un solo paso, oculta el arte desconocido y envía la propuesta', async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  const data = createFixture();
  const cards = data.cards.slice(0, 2);
  const partner = { id: 'other', name: 'Sofía Morales', initials: 'SM', duplicates: [{ cardId: cards[1].id, spare: 1 }], needs: [cards[0].id] };
  const state = { enabled: true, watchIds: [], availableCardIds: [cards[1].id] };
  rpc.mockImplementation(async (name: string) => ({
    error: null,
    data: name === 'trade_mvp_state' ? state : name === 'trade_partners' ? [partner] : name === 'list_trades' ? [] : { id: 'trade' },
  }));
  const el = document.createElement('div');
  document.body.append(el);
  const root = createRoot(el);
  const click = async (label: string) => {
    const button = [...el.querySelectorAll('button')].find(b => b.getAttribute('aria-label') === label || b.textContent?.includes(label));
    expect(button, label).toBeTruthy();
    await act(async () => { (button as HTMLButtonElement).click(); });
  };
  try {
    await act(async () => root.render(
      <TradeMvpView collectionId="familia-2026" currentUser={data.user} cards={cards} quantities={{ [cards[0].id]: 2 }} authenticated onChanged={vi.fn()} />,
    ));
    expect(el.textContent).toContain('Elige la carta que te falta');
    expect(el.querySelector(`img[src="${cards[1].imageUrl}"]`)).toBeNull();
    await click(`Ver intercambios para ${cards[1].title}`);
    expect(el.textContent).toContain('Mesa de intercambio');
    expect(el.textContent).toContain('Única coincidencia');
    expect(el.textContent).toContain('1 que le falta a Sofía');
    expect(el.textContent).toContain('Ninguno tiene la carta que recibe');
    expect(el.querySelector(`img[src="${cards[1].imageUrl}"]`)).toBeNull();
    await click('Proponer cambio a Sofía');
    expect(rpc).toHaveBeenCalledWith('create_trade', { cid: 'familia-2026', to_uid: 'other', offered: [cards[0].id], requested: [cards[1].id] });
  } finally {
    await act(async () => root.unmount());
    el.remove();
  }
});

it('bloquea en UI el envío de una propuesta idéntica ya pendiente y permite explorar Personas', async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  const data = createFixture();
  const cards = data.cards.slice(0, 2);
  const partner = { id: 'other', name: 'Sofía Morales', initials: 'SM', duplicates: [{ cardId: cards[1].id, spare: 1 }], needs: [cards[0].id] };
  const pending: Trade = {
    id: 'p1', collectionId: 'familia-2026', fromUser: data.user,
    toUser: { id: 'other', name: 'Sofía Morales', initials: 'SM' },
    offeredCards: [cards[0].id], requestedCards: [cards[1].id],
    offeredPoints: 1, requestedPoints: 1, status: 'pending',
    createdAt: new Date().toISOString(),
  };
  rpc.mockImplementation(async (name: string) => ({
    error: null,
    data: name === 'trade_mvp_state'
      ? { enabled: true, watchIds: [], availableCardIds: [cards[1].id] }
      : name === 'trade_partners'
        ? [partner]
        : name === 'list_trades'
          ? [pending]
          : {},
  }));
  const el = document.createElement('div');
  document.body.append(el);
  const root = createRoot(el);
  try {
    await act(async () => root.render(
      <TradeMvpView collectionId="familia-2026" currentUser={data.user} cards={cards} quantities={{ [cards[0].id]: 2 }} authenticated onChanged={vi.fn()} />,
    ));
    const peopleTab = [...el.querySelectorAll('button[role="tab"]')].find(b => b.textContent === 'Personas');
    expect(peopleTab).toBeTruthy();
    await act(async () => { (peopleTab as HTMLButtonElement).click(); });
    expect(el.textContent).toContain('Sofía Morales');
    expect(el.textContent).toContain('1 cambio · puedes darle 1');
    const proposeBtn = [...el.querySelectorAll('button')].find(b => b.getAttribute('aria-label') === 'Proponer cambio con Sofía Morales');
    expect(proposeBtn).toBeTruthy();
    await act(async () => { (proposeBtn as HTMLButtonElement).click(); });
    expect(el.textContent).toContain('Enviada');
    expect(el.textContent).toContain('Ya propuesta');
    const sendBtn = [...el.querySelectorAll('button')].find(b => b.textContent === 'Propuesta ya enviada') as HTMLButtonElement | undefined;
    expect(sendBtn).toBeTruthy();
    expect(sendBtn!.disabled).toBe(true);
    expect(rpc).not.toHaveBeenCalledWith('create_trade', expect.anything());
  } finally {
    await act(async () => root.unmount());
    el.remove();
  }
});

it('agrupa propuestas recibidas por la misma carta solicitada como Opción A y Opción B', async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  const data = createFixture();
  const cards = data.cards.slice(0, 3);
  const incomingOffers: Trade[] = [
    {
      id: 'in-a', collectionId: 'familia-2026',
      fromUser: { id: 'p1', name: 'Sofía Morales', initials: 'SM' },
      toUser: data.user,
      offeredCards: [cards[1].id], requestedCards: [cards[0].id],
      offeredPoints: 1, requestedPoints: 1, status: 'pending',
      createdAt: new Date().toISOString(),
    },
    {
      id: 'in-b', collectionId: 'familia-2026',
      fromUser: { id: 'p2', name: 'Mateo Herrera', initials: 'MH' },
      toUser: data.user,
      offeredCards: [cards[2].id], requestedCards: [cards[0].id],
      offeredPoints: 1, requestedPoints: 1, status: 'pending',
      createdAt: new Date().toISOString(),
    },
  ];
  rpc.mockImplementation(async (name: string) => ({
    error: null,
    data: name === 'trade_mvp_state'
      ? { enabled: true, watchIds: [], availableCardIds: [] }
      : name === 'trade_partners'
        ? []
        : name === 'list_trades'
          ? incomingOffers
          : {},
  }));
  const el = document.createElement('div');
  document.body.append(el);
  const root = createRoot(el);
  try {
    await act(async () => root.render(
      <TradeMvpView collectionId="familia-2026" currentUser={data.user} cards={cards} quantities={{ [cards[0].id]: 2 }} authenticated onChanged={vi.fn()} />,
    ));
    const reqTab = [...el.querySelectorAll('button[role="tab"]')].find(b => b.textContent?.includes('Propuestas'));
    expect(reqTab).toBeTruthy();
    await act(async () => { (reqTab as HTMLButtonElement).click(); });
    expect(el.textContent).toContain('Te piden');
    expect(el.textContent).toContain('2 ofertas · 2 personas');
    expect(el.textContent).toContain('Opción A');
    expect(el.textContent).toContain('Opción B');
    expect(el.querySelector(`img[src="${cards[1].imageUrl}"]`)).toBeNull();
    expect(el.querySelector(`img[src="${cards[2].imageUrl}"]`)).toBeNull();
  } finally {
    await act(async () => root.unmount());
    el.remove();
  }
});

it('no abre la animación de revelación si el servidor cancela la propuesta por copia o carta no disponible', async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  const data = createFixture();
  const cards = data.cards.slice(0, 2);
  const incomingOffer: Trade = {
    id: 'in-cancel', collectionId: 'familia-2026',
    fromUser: { id: 'p1', name: 'Sofía Morales', initials: 'SM' },
    toUser: data.user,
    offeredCards: [cards[1].id], requestedCards: [cards[0].id],
    offeredPoints: 1, requestedPoints: 1, status: 'pending',
    createdAt: new Date().toISOString(),
  };
  rpc.mockImplementation(async (name: string) => ({
    error: null,
    data: name === 'respond_trade'
      ? { status: 'cancelled', reason: 'unavailable' }
      : name === 'trade_mvp_state'
        ? { enabled: true, watchIds: [], availableCardIds: [] }
        : name === 'trade_partners'
          ? []
          : name === 'list_trades'
            ? [incomingOffer]
            : {},
  }));
  const el = document.createElement('div');
  document.body.append(el);
  const root = createRoot(el);
  try {
    await act(async () => root.render(
      <TradeMvpView collectionId="familia-2026" currentUser={data.user} cards={cards} quantities={{ [cards[0].id]: 2, [cards[1].id]: 1 }} authenticated onChanged={vi.fn()} />,
    ));
    const reqTab = [...el.querySelectorAll('button[role="tab"]')].find(b => b.textContent?.includes('Propuestas'));
    await act(async () => { (reqTab as HTMLButtonElement).click(); });
    const acceptBtn = [...el.querySelectorAll('button')].find(b => b.textContent?.includes('Aceptar y revelar'));
    expect(acceptBtn).toBeTruthy();
    await act(async () => { (acceptBtn as HTMLButtonElement).click(); });
    expect(el.textContent).not.toContain('¡Cambio en curso!');
    expect(el.textContent).not.toContain('Toca para voltear');
    expect(el.textContent).toContain('No se completó el intercambio');
  } finally {
    await act(async () => root.unmount());
    el.remove();
  }
});

it('muestra máximo 4 círculos sobre la carta y usa +4 cuando hay más de 4 personas', async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  const data = createFixture();
  const cards = data.cards.slice(0, 2);
  const partners = Array.from({ length: 6 }, (_, i) => ({
    id: `p${i + 1}`,
    name: `Persona ${i + 1}`,
    initials: `P${i + 1}`,
    duplicates: [{ cardId: cards[1].id, spare: 1 }],
    needs: [cards[0].id],
  }));
  rpc.mockImplementation(async (name: string) => ({
    error: null,
    data: name === 'trade_mvp_state'
      ? { enabled: true, watchIds: [], availableCardIds: [cards[1].id] }
      : name === 'trade_partners'
        ? partners
        : [],
  }));
  const el = document.createElement('div');
  document.body.append(el);
  const root = createRoot(el);
  try {
    await act(async () => root.render(
      <TradeMvpView collectionId="familia-2026" currentUser={data.user} cards={cards} quantities={{ [cards[0].id]: 2 }} authenticated onChanged={vi.fn()} />,
    ));
    expect(el.textContent).toContain('P1');
    expect(el.textContent).toContain('P2');
    expect(el.textContent).toContain('P3');
    expect(el.textContent).toContain('+4');
    expect(el.textContent).not.toContain('P4');
  } finally {
    await act(async () => root.unmount());
    el.remove();
  }
});
