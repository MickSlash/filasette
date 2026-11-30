import { Link } from "@remix-run/react";
import clsx from "clsx";
import { ChevronDown, Compass } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import PosterCard from "~/components/catalog/PosterCard";

export type ProfileCard = {
  kind: "film" | "anime" | "serietv";
  id: number;
  titolo: string;
  absolute_url: string;
  immagine_poster: string | null;
  voto: number | null;
  data_uscita: string | null;
};

export type ProfileLists = { film: ProfileCard[]; serietv: ProfileCard[]; anime: ProfileCard[] };

/** Pulsante sfumato nei colori del tema del profilo. */
export const accentButtonClass = clsx(
  "inline-flex items-center justify-center gap-2 rounded-xl font-semibold uppercase text-white",
  "bg-[linear-gradient(100deg,var(--accent),var(--accent2))] shadow-[0_12px_36px_-14px_var(--accent)]",
  "transition-[transform,filter] duration-200 hover:scale-105 hover:brightness-110 active:scale-[0.97]",
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70",
);

/** Titoli mostrati prima di "Carica tutti" (tre righe da 6, come prima). */
const PREVIEW = 18;

/** Sezione vuota: messaggio e, se c'è, il pulsante per riempirla. */
export function EmptyState({ message, action }: { message: string; action?: { to: string; label: string } }) {
  return (
    <div className="flex flex-col items-center gap-4 rounded-2xl bg-white/[0.04] px-6 py-8 text-center ring-1 ring-inset ring-white/[0.06]">
      <p className="max-w-xl text-sm text-white/80 lg:text-lg">{message}</p>
      {action && (
        <Link
          to={action.to}
          prefetch="intent"
          className={clsx(accentButtonClass, "h-12 w-full px-8 text-sm md:w-fit md:text-base")}
        >
          <Compass className="h-4 w-4" aria-hidden />
          {action.label}
        </Link>
      )}
    </div>
  );
}

export function SectionTitle({ id, children, count, extra }: { id: string; children: ReactNode; count?: number; extra?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
      <h2 id={id} className="flex items-center gap-3 text-3xl font-extrabold uppercase">
        {/* Titolo nei colori del tema, con un riflesso che lo attraversa */}
        <span
          className="bg-[length:200%_200%] bg-clip-text text-transparent drop-shadow-lg motion-safe:animate-[gradient_5s_ease_infinite]"
          style={{ backgroundImage: "linear-gradient(90deg, var(--accent), var(--accent2), #fff, var(--accent))" }}
        >
          {children}
        </span>
        {typeof count === "number" && count > 0 && (
          <span className="rounded-full bg-[color-mix(in_srgb,var(--accent)_18%,transparent)] px-2.5 py-0.5 text-sm font-semibold text-[color:var(--accent)] ring-1 ring-inset ring-[color-mix(in_srgb,var(--accent)_35%,transparent)]">
            {count}
          </span>
        )}
      </h2>
      {extra}
    </div>
  );
}

/** Griglia di titoli di una sezione del profilo, con filtro per tipo e "Mostra tutti". */
export default function ProfileMediaSection({
  id,
  title,
  lists,
  items,
  emptyMessage,
  emptyAction,
}: {
  id: string;
  title: string;
  /** Liste per tipo (preferiti, visti, da guardare) */
  lists?: ProfileLists;
  /** In alternativa: elenco già pronto (consigliati) */
  items?: ProfileCard[];
  emptyMessage: string;
  emptyAction?: { to: string; label: string };
}) {
  const [expanded, setExpanded] = useState(false);
  const all = useMemo(() => items ?? (lists ? [...lists.film, ...lists.serietv, ...lists.anime] : []), [items, lists]);
  const shown = expanded ? all : all.slice(0, PREVIEW);
  const hidden = all.length - shown.length;

  return (
    <section aria-labelledby={`${id}-title`} id={id} className="scroll-mt-24">
      <SectionTitle id={`${id}-title`} count={all.length}>
        {title}
      </SectionTitle>

      {all.length === 0 ? (
        <EmptyState message={emptyMessage} action={emptyAction} />
      ) : (
        <div className="relative">
          <div className="grid grid-cols-2 gap-x-4 gap-y-6 md:grid-cols-4 lg:grid-cols-6">
            {shown.map((card, index) => (
              <PosterCard
                key={`${card.kind}-${card.id}`}
                href={card.absolute_url}
                title={card.titolo}
                poster={card.immagine_poster ?? ""}
                rating={card.voto}
                year={card.data_uscita}
                index={index}
              />
            ))}
          </div>
          {/* Come prima: sfumatura nera sull'ultima riga e "Carica tutti" */}
          {hidden > 0 && (
            <div className="absolute inset-x-0 bottom-0 flex h-64 items-end justify-center bg-gradient-to-t from-black to-transparent pb-4">
              <button type="button" onClick={() => setExpanded(true)} className={clsx(accentButtonClass, "h-12 px-8 text-sm md:text-base")}>
                <ChevronDown className="h-4 w-4" aria-hidden />
                Carica tutti ({all.length})
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
