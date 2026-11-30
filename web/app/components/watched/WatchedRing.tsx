import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import clsx from "clsx";
import { HOLD_MS, useHold } from "./useHold";
import { focusRing } from "~/components/detail/DetailActions";

const SIZES = {
  sm: { box: "h-8 w-8", icon: "h-4 w-4", stroke: 2.6, burst: 30 },
  md: { box: "h-10 w-10", icon: "h-[18px] w-[18px]", stroke: 2.4, burst: 36 },
  lg: { box: "h-16 w-16", icon: "h-7 w-7", stroke: 2, burst: 58 },
} as const;
export type RingSize = keyof typeof SIZES;

const PARTICLES = 10;
const PARTICLE_COLORS = ["bg-emerald-300", "bg-white", "bg-primary-soft", "bg-emerald-400"];
const CHECK_PATH = "M5.5 12.5l4.2 4.2L18.5 7.8";

/** Coriandoli e onda quando un titolo diventa "visto" */
function Burst({ size }: { size: RingSize }) {
  const distance = SIZES[size].burst;
  return (
    <span aria-hidden className="pointer-events-none absolute inset-0 flex items-center justify-center">
      <motion.span
        className="absolute inset-0 rounded-full border-2 border-emerald-300"
        initial={{ scale: 0.7, opacity: 0.9 }}
        animate={{ scale: 2, opacity: 0 }}
        transition={{ duration: 0.6, ease: "easeOut" }}
      />
      {Array.from({ length: PARTICLES }, (_, i) => {
        const angle = (i / PARTICLES) * Math.PI * 2 + (i % 2 ? 0.25 : 0);
        const reach = distance * (i % 2 ? 0.75 : 1);
        return (
          <motion.span
            key={i}
            className={clsx("absolute h-1.5 w-1.5 rounded-full", PARTICLE_COLORS[i % PARTICLE_COLORS.length])}
            initial={{ x: 0, y: 0, opacity: 1, scale: 1 }}
            animate={{ x: Math.cos(angle) * reach, y: Math.sin(angle) * reach, opacity: 0, scale: 0.3 }}
            transition={{ duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
          />
        );
      })}
    </span>
  );
}

interface WatchedRingProps {
  watched: boolean;
  /** Pressione in corso: l'anello si riempie in HOLD_MS */
  holding: boolean;
  size?: RingSize;
  className?: string;
}

/**
 * Cerchio del "visto": vuoto con la spunta in trasparenza, verde pieno con la spunta disegnata
 * quando è visto. Tenendo premuto l'anello intorno si riempie; al cambio di stato scoppiano i
 * coriandoli (o, togliendo il visto, il cerchio si sgonfia).
 */
export function WatchedRing({ watched, holding, size = "sm", className }: WatchedRingProps) {
  const reduceMotion = useReducedMotion();
  const dims = SIZES[size];
  const [bursts, setBursts] = useState(0);
  const [shrinks, setShrinks] = useState(0);
  const previous = useRef(watched);

  useEffect(() => {
    if (previous.current === watched) return;
    previous.current = watched;
    if (watched) setBursts((n) => n + 1);
    else setShrinks((n) => n + 1);
  }, [watched]);

  return (
    <span aria-hidden className={clsx("relative inline-flex shrink-0 items-center justify-center", dims.box, className)}>
      <motion.span
        key={`fondo-${shrinks}`}
        className={clsx(
          "absolute inset-0 rounded-full transition-colors duration-300",
          watched
            ? "bg-emerald-500 shadow-[0_6px_20px_-4px_rgba(16,185,129,0.6)]"
            : "bg-black/55 ring-1 ring-inset ring-white/25 backdrop-blur-md",
        )}
        initial={shrinks && !reduceMotion ? { scale: 0.75 } : false}
        animate={{ scale: holding && !reduceMotion ? 0.88 : 1 }}
        transition={{ type: "spring", stiffness: 420, damping: 16 }}
      />

      {/* Anello che si riempie durante la pressione */}
      <svg viewBox="0 0 36 36" className="absolute -inset-[3px] h-[calc(100%+6px)] w-[calc(100%+6px)] -rotate-90">
        <circle cx="18" cy="18" r="16.5" fill="none" strokeWidth={dims.stroke} className={clsx("transition-opacity duration-200", holding ? "stroke-white/15 opacity-100" : "opacity-0")} />
        <circle
          cx="18"
          cy="18"
          r="16.5"
          fill="none"
          strokeWidth={dims.stroke}
          strokeLinecap="round"
          pathLength={1}
          strokeDasharray="1 1"
          strokeDashoffset={holding ? 0 : 1}
          className={watched ? "stroke-white" : "stroke-emerald-400"}
          style={{ transition: holding ? `stroke-dashoffset ${HOLD_MS}ms linear` : "stroke-dashoffset 200ms ease-out" }}
        />
      </svg>

      <svg viewBox="0 0 24 24" className={clsx("relative", dims.icon)}>
        {/* Spunta in trasparenza: si vede che si può segnare */}
        <path d={CHECK_PATH} fill="none" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" className={clsx("stroke-white transition-opacity duration-200", watched ? "opacity-0" : holding ? "opacity-90" : "opacity-55")} />
        <motion.path
          d={CHECK_PATH}
          fill="none"
          strokeWidth={3}
          strokeLinecap="round"
          strokeLinejoin="round"
          className="stroke-white"
          initial={false}
          animate={{ pathLength: watched ? 1 : 0, opacity: watched ? 1 : 0 }}
          transition={{ pathLength: { duration: reduceMotion ? 0 : 0.35, ease: "easeOut", delay: watched ? 0.08 : 0 }, opacity: { duration: 0.15 } }}
        />
      </svg>

      {!reduceMotion && (
        <AnimatePresence>
          {bursts > 0 && <Burst key={bursts} size={size} />}
        </AnimatePresence>
      )}
    </span>
  );
}

/** Etichetta che compare durante la pressione ("Segna come visto…") */
export function HoldHint({ show, text, className }: { show: boolean; text: string; /** Posizione (sul contenitore: l'animazione usa transform) */ className?: string }) {
  return (
    <span aria-hidden className={clsx("pointer-events-none", className)}>
      <AnimatePresence>
        {show && (
          <motion.span
            initial={{ opacity: 0, y: 4, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 2, scale: 0.98 }}
            transition={{ duration: 0.16, ease: "easeOut" }}
            className="block whitespace-nowrap rounded-full bg-black/75 px-2.5 py-1 text-[11.5px] font-semibold text-white shadow-lg ring-1 ring-inset ring-white/10 backdrop-blur-md"
          >
            {text}
          </motion.span>
        )}
      </AnimatePresence>
    </span>
  );
}

/** Dopo un tocco breve: per un attimo spiega che va tenuto premuto */
export function useTapHint(ms = 1800) {
  const [hint, setHint] = useState(false);
  const timer = useRef<number>();
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const show = () => {
    setHint(true);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setHint(false), ms);
  };
  return { hint, show };
}

interface WatchedButtonProps {
  watched: boolean;
  onToggle: () => void;
  /** Cosa si segna, per i lettori di schermo ("Il film", "Tutti gli episodi") */
  title: string;
  /** Testo durante la pressione */
  markText?: string;
  unmarkText?: string;
  /** Versione piccola (anteprima delle card) */
  compact?: boolean;
  className?: string;
}

/**
 * Pulsante "Visto" accanto a preferiti e "guarda dopo": si tiene premuto per segnare o togliere,
 * come sugli episodi. Un tocco breve mostra come si usa.
 */
export function WatchedButton({ watched, onToggle, title, markText = "Tieni premuto: visto", unmarkText = "Tieni premuto: non visto", compact = false, className }: WatchedButtonProps) {
  const { hint, show } = useTapHint();
  const { holding, pointerProps, keyProps } = useHold({ onComplete: onToggle, onTap: show });
  return (
    <span className={clsx("relative inline-flex", className)}>
      <button
        type="button"
        {...pointerProps}
        {...keyProps}
        aria-pressed={watched}
        aria-label={watched ? `${title}: visto. Tieni premuto per togliere il visto` : `${title}: tieni premuto per segnare come visto`}
        title={watched ? "Visto · tieni premuto per togliere" : "Tieni premuto per segnare come visto"}
        className={clsx(
          "relative inline-flex select-none items-center justify-center rounded-xl border transition-[background-color,border-color] duration-200 [-webkit-touch-callout:none] motion-reduce:transition-none",
          compact ? "h-10 w-10" : "h-12 w-12 sm:h-[3.25rem] sm:w-[3.25rem]",
          watched ? "border-emerald-400/40 bg-emerald-500/15 hover:bg-emerald-500/25" : "border-white/15 bg-white/[0.06] backdrop-blur-md hover:border-white/25 hover:bg-white/[0.12]",
          focusRing,
        )}
      >
        <WatchedRing watched={watched} holding={holding} size={compact ? "sm" : "md"} className={compact ? "scale-[0.82]" : "scale-[0.86]"} />
      </button>
      <HoldHint show={holding || hint} text={holding ? (watched ? "Togli dai visti…" : "Segna come visto…") : watched ? unmarkText : markText} className="absolute bottom-full left-1/2 z-10 mb-2 -translate-x-1/2" />
    </span>
  );
}
