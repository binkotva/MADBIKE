import type { InputState } from './input-state.ts';

/** Bind contact lifetimes without owning gameplay or keyboard state. */
export function bindRideInput(
  root: HTMLElement | null,
  eventWindow: Window,
  input: InputState,
  canDrive: () => boolean,
  paint: () => void,
): void {
  root?.addEventListener('pointerdown', event => {
    if (!canDrive() || !(event.target instanceof Element)) return;
    const control = event.target.closest<HTMLButtonElement>('[data-input]');
    const direction = control?.dataset.input;
    if (!control || !direction) return;
    event.preventDefault();
    input.pointerDown(event.pointerId, `Arrow${direction[0].toUpperCase()}${direction.slice(1)}`, event.timeStamp);
    try {
      if (!control.hasPointerCapture(event.pointerId)) {
        control.setPointerCapture(event.pointerId);
      }
    } catch {
      // Capture can fail when a contact ends during dispatch; window release still clears it.
    }
    paint();
  });
  const suppressNativeGesture = (event: Event) => {
    if (event.target instanceof Element && event.target.closest('[data-input]')) {
      event.preventDefault();
    }
  };
  root?.addEventListener('touchstart', suppressNativeGesture, { passive: false });
  root?.addEventListener('contextmenu', suppressNativeGesture);
  root?.addEventListener('selectstart', suppressNativeGesture);
  root?.addEventListener('dragstart', suppressNativeGesture);

  const release = (event: PointerEvent) => {
    input.pointerEnd(event.pointerId, event.timeStamp);
    paint();
  };
  eventWindow.addEventListener('pointerup', release, { capture: true });
  eventWindow.addEventListener('pointercancel', release, { capture: true });
  root?.addEventListener('lostpointercapture', event => {
    const control = event.target instanceof Element
      ? event.target.closest<HTMLButtonElement>('[data-input]') : null;
    // Losing implicit capture on artwork is not a release when its button now owns it.
    if (control?.hasPointerCapture(event.pointerId)) return;
    release(event);
  });
}
