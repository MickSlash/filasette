import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent } from "react";

/** Quanto tenere premuto per segnare (o togliere) il visto */
export const HOLD_MS = 650;
/** Spostamento oltre il quale il tocco è uno scorrimento, non una pressione */
const MOVE_TOLERANCE = 10;
/** Sotto questa durata è un tocco semplice: si mostra il suggerimento */
const TAP_MS = 250;

interface HoldOptions {
  onComplete: () => void;
  /** Tocco breve (per spiegare che va tenuto premuto) */
  onTap?: () => void;
  disabled?: boolean;
  /** Solo per questi puntatori (es. niente mouse sulle locandine, dove c'è l'anteprima) */
  pointerTypes?: string[];
}

/**
 * Pressione prolungata con mouse, dito o tastiera (Spazio/Invio tenuti premuti). Durante la
 * pressione `holding` è vero (per l'anello che si riempie); a fine pressione chiama `onComplete`
 * e annulla il clic che segue, così il link sotto non si apre.
 */
export function useHold({ onComplete, onTap, disabled = false, pointerTypes }: HoldOptions) {
  const [holding, setHolding] = useState(false);
  const timer = useRef<number>();
  const origin = useRef<{ x: number; y: number; at: number } | null>(null);
  const fired = useRef(false);
  const callbacks = useRef({ onComplete, onTap });
  callbacks.current = { onComplete, onTap };

  const stop = useCallback((tapped: boolean) => {
    window.clearTimeout(timer.current);
    const started = origin.current;
    origin.current = null;
    setHolding(false);
    if (tapped && started && Date.now() - started.at < TAP_MS) callbacks.current.onTap?.();
  }, []);

  const begin = useCallback(
    (x: number, y: number) => {
      if (disabled) return;
      fired.current = false;
      origin.current = { x, y, at: Date.now() };
      setHolding(true);
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => {
        origin.current = null;
        fired.current = true;
        setHolding(false);
        navigator.vibrate?.(12);
        callbacks.current.onComplete();
      }, HOLD_MS);
    },
    [disabled],
  );

  useEffect(() => () => window.clearTimeout(timer.current), []);
  useEffect(() => {
    if (disabled) stop(false);
  }, [disabled, stop]);

  const pointerProps = {
    onPointerDown: (event: PointerEvent) => {
      if (event.button !== 0 || (pointerTypes && !pointerTypes.includes(event.pointerType))) return;
      begin(event.clientX, event.clientY);
    },
    onPointerMove: (event: PointerEvent) => {
      const start = origin.current;
      if (start && Math.hypot(event.clientX - start.x, event.clientY - start.y) > MOVE_TOLERANCE) stop(false);
    },
    onPointerUp: () => stop(true),
    onPointerLeave: () => stop(false),
    onPointerCancel: () => stop(false),
    // Il lungo tocco non deve aprire il menu del browser né trascinare l'immagine
    onContextMenu: (event: MouseEvent) => {
      if (origin.current || fired.current) event.preventDefault();
    },
    onDragStart: (event: MouseEvent) => {
      if (origin.current) event.preventDefault();
    },
    onClickCapture: (event: MouseEvent) => {
      if (!fired.current) return;
      fired.current = false;
      event.preventDefault();
      event.stopPropagation();
    },
  };

  const keyProps = {
    onKeyDown: (event: KeyboardEvent) => {
      if (event.key !== " " && event.key !== "Enter") return;
      event.preventDefault();
      if (!event.repeat && !origin.current) begin(0, 0);
    },
    onKeyUp: (event: KeyboardEvent) => {
      if (event.key === " " || event.key === "Enter") stop(true);
    },
    onBlur: () => stop(false),
  };

  return { holding, pointerProps, keyProps };
}
