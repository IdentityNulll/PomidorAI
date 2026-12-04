import { useEffect } from 'react';

let open = 0;

/**
 * For a full-screen sheet: Escape closes it (only the top one, when
 * `listening`), and the page behind stops scrolling while any sheet is open.
 * The count keeps a closing chat from unlocking the scan sheet beneath it.
 */
export function useOverlay(onClose: () => void, listening = true) {
  useEffect(() => {
    open += 1;
    document.body.style.overflow = 'hidden';
    return () => {
      open -= 1;
      if (open === 0) document.body.style.overflow = '';
    };
  }, []);

  useEffect(() => {
    if (!listening) return;
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose, listening]);
}
