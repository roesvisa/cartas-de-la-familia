// @vitest-environment jsdom
import { Profiler, act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { beforeEach, afterEach, expect, it, vi } from 'vitest';
import { PackReveal } from './PackReveal';
import { createFixture } from '../data/fixtures';
import { MOBILE_SPECIAL_QUERY } from './mobileSpecialReveal';

let host: HTMLDivElement, root: Root;
let mobile = true, reduced = false;
const cancel = vi.fn(), animate = vi.fn(() => ({ cancel }));
const renders = vi.fn();
beforeEach(() => {
  mobile = true; reduced = false;
  vi.useFakeTimers();
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === MOBILE_SPECIAL_QUERY ? mobile : reduced }));
  vi.stubGlobal('requestAnimationFrame', vi.fn((cb: FrameRequestCallback) => setTimeout(() => cb(0), 16)));
  vi.stubGlobal('cancelAnimationFrame', clearTimeout);
  HTMLElement.prototype.setPointerCapture = vi.fn();
  HTMLElement.prototype.animate = animate as unknown as HTMLElement['animate'];
  HTMLDialogElement.prototype.showModal = vi.fn(function(this: HTMLDialogElement) { this.setAttribute('open', ''); });
  HTMLDialogElement.prototype.close = vi.fn(function(this: HTMLDialogElement) { this.removeAttribute('open'); });
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function(this: HTMLElement) {
    return (this.hasAttribute('data-mobile-special-reveal')
      ? { left: 40, top: 200, width: 310, height: 310 / .75 }
      : { left: 24, top: 280, width: 100, height: 100 / .75 }) as DOMRect;
  });
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
});
afterEach(() => { act(() => root.unmount()); host.remove(); vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.clearAllMocks(); });
function render(category = 'Especial', duplicate = false) {
  const cards = createFixture().cards.slice(0, 3).map(card => ({ card: { ...card, category, realisticImageUrl: '/photo.png', imageUrl: '/illustration-or-animal.png' }, duplicate }));
  act(() => root.render(<Profiler id="reveal" onRender={renders}><PackReveal cards={cards} available={false} onAlbum={() => {}} onHome={() => {}} onNext={() => {}} /></Profiler>));
}
function open() { act(() => host.querySelector<HTMLButtonElement>('[aria-label="Revelar carta 1"]')!.click()); }
function touch(target: HTMLElement, type: string, x: number, y = 200) {
  const event = new MouseEvent(type, { bubbles: true, clientX: x, clientY: y, button: 0 });
  Object.defineProperties(event, { pointerId: { value: 1 }, isPrimary: { value: true }, pointerType: { value: 'touch' } });
  act(() => target.dispatchEvent(event));
}
it('begins zoom and flip immediately, keeps the neutral back and separates celebration from tilt', () => {
  render(); open();
  expect(host.querySelector('dialog[open]')).not.toBeNull();
  expect(animate).toHaveBeenCalledTimes(2);
  const zoom = animate.mock.calls[0] as unknown as [Keyframe[]];
  expect(zoom[0][0].transform).toContain('scale(0.322');
  expect(host.querySelector('[data-mobile-entry] img[src*="family-card-back"]')).not.toBeNull();
  const particles = host.querySelector('[data-mobile-celebration]')!;
  expect(particles.children).toHaveLength(56);
  expect(particles.getAttribute('data-ready')).toBe('true');
  expect(host.querySelector('[data-mobile-special-reveal]')!.contains(particles)).toBe(false);
  expect(host.querySelector('dialog [data-rarity="special"]')).not.toBeNull();
  act(() => host.querySelector<HTMLButtonElement>('[aria-label="Cerrar carta y continuar"]')!.click());
  expect(cancel).toHaveBeenCalledTimes(2);
  expect(host.querySelector('dialog[open]')).toBeNull();
});
it.each([1, -1])('keeps the edge threshold and completes automatically in direction %i', direction => {
  render();
  const small = host.querySelector<HTMLButtonElement>('[aria-label="Revelar carta 1"]')!;
  touch(small, 'pointerdown', 100);
  touch(small, 'pointermove', 100 + direction * 42.5);
  expect(host.querySelector('dialog[open]')).toBeNull();
  touch(small, 'pointermove', 100 + direction * 43);
  expect(host.querySelector('dialog[open]')).not.toBeNull();
  const turn = animate.mock.calls[1] as unknown as [Keyframe[]];
  expect(turn[0][0].transform).toBe(`rotateY(${-direction * 90}deg)`);
});
it.each([320, 360, 390, 430])('keeps continuous touch rotation and effects efficient at viewport width %i', (width) => {
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: width });
  render(); open();
  const large = host.querySelector<HTMLElement>('[data-mobile-special-reveal]')!;
  const spark = host.querySelector('[data-mobile-spark]');
  const renderCount = renders.mock.calls.length;
  touch(large, 'pointerdown', 100);
  vi.mocked(requestAnimationFrame).mockClear();
  for (let i = 1; i <= 12; i++) touch(large, 'pointermove', 100 + i * 12, 200 + i);
  expect(requestAnimationFrame).toHaveBeenCalledTimes(1);
  act(() => vi.advanceTimersByTime(16));
  expect(parseFloat(large.style.getPropertyValue('--turn'))).toBeGreaterThan(30);
  expect(parseFloat(large.style.getPropertyValue('--turn'))).toBeGreaterThan(150);
  touch(large, 'pointermove', -100, 170);
  act(() => vi.advanceTimersByTime(16));
  expect(parseFloat(large.style.getPropertyValue('--turn'))).toBeLessThan(-30);
  expect(host.querySelector('[data-mobile-spark]')).toBe(spark);
  expect(renders).toHaveBeenCalledTimes(renderCount);
  touch(large, 'pointerup', -100);
  act(() => large.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 })));
  expect(parseFloat(large.style.getPropertyValue('--turn'))).toBe(-180);
  expect(host.querySelector('dialog[open]')).not.toBeNull();
});
it.each([1, -1])('preserves direction when a fast swipe crosses the edge in one event: %i', direction => {
  render();
  const small = host.querySelector<HTMLButtonElement>('[aria-label="Revelar carta 1"]')!;
  touch(small, 'pointerdown', 100);
  touch(small, 'pointermove', 100 + direction * 90);
  const turn = animate.mock.calls[1] as unknown as [Keyframe[]];
  expect(turn[0][0].transform).toBe(`rotateY(${-direction * 180}deg)`);
});
it.each(['Común', 'Rara', 'Especial'])('preserves original timing outside mobile Specials: %s', category => {
  if (category === 'Especial') mobile = false;
  render(category); open();
  expect(host.querySelector('dialog[open]')).toBeNull();
  act(() => vi.advanceTimersByTime(220));
  expect(host.querySelector('dialog[open]')).not.toBeNull();
  expect(animate).not.toHaveBeenCalled();
  expect(host.querySelector('[data-mobile-special-reveal]')).toBeNull();
  if (category === 'Especial') expect(host.querySelector('[data-special-sparkles]')!.children).toHaveLength(290);
});
it('celebrates repeated Specials once, but does not replay on reopening', () => {
  render('Especial', true); open();
  expect(host.querySelector('[data-mobile-celebration]')).not.toBeNull();
  expect(host.querySelector('dialog')!.textContent).not.toContain('Nueva');
  act(() => host.querySelector<HTMLButtonElement>('[aria-label="Cerrar carta y continuar"]')!.click());
  act(() => host.querySelector<HTMLButtonElement>('[aria-label^="Ver "]')!.click());
  expect(host.querySelector('dialog[open]')).not.toBeNull();
  expect(host.querySelector('[data-mobile-celebration]')).toBeNull();
});
it('respects reduced motion and cancellation via Escape', () => {
  reduced = true; render(); open();
  expect(animate).not.toHaveBeenCalled();
  act(() => host.querySelector('dialog')!.dispatchEvent(new Event('cancel')));
  expect(host.querySelector('dialog[open]')).toBeNull();
});

it.each(['Común', 'Rara', 'Especial'])('shows the collection reverse for %s after the mobile entrance', category => {
  render(category); open();
  act(() => vi.advanceTimersByTime(221));
  const card = host.querySelector('[aria-label="Cerrar carta y continuar"]')!;
  expect(card.querySelector('img[src="/photo.png"]')).not.toBeNull();
  if (category === 'Común') {
    expect(card.querySelector('img[src*="family-card-back"]')).not.toBeNull();
    expect(card.querySelector('img[src="/illustration-or-animal.png"]')).toBeNull();
  } else {
    expect(card.querySelector('img[src*="family-card-back"]')).toBeNull();
    expect(card.querySelector('img[src="/illustration-or-animal.png"]')).not.toBeNull();
  }
});
