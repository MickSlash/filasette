import { useEffect, useRef, useState } from "react";
import { useFetcher } from "@remix-run/react";
import { motion } from "framer-motion";
import { Bookmark, Clapperboard, Heart, Play } from "lucide-react";
import clsx from "clsx";
import { toast } from "sonner";
import type { DetailMediaKind, PrimaryAction } from "./types";
import type { FavoriteResponse } from "~/routes/api.favorite";

export const focusRing =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80 focus-visible:ring-offset-2 focus-visible:ring-offset-ink";

/**
 * Pulsanti condivisi (dettaglio, homepage, account, admin). Stile editoriale: il principale è
 * bianco pieno con il testo scuro, il secondario è trasparente con una linea sottile.
 */
export const primaryButtonClass = clsx(
  "group inline-flex items-center justify-center gap-2 rounded-xl bg-white font-semibold text-ink",
  "transition-[transform,background-color,opacity] duration-200 hover:bg-white/90 active:scale-[0.98]",
  "disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none",
  focusRing,
);
export const secondaryButtonClass = clsx(
  "inline-flex h-12 items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/[0.06] px-5 text-[15px] font-semibold text-white",
  "backdrop-blur-md transition-[transform,background-color,border-color] duration-200 hover:border-white/25 hover:bg-white/[0.12] active:scale-[0.98]",
  "sm:h-[3.25rem] sm:px-6 motion-reduce:transition-none",
  focusRing,
);

interface PrimaryButtonProps {
  action: PrimaryAction | null;
  compact?: boolean;
  className?: string;
}

/** Pulsante principale: riproduzione, uguale per tutti (Premium non riguarda i video). */
export function PrimaryButton({ action, compact = false, className }: PrimaryButtonProps) {
  const base = clsx(
    primaryButtonClass,
    compact ? "h-10 px-4 text-sm" : "h-12 px-6 text-[15px] sm:h-[3.25rem] sm:px-7",
    className,
  );

  if (!action) return null;

  return (
    <a href={action.href} target="_blank" rel="noreferrer" className={base}>
      <Play className={clsx("fill-current", compact ? "h-4 w-4" : "h-5 w-5")} aria-hidden />
      <span>{action.label}</span>
      {action.detail && !compact && <span className="font-medium text-ink/55">{action.detail}</span>}
    </a>
  );
}

export function TrailerButton({ onClick, className }: { onClick: () => void; className?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={clsx(secondaryButtonClass, className)}
    >
      <Clapperboard className="h-[18px] w-[18px]" aria-hidden />
      Trailer
    </button>
  );
}

/** Preferiti e "guarda dopo" sincronizzati col backend tramite /api/favorite (sessione lato server). */
type ListButtonProps = { kind: DetailMediaKind; mediaId: number; title: string; /** Versione piccola (anteprima delle card) */ compact?: boolean };

export function FavoriteButton(props: ListButtonProps) {
  return <ListButton {...props} list="preferiti" />;
}

export function WatchLaterButton(props: ListButtonProps) {
  return <ListButton {...props} list="guarda_dopo" />;
}

const LIST_STYLE = {
  preferiti: {
    icon: Heart,
    on: "border-rose-400/40 bg-rose-500/15 text-rose-400 hover:bg-rose-500/25",
    add: (title: string) => `Aggiungi ${title} ai preferiti`,
    remove: (title: string) => `Rimuovi ${title} dai preferiti`,
    onTitle: "Nei preferiti",
    offTitle: "Aggiungi ai preferiti",
  },
  guarda_dopo: {
    icon: Bookmark,
    on: "border-sky-400/40 bg-sky-500/15 text-sky-300 hover:bg-sky-500/25",
    add: (title: string) => `Aggiungi ${title} a «Da guardare»`,
    remove: (title: string) => `Togli ${title} da «Da guardare»`,
    onTitle: "Da guardare",
    offTitle: "Guarda dopo",
  },
} as const;

function ListButton({ kind, mediaId, title, list, compact = false }: ListButtonProps & { list: "preferiti" | "guarda_dopo" }) {
  const statusFetcher = useFetcher<FavoriteResponse>({ key: `stato-${kind}-${mediaId}` });
  const toggleFetcher = useFetcher<FavoriteResponse>();
  const [active, setActive] = useState(false);
  const [pulse, setPulse] = useState(0);
  const style = LIST_STYLE[list];
  const Icon = style.icon;
  const pick = (data: FavoriteResponse) => (list === "preferiti" ? data.isFavorite : Boolean(data.isWatchLater));

  // Lo stato (preferito e da guardare insieme) si carica una volta sola per i due pulsanti
  useEffect(() => {
    if (statusFetcher.state === "idle" && !statusFetcher.data) statusFetcher.load(`/api/favorite?type=${kind}&id=${mediaId}`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind, mediaId]);

  useEffect(() => {
    if (statusFetcher.data && !statusFetcher.data.error) setActive(pick(statusFetcher.data));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statusFetcher.data]);

  // Se il backend rifiuta la modifica, torna allo stato confermato dal server (con una notifica)
  const wanted = useRef<boolean | null>(null);
  useEffect(() => {
    if (toggleFetcher.state !== "idle" || !toggleFetcher.data || wanted.current === null) return;
    const confirmed = pick(toggleFetcher.data);
    setActive(confirmed);
    const asked = wanted.current;
    wanted.current = null;
    const where = list === "preferiti" ? "ai preferiti" : "a «Da guardare»";
    const from = list === "preferiti" ? "dai preferiti" : "da «Da guardare»";
    if (toggleFetcher.data.error || confirmed !== asked) toast.error("Modifica non salvata", { description: "Riprova tra qualche istante." });
    else toast.success(confirmed ? `Aggiunto ${where}` : `Tolto ${from}`, { description: title });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [toggleFetcher.state, toggleFetcher.data]);

  const loadingStatus = statusFetcher.state !== "idle" && !statusFetcher.data;

  const toggle = () => {
    const next = !active;
    wanted.current = next;
    setActive(next);
    if (next) setPulse((p) => p + 1);
    toggleFetcher.submit(
      { type: kind, id: String(mediaId), intent: next ? "add" : "remove", lista: list },
      { method: "post", action: "/api/favorite" },
    );
  };

  return (
    <button
      type="button"
      onClick={toggle}
      disabled={loadingStatus}
      aria-pressed={active}
      aria-label={active ? style.remove(title) : style.add(title)}
      title={active ? style.onTitle : style.offTitle}
      className={clsx(
        "relative inline-flex items-center justify-center rounded-xl border transition-[transform,background-color,border-color] duration-200 active:scale-90 motion-reduce:transition-none",
        compact ? "h-10 w-10" : "h-12 w-12 sm:h-[3.25rem] sm:w-[3.25rem]",
        "disabled:cursor-progress disabled:opacity-70",
        active ? style.on : "border-white/15 bg-white/[0.06] text-white backdrop-blur-md hover:border-white/25 hover:bg-white/[0.12]",
        focusRing,
      )}
    >
      <motion.span
        key={pulse}
        initial={pulse ? { scale: 0.6 } : false}
        animate={{ scale: 1 }}
        transition={{ type: "spring", stiffness: 500, damping: 15 }}
        className="inline-flex"
      >
        <Icon className={clsx(compact ? "h-[18px] w-[18px]" : "h-5 w-5", active && "fill-current")} aria-hidden />
      </motion.span>
    </button>
  );
}
