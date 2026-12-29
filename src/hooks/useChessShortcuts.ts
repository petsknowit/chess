import { useEffect } from 'react';

interface ChessShortcutsOptions {
  enabled: boolean;
  onPrev?: () => void;
  onNext?: () => void;
  onFlip?: () => void;
  onHint?: () => void;
  onToggleThreats?: () => void;
  onRestart?: () => void;
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName.toLowerCase();
  return (
    tag === 'input' ||
    tag === 'textarea' ||
    tag === 'select' ||
    target.isContentEditable
  );
}

export function useChessShortcuts({
  enabled,
  onPrev,
  onNext,
  onFlip,
  onHint,
  onToggleThreats,
  onRestart,
}: ChessShortcutsOptions): void {
  useEffect(() => {
    if (!enabled) return;
    const handler = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (isEditableElement(e.target)) return;
      const key = e.key.toLowerCase();
      if (key === 'arrowleft' && onPrev) {
        e.preventDefault();
        onPrev();
      } else if (key === 'arrowright' && onNext) {
        e.preventDefault();
        onNext();
      } else if (key === 'f' && onFlip) {
        e.preventDefault();
        onFlip();
      } else if (key === 'h' && onHint) {
        e.preventDefault();
        onHint();
      } else if (key === 't' && onToggleThreats) {
        e.preventDefault();
        onToggleThreats();
      } else if (key === 'r' && onRestart) {
        e.preventDefault();
        onRestart();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [enabled, onPrev, onNext, onFlip, onHint, onToggleThreats, onRestart]);
}
