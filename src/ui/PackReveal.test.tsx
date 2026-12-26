// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { PackReveal } from "./PackReveal";
import { App } from "./App";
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
    act(() => root.render(<PackReveal cards={createFixture().cards.slice(0,3).map((card, i) => ({card: {...card, imageUrl: `/ilustracion-${i}.png`, realisticImageUrl: `/realista-${i}.png`, realisticThumbnailUrl: `/mini-${i}.webp`}, duplicate:false}))} available={available} onAlbum={onCollection} onHome={onHome} onNext={() => {}} />));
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

it("muestra solo el tag Nueva sin destello en nuevas, y fuegos dorados con destello detrás en toda Especial", () => {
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
    // 1. Nueva Común: tiene tag Nueva, SIN destello de nueva ni fuegos artificiales
    act(() => container.querySelector<HTMLButtonElement>('[aria-label="Revelar carta 1"]')!.click());
    act(() => vi.runAllTimers());
    expect(container.querySelector("dialog")!.textContent).toBe("Nueva");
    expect(container.querySelector('[data-new-reveal]')).toBeNull();
    expect(container.querySelector('[data-special-sparkles="true"]')).toBeNull();
    expect(container.textContent).not.toContain("Toca para continuar");
    expect(container.textContent).not.toContain("Repetida");
    act(() => container.querySelector<HTMLButtonElement>('[aria-label="Cerrar carta y continuar"]')!.click());

    // 2. Repetida Especial: sin tag Nueva, pero SÍ muestra destello y fuegos dorados detrás de la carta
    act(() => container.querySelector<HTMLButtonElement>('[aria-label="Revelar carta 2"]')!.click());
    act(() => vi.runAllTimers());
    expect(container.querySelector("dialog")!.textContent).toBe("");
    expect(container.querySelector("dialog img")?.getAttribute("src")).toBe("/r2.png");
    expect(container.querySelector('[data-new-reveal]')).toBeNull();
    const fireworks2 = container.querySelector('[data-special-sparkles="true"]');
    expect(fireworks2).not.toBeNull();
    expect(fireworks2!.nextElementSibling?.getAttribute("aria-label")).toBe("Cerrar carta y continuar");
    act(() => container.querySelector<HTMLButtonElement>('[aria-label="Cerrar carta y continuar"]')!.click());

    // 3. Nueva Especial: tag Nueva + destello y fuegos dorados detrás de la carta
    act(() => container.querySelector<HTMLButtonElement>('[aria-label="Revelar carta 3"]')!.click());
    act(() => vi.runAllTimers());
    expect(container.querySelector("dialog")!.textContent).toBe("Nueva");
    expect(container.querySelector('[data-new-reveal]')).toBeNull();
    const fireworks3 = container.querySelector('[data-special-sparkles="true"]');
    expect(fireworks3).not.toBeNull();
    expect(fireworks3!.nextElementSibling?.getAttribute("aria-label")).toBe("Cerrar carta y continuar");
    expect(container.querySelector("dialog img")?.getAttribute("src")).toBe("/r3.png");
    expect(container.querySelectorAll('[data-special-sparkles="true"] svg').length).toBe(160);
    expect(fireworks3!.children.length).toBe(290);
  } finally {
    act(() => root.unmount());
    vi.useRealTimers();
    vi.restoreAllMocks();
  }
});

it.each(["Común", "Rara", "Especial"])("gira %s por completo y conserva el ángulo sin cerrarla al soltar", (category) => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  vi.useFakeTimers();
  vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => setTimeout(() => cb(0), 16));
  vi.stubGlobal("cancelAnimationFrame", clearTimeout);
  HTMLElement.prototype.setPointerCapture = vi.fn();
  HTMLDialogElement.prototype.showModal = vi.fn();
  HTMLDialogElement.prototype.close = vi.fn();
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const base = createFixture().cards;
  const pack = [
    { card: { ...base[2], category, realisticImageUrl: "/r3.png", imageUrl: "/i3.png" }, duplicate: false },
    { card: base[0], duplicate: true },
    { card: base[1], duplicate: true },
  ];
  try {
    act(() => root.render(<PackReveal cards={pack} available={false} onAlbum={() => {}} onHome={() => {}} onNext={() => {}} />));
    act(() => container.querySelector<HTMLButtonElement>('[aria-label="Revelar carta 1"]')!.click());
    act(() => vi.runAllTimers());

    const largeBtn = container.querySelector<HTMLButtonElement>('[aria-label="Cerrar carta y continuar"]')!;
    vi.spyOn(largeBtn, "getBoundingClientRect").mockReturnValue({ width: 300 } as DOMRect);

    const fire = (type: string, x: number, y = 100) => {
      const e = new MouseEvent(type, { bubbles: true, clientX: x, clientY: y, button: 0 });
      Object.defineProperties(e, { isPrimary: { value: true }, pointerId: { value: 1 }, pointerType: { value: "touch" } });
      act(() => largeBtn.dispatchEvent(e));
      act(() => vi.advanceTimersByTime(16));
    };

    // Full-width gestures rotate continuously in both directions.
    fire("pointerdown", 150, 100);
    fire("pointermove", 400, 120);
    const rightTurn = parseFloat(largeBtn.style.getPropertyValue("--turn"));
    expect(rightTurn).toBe(300);
    expect(largeBtn.style.getPropertyValue("--rim-angle")).not.toBe("0deg");

    fire("pointermove", -100, 80);
    const leftTurn = parseFloat(largeBtn.style.getPropertyValue("--turn"));
    expect(leftTurn).toBe(-300);

    // Snap to the nearest face and keep accumulating full turns.
    fire("pointerup", -100, 80);
    act(() => largeBtn.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1 })));
    expect(largeBtn.style.getPropertyValue("--turn")).toBe("-360deg");
    for (const direction of [1, -1]) {
      const initial = parseFloat(largeBtn.style.getPropertyValue("--turn"));
      for (const [degrees, expected] of [[89, initial], [90, initial + direction * 180]] as const) {
        fire("pointerdown", 100);
        fire("pointermove", 100 + direction * degrees / 360 * 300);
        fire("pointerup", 100 + direction * degrees / 360 * 300);
        expect(parseFloat(largeBtn.style.getPropertyValue("--turn"))).toBeCloseTo(expected);
      }
    }
    const initial = parseFloat(largeBtn.style.getPropertyValue("--turn"));
    fire("pointerdown", 100);
    fire("pointermove", 700);
    fire("pointerup", 700);
    expect(parseFloat(largeBtn.style.getPropertyValue("--turn"))).toBe(initial + 720);
    if (category === 'Común') expect(largeBtn.querySelector('img[src*="family-card-back"]')).not.toBeNull();
    else {
      expect(largeBtn.querySelector('img[src="/i3.png"]')).not.toBeNull();
      expect(largeBtn.querySelector('img[src*="family-card-back"]')).toBeNull();
    }
    expect(container.querySelector('[aria-label="Cerrar carta y continuar"]')).not.toBeNull();

    // A tap without dragging closes the card
    fire("pointerdown", 150, 100);
    fire("pointerup", 150, 100);
    act(() => largeBtn.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1 })));
    expect(container.querySelector('[aria-label="Cerrar carta y continuar"]')).toBeNull();
  } finally {
    act(() => root.unmount());
    container.remove();
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  }
});

it("mantiene el destello completo un 50% más (956ms) y duplica la transición hacia las cartas (900ms)", async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  vi.useFakeTimers();
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const snap = createFixture();
  const repo = {
    load: vi.fn().mockResolvedValue(snap),
    open: vi.fn().mockResolvedValue({
      snapshot: { ...snap, packs: snap.packs.map((p, i) => (i === 0 ? { ...p, status: "opened" as const } : p)) },
      revealed: snap.cards.slice(0, 3).map((card) => ({ card, duplicate: false })),
    }),
  };
  try {
    await act(async () => {
      root.render(<App repository={repo} authenticated />);
    });
    act(() => container.querySelector<HTMLButtonElement>('[aria-label="Abrir sobre disponible 1"]')!.click());
    act(() => container.querySelector<HTMLButtonElement>('[aria-label="Abrir sobre de tres cartas"]')!.click());

    // At 850ms (previous duration), the full-screen flash is still holding in "opening"
    await act(async () => {
      vi.advanceTimersByTime(850);
    });
    expect(container.querySelector('[data-phase="opening"]')).not.toBeNull();

    // At 956ms (+50% on the full-screen plateau), transitions to "revealing"
    await act(async () => {
      vi.advanceTimersByTime(106);
    });
    expect(container.querySelector('[data-phase="revealing"]')).not.toBeNull();

    // At +450ms (old uncover duration), still fading out towards the face-down cards
    act(() => vi.advanceTimersByTime(450));
    expect(container.querySelector('[data-phase="revealing"]')).not.toBeNull();

    // At +900ms total (2x uncover duration), flash finishes and unmounts
    act(() => vi.advanceTimersByTime(450));
    expect(container.querySelector("[data-phase]")).toBeNull();
  } finally {
    act(() => root.unmount());
    container.remove();
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  }
});
