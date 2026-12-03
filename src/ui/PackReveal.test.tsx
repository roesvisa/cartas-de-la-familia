// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { PackReveal } from "./PackReveal";
import { createFixture } from "../data/fixtures";
import s from "./App.module.css";
it.each([true, false])("usa la acción principal correcta con sobres disponibles=%s", (available) => {
  Object.assign(globalThis, {IS_REACT_ACT_ENVIRONMENT: true});
  vi.useFakeTimers();
  HTMLDialogElement.prototype.showModal = vi.fn();
  HTMLDialogElement.prototype.close = vi.fn();
  const container = document.createElement('div');
  const root = createRoot(container);
  const onCollection = vi.fn();
  const onHome = vi.fn();
  try {
    act(() => root.render(<PackReveal cards={createFixture().cards.slice(0,3).map((card, i) => ({card: {...card, imageUrl: `/ilustracion-${i}.png`, realisticImageUrl: `/realista-${i}.png`}, duplicate:false}))} available={available} onAlbum={onCollection} onHome={onHome} onNext={() => {}} />));
    for (let i=1;i<=3;i++) {
      act(() => container.querySelector<HTMLButtonElement>(`[aria-label="Revelar carta ${i}"]`)!.click());
      act(() => vi.runAllTimers());
      expect(container.querySelector('dialog img')?.getAttribute('src')).toBe(`/realista-${i - 1}.png`);
      act(() => container.querySelector<HTMLButtonElement>('[aria-label="Cerrar carta y continuar"]')!.click());
    }
    const collection = [...container.querySelectorAll('button')].find(b => b.textContent === 'Ver mi colección')!;
    expect(collection.classList.contains(s.cta)).toBe(!available);
    expect(container.textContent?.includes('Abrir siguiente sobre')).toBe(available);
    act(() => collection.click());
    expect(onCollection).toHaveBeenCalledTimes(1);
    const home = [...container.querySelectorAll('button')].find(b => b.textContent === 'Ir al Home');
    expect(Boolean(home)).toBe(!available);
    if (home) {
      expect(home.classList.contains(s.textButton)).toBe(true);
      act(() => home.click());
      expect(onHome).toHaveBeenCalledTimes(1);
    }
  } finally {
    act(() => root.unmount());
    vi.useRealTimers();
    vi.restoreAllMocks();
  }
});

it("muestra tag Nueva sin textos inferiores, brillo en nuevas y lluvia de brillos solo en nueva Especial", () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  vi.useFakeTimers();
  HTMLDialogElement.prototype.showModal = vi.fn();
  HTMLDialogElement.prototype.close = vi.fn();
  const container = document.createElement("div");
  const root = createRoot(container);
  const base = createFixture().cards;
  const pack = [
    { card: { ...base[0], category: "Común", realisticImageUrl: "/r1.png" }, duplicate: false },
    { card: { ...base[1], category: "Especial", realisticImageUrl: "/r2.png", imageUrl: "/i2.png" }, duplicate: true },
    { card: { ...base[2], category: "Especial", realisticImageUrl: "/r3.png", imageUrl: "/i3.png" }, duplicate: false },
  ];
  try {
    act(() => root.render(<PackReveal cards={pack} available={false} onAlbum={() => {}} onHome={() => {}} onNext={() => {}} />));
    // 1. Nueva Común: tiene tag Nueva y brillo, sin lluvia especial ni textos antiguos
    act(() => container.querySelector<HTMLButtonElement>('[aria-label="Revelar carta 1"]')!.click());
    act(() => vi.runAllTimers());
    expect(container.querySelector("dialog")!.textContent).toBe("Nueva");
    expect(container.querySelector('[data-new-reveal="true"]')).not.toBeNull();
    expect(container.querySelector('[data-special-sparkles="true"]')).toBeNull();
    expect(container.textContent).not.toContain("Toca para continuar");
    expect(container.textContent).not.toContain("Repetida");
    act(() => container.querySelector<HTMLButtonElement>('[aria-label="Cerrar carta y continuar"]')!.click());

    // 2. Repetida Especial: sin tag Nueva, sin brillo de nueva y sin lluvia de brillos
    act(() => container.querySelector<HTMLButtonElement>('[aria-label="Revelar carta 2"]')!.click());
    act(() => vi.runAllTimers());
    expect(container.querySelector("dialog")!.textContent).toBe("");
    expect(container.querySelector("dialog img")?.getAttribute("src")).toBe("/i2.png");
    expect(container.querySelector('[data-new-reveal="true"]')).toBeNull();
    expect(container.querySelector('[data-special-sparkles="true"]')).toBeNull();
    act(() => container.querySelector<HTMLButtonElement>('[aria-label="Cerrar carta y continuar"]')!.click());

    // 3. Nueva Especial: tag Nueva + brillo + lluvia de brillos cayendo
    act(() => container.querySelector<HTMLButtonElement>('[aria-label="Revelar carta 3"]')!.click());
    act(() => vi.runAllTimers());
    expect(container.querySelector("dialog")!.textContent).toBe("Nueva");
    expect(container.querySelector('[data-new-reveal="true"]')).not.toBeNull();
    expect(container.querySelector('[data-special-sparkles="true"]')).not.toBeNull();
    expect(container.querySelector("dialog img")?.getAttribute("src")).toBe("/i3.png");
    expect(container.querySelectorAll('[data-special-sparkles="true"] svg').length).toBeGreaterThan(20);
  } finally {
    act(() => root.unmount());
    vi.useRealTimers();
    vi.restoreAllMocks();
  }
});
