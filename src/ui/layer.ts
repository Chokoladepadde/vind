import { useEffect, useRef } from 'preact/hooks';

// Pages and sheets share one step in the browser's history, so the phone's Back closes the top one and never leaves the app.
const stack: { close: () => void }[] = [];
let own = false, timer = 0;
const has = () => !!(history.state as { layer?: number } | null)?.layer;
function sync() {
  clearTimeout(timer);
  timer = window.setTimeout(() => {
    if (stack.length && !has()) history.pushState({ layer: 1 }, '');
    else if (!stack.length && has()) { own = true; history.back(); }
  }, 60);
}
history.scrollRestoration = 'manual'; // otherwise closing a sheet moves the page behind it
addEventListener('popstate', () => { if (own) own = false; else stack[stack.length - 1]?.close(); sync(); });

/** Opens a dialog on top, gives the focus back when it closes, and closes on Escape and Back. */
export function useLayer(onClose: () => void) {
  const ref = useRef<HTMLDialogElement>(null), close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const el = ref.current!, from = document.activeElement as HTMLElement | null, me = { close: () => close.current() };
    el.showModal(); stack.push(me); sync();
    return () => { stack.splice(stack.indexOf(me), 1); sync(); el.close(); if (from?.isConnected) from.focus({ preventScroll: true }); };
  }, []);
  return ref;
}
