// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createFixture } from '../data/fixtures';
import { CollectionGrid } from './CollectionGrid';

const cards = createFixture().cards.map(card => ({
  ...card, category: 'Rara',
  realisticThumbnailUrl: '/front-' + card.number,
  illustratedThumbnailUrl: '/rear-' + card.number,
}));
let host: HTMLElement, root: Root;
let observer: Rows;
class Rows {
  anchors: Element[] = [];
  constructor(private callback: IntersectionObserverCallback) { observer = this; }
  observe(el: Element) { this.anchors.push(el); }
  disconnect = vi.fn();
  show(...indices: number[]) {
    const entries = this.anchors.map((target, i) => ({
      target, isIntersecting: indices.includes(i),
    }));
    act(() => this.callback(entries as IntersectionObserverEntry[], this as unknown as IntersectionObserver));
  }
}
beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('IntersectionObserver', Rows);
  host = document.createElement('main');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
function render(list = cards, counts?: Record<number, number>, filter = 'Todas') {
  act(() => root.render(<CollectionGrid key={filter} cards={list}
    quantity={card => counts ? counts[card.number] ?? 0 : 1} onOpen={vi.fn()}/>));
}
const images = (face: string) => [...host.querySelectorAll<HTMLImageElement>(`img[src^="/${face}-"]`)];
const numbers = (face: string) => images(face).map(img => Number(img.src.split('-')[1]));
const settle = () => act(() => vi.advanceTimersByTime(200));

it('counts locked rows, prioritizes visible photos and prefetches only two more rows', () => {
  render(cards, {2: 1, 7: 1, 12: 1, 13: 1, 45: 1});
  expect(images('front')).toHaveLength(0);
  observer.show(0, 1);
  expect(numbers('front')).toEqual([2, 7, 12]);
  expect(images('front').map(img => img.getAttribute('fetchpriority'))).toEqual(['high','low','low']);
  expect(images('rear')).toHaveLength(0);
  settle();
  expect(numbers('rear')).toEqual([2]);
  observer.show(14);
  settle();
  expect(numbers('rear')).toEqual([2, 45]);
});
it('cancels pending backs during fast scrolling and ignores obsolete filter callbacks', () => {
  render();
  observer.show(0);
  observer.show(1);
  settle();
  expect(numbers('rear')).toEqual([4,5,6]);
  const old = observer;
  render([cards[44]], undefined, 'Rara');
  expect(old.disconnect).toHaveBeenCalled();
  old.show(0);
  expect(images('front')).toHaveLength(0);
  observer.show(0);
  expect(numbers('front')).toEqual([45]);
  act(() => host.querySelector('button')!.focus());
  expect(images('rear')[0].getAttribute('fetchpriority')).toBe('high');
});
it('loads new visible discoveries and updates duplicates without replacing the image', () => {
  render(cards, {2: 1});
  observer.show(0);
  render(cards, {1: 1, 2: 1, 45: 1});
  observer.show(0);
  expect(numbers('front')).toEqual([1,2]);
  const photo = images('front')[0];
  render(cards, {1: 3, 2: 1, 45: 1});
  expect(images('front')[0]).toBe(photo);
  expect(photo.closest('button')?.getAttribute('aria-label')).toContain('x3');
});
