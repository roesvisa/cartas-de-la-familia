import { useRef, type PointerEvent } from 'react';

/** A drag that begins on dialog content must never dismiss it on release. */
export function useDialogBackdrop(onClose: () => void) {
  const outsidePointer = useRef<number | null>(null);
  function outside(event: PointerEvent<HTMLDialogElement>) {
    if (event.target !== event.currentTarget) return false;
    const rect = event.currentTarget.getBoundingClientRect();
    return event.clientX < rect.left || event.clientX > rect.right ||
      event.clientY < rect.top || event.clientY > rect.bottom;
  }
  return {
    onPointerDown(event: PointerEvent<HTMLDialogElement>) {
      outsidePointer.current = event.isPrimary && event.button === 0 && outside(event) ? event.pointerId : null;
    },
    onPointerUp(event: PointerEvent<HTMLDialogElement>) {
      const dismiss = outsidePointer.current === event.pointerId && outside(event);
      outsidePointer.current = null;
      if (dismiss) onClose();
    },
    onPointerCancel() { outsidePointer.current = null; },
  };
}
