// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { createFixture } from '../data/fixtures';
import { App } from './App';

let root: Root;
let host: HTMLDivElement;
const repository = {
  load: async () => createFixture(),
  open: async () => { throw new Error('Unexpected pack opening'); },
};
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  history.replaceState(null, '', '/');
});
async function visit(hash: string, signed = true) {
  history.replaceState(null, '', '/cartas-de-la-familia/?demo=normal' + hash);
  await act(async () => root.render(<App authenticated={signed} repository={repository}/>));
}
const active = () => host.querySelector('nav [aria-current="page"]')?.textContent;

it.each([['#/inicio','Inicio'], ['#/coleccion','Colección'], ['#/ranking','Ranking']])(
  'restores %s on initial load', async (hash, label) => {
    await visit(hash);
    expect(active()).toBe(label);
    expect(location.hash).toBe(hash);
  },
);
it('preserves the Pages base and query, and avoids duplicate history entries', async () => {
  await visit('');
  expect(location.hash).toBe('#/inicio');
  const length = history.length;
  const collection = host.querySelectorAll('nav button')[1] as HTMLButtonElement;
  await act(async () => collection.click());
  await act(async () => collection.click());
  expect(location.href).toMatch(/\/cartas-de-la-familia\/\?demo=normal#\/coleccion$/);
  expect(history.length).toBe(length + 1);
  for (const step of ['back','forward'] as const) {
    await act(async () => {
      const changed = new Promise(resolve => window.addEventListener('hashchange', resolve, {once:true}));
      history[step]();
      await changed;
    });
    expect(active()).toBe(step === 'back' ? 'Inicio' : 'Colección');
  }
});
it('preserves a private destination until sign-in', async () => {
  await visit('#/ranking', false);
  expect(active()).toBeUndefined();
  expect(location.hash).toBe('#/ranking');
});
it.each(['#type=invite','#type=recovery'])('leaves auth fragment %s untouched', async hash => {
  await visit(hash);
  expect(location.hash).toBe(hash);
});
it('normalizes invalid section links to home', async () => {
  await visit('#/unknown');
  expect(location.hash).toBe('#/inicio');
  expect(active()).toBe('Inicio');
});

it('links welcome and login and preserves the requested tab', async () => {
  await visit('#/coleccion', false);
  await act(async () => host.querySelector('button')!.click());
  expect(location.hash).toBe('#/login');
  expect(history.state.destination).toBe('#/coleccion');
  expect(host.querySelector('form')).toBeTruthy();
  await act(async () => host.querySelector('button')!.click());
  expect(location.hash).toBe('#/ingresar');
  expect(host.querySelector('form')).toBeNull();
});
it.each(['', '#/ingresar', '#/login'])('opens the correct public screen for %s', async hash => {
  await visit(hash, false);
  expect(location.hash).toBe(hash || '#/ingresar');
  expect(Boolean(host.querySelector('form'))).toBe(hash === '#/login');
});
it('keeps an active session on private screens', async () => {
  await visit('#/login');
  expect(active()).toBe('Inicio');
});
