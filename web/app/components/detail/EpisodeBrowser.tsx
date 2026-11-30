import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Eye, EyeOff, LayoutGrid, List, Play, Sparkles } from "lucide-react";
import clsx from "clsx";
import { useDetailPrefs } from "./hooks";
import type { DetailEpisode, DetailSeason } from "./types";
import { fallbackToOriginal, thumb, thumbSrcSet } from "~/utils/img";
import { useHold } from "~/components/watched/useHold";
import { HoldHint, WatchedRing, useTapHint } from "~/components/watched/WatchedRing";

const PAGE_SIZE = 30;
const focusRing =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80 focus-visible:ring-offset-2 focus-visible:ring-offset-ink";

function episodeLabel(season: DetailSeason, episode: DetailEpisode) {
  if (season.isSpecial) return "Speciale";
  return episode.number != null ? `Episodio ${episode.number}` : "Episodio";
}

function EpisodeThumb({
  episode,
  season,
  spoilerGuard,
  playable,
  fallbackImage,
  className,
}: {
  episode: DetailEpisode;
  season: DetailSeason;
  spoilerGuard: boolean;
  /** L'episodio ha un video: al passaggio del mouse compare il pulsante Play */
  playable: boolean;
  /** Sfondo del titolo: usato se l'episodio non ha miniatura e come base del segnaposto anti-spoiler */
  fallbackImage?: string | null;
  className?: string;
}) {
  const [loaded, setLoaded] = useState(false);
  const imgRef = useRef<HTMLImageElement>(null);
  const showImage = !spoilerGuard && Boolean(episode.thumbnail);

  useEffect(() => {
    if (!showImage) {
      setLoaded(false);
      return;
    }
    const img = imgRef.current;
    if (img?.complete && img.naturalWidth > 0) setLoaded(true);
  }, [showImage]);

  const number = season.isSpecial ? null : episode.number;

  return (
    <div className={clsx("relative aspect-video overflow-hidden rounded-xl bg-ink-3 ring-1 ring-inset ring-white/[0.06]", className)}>
      {/* Base: sfondo del titolo (non rivela nulla dell'episodio) o composizione scura */}
      <div className="absolute inset-0 flex items-center justify-center bg-[radial-gradient(120%_90%_at_0%_0%,rgba(123,97,255,0.2),transparent_60%),linear-gradient(135deg,#19191d,#111113)]">
        {fallbackImage && (
          <>
            <img src={thumb(fallbackImage, 480)} onError={fallbackToOriginal(fallbackImage ?? "")} alt="" loading="lazy" decoding="async" className="absolute inset-0 h-full w-full object-cover" />
            {/* Più scuro quando copre una miniatura nascosta, più leggero quando la miniatura non esiste */}
            <span className={clsx("absolute inset-0", spoilerGuard && episode.thumbnail ? "bg-ink/75" : "bg-ink/40")} />
          </>
        )}
        {number != null ? (
          <span
            className={clsx(
              "relative font-display text-3xl font-extrabold tracking-tight sm:text-4xl",
              fallbackImage ? "text-white/70 [text-shadow:0_2px_12px_rgba(0,0,0,0.7)]" : "text-white/20",
            )}
          >
            {String(number).padStart(2, "0")}
          </span>
        ) : (
          <Sparkles className="relative h-7 w-7 text-white/60" aria-hidden />
        )}
      </div>

      {showImage && (
        <img
          ref={imgRef}
          src={thumb(episode.thumbnail, 480)}
          srcSet={thumbSrcSet(episode.thumbnail, [360, 480, 720])}
          sizes="(min-width: 1024px) 24vw, (min-width: 640px) 45vw, 92vw"
          onError={fallbackToOriginal(episode.thumbnail ?? "")}
          alt=""
          loading="lazy"
          decoding="async"
          onLoad={() => setLoaded(true)}
          className={clsx(
            "absolute inset-0 h-full w-full object-cover transition-[opacity,filter,transform] duration-500 ease-out group-hover:scale-[1.04] motion-reduce:transition-none",
            loaded ? "opacity-100 blur-0" : "opacity-0 blur-md",
          )}
        />
      )}

      {spoilerGuard && episode.thumbnail && (
        <span className="absolute bottom-2 left-2 inline-flex items-center gap-1 rounded-full bg-black/55 px-2 py-0.5 text-[10px] font-medium text-white/70 backdrop-blur-sm">
          <EyeOff className="h-3 w-3" aria-hidden /> Anteprima nascosta
        </span>
      )}

      {/* Feedback al passaggio del mouse (solo se c'è un video da guardare) */}
      {playable && (
        <span className="absolute inset-0 flex items-center justify-center bg-black/35 opacity-0 transition-opacity duration-200 group-hover:opacity-100 group-focus-visible:opacity-100">
          <span className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-white/90 text-black shadow-xl">
            <Play className="ml-0.5 h-4 w-4 fill-current" aria-hidden />
          </span>
        </span>
      )}
    </div>
  );
}

/** Gestori della pressione prolungata (segna come visto) da mettere sul link dell'episodio */
type HoldProps = ReturnType<typeof useHold>["pointerProps"];

/** Link al video dell'episodio, uguale per tutti; senza video l'episodio resta visibile ma non cliccabile. */
function EpisodeLink({
  episode,
  season,
  className,
  holdProps,
  children,
}: {
  episode: DetailEpisode;
  season: DetailSeason;
  className: string;
  holdProps?: HoldProps;
  children: ReactNode;
}) {
  const label = `${episodeLabel(season, episode)}: ${episode.title}`;
  // Tenendo premuto non devono partire il menu del link (iOS) né la selezione del testo
  const classes = clsx(className, holdProps && "select-none [-webkit-touch-callout:none]");
  if (episode.link) {
    return (
      <a href={episode.link} target="_blank" rel="noreferrer" aria-label={`Guarda ${label}`} className={classes} {...holdProps}>
        {children}
      </a>
    );
  }
  return (
    <div aria-label={`${label} — non ancora disponibile`} className={clsx(classes, "cursor-default opacity-60")} {...holdProps}>
      {children}
    </div>
  );
}

function EpisodeMeta({ episode, season }: { episode: DetailEpisode; season: DetailSeason }) {
  return (
    <>
      <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-white/45">
        {season.isSpecial ? "Speciale" : episode.number != null ? `E${String(episode.number).padStart(2, "0")}` : "Episodio"}
        {episode.completed && <span className="ml-2 normal-case tracking-normal text-emerald-400">· Visto</span>}
      </p>
      <h3 className="mt-1 line-clamp-2 text-[15px] font-semibold leading-snug text-white/90 transition-colors group-hover:text-white">
        {episode.title}
      </h3>
    </>
  );
}

type EpisodeItemProps = {
  episode: DetailEpisode;
  season: DetailSeason;
  spoilerGuard: boolean;
  fallbackImage?: string | null;
  holdProps?: HoldProps;
};

function EpisodeRow(props: EpisodeItemProps) {
  const playable = Boolean(props.episode.link);
  return (
    <EpisodeLink
      {...props}
      className={clsx("group flex items-center gap-4 rounded-2xl p-2 transition-colors hover:bg-white/[0.05]", props.holdProps ? "pr-14" : "pr-3", focusRing)}
    >
      <EpisodeThumb {...props} playable={playable} className="w-36 shrink-0 sm:w-44" />
      <div className="min-w-0 flex-1">
        <EpisodeMeta episode={props.episode} season={props.season} />
      </div>
    </EpisodeLink>
  );
}

function EpisodeCard(props: EpisodeItemProps) {
  const playable = Boolean(props.episode.link);
  return (
    <EpisodeLink
      {...props}
      className={clsx(
        "group block rounded-2xl p-2 transition-[background-color,transform] duration-200 hover:-translate-y-0.5 hover:bg-white/[0.05] motion-reduce:transition-none",
        focusRing,
      )}
    >
      <EpisodeThumb {...props} playable={playable} />
      <div className="px-1 pb-1 pt-3">
        <EpisodeMeta episode={props.episode} season={props.season} />
      </div>
    </EpisodeLink>
  );
}

/** Episodio con il cerchio del "visto": si tiene premuto l'episodio o il cerchio per segnarlo o toglierlo. */
function EpisodeItem({
  layout,
  onToggle,
  ...props
}: EpisodeItemProps & { layout: "card" | "row"; onToggle?: (season: DetailSeason, episode: DetailEpisode) => void }) {
  const { episode, season } = props;
  const { hint, show } = useTapHint();
  const toggle = () => onToggle?.(season, episode);
  const card = useHold({ onComplete: toggle, disabled: !onToggle });
  const badge = useHold({ onComplete: toggle, onTap: show, disabled: !onToggle });
  const holding = card.holding || badge.holding;
  const Item = layout === "card" ? EpisodeCard : EpisodeRow;

  if (!onToggle) return <Item {...props} />;
  const name = `${episodeLabel(season, episode)}: ${episode.title}`;
  return (
    <div className="group/ep relative">
      <Item {...props} holdProps={card.pointerProps} />
      <div
        className={clsx(
          "absolute transition-transform duration-200 motion-reduce:transition-none",
          layout === "card" ? "right-4 top-4 group-hover/ep:-translate-y-0.5" : "right-3 top-1/2 -translate-y-1/2",
        )}
      >
        <button
          type="button"
          {...badge.pointerProps}
          {...badge.keyProps}
          aria-pressed={episode.completed}
          aria-label={episode.completed ? `${name}: visto. Tieni premuto per togliere il visto` : `${name}: tieni premuto per segnare come visto`}
          title={episode.completed ? "Visto · tieni premuto per togliere" : "Tieni premuto per segnare come visto"}
          className={clsx("flex select-none rounded-full [-webkit-touch-callout:none]", focusRing)}
        >
          <WatchedRing watched={episode.completed} holding={holding} />
        </button>
        <HoldHint
          show={holding || hint}
          text={holding ? (episode.completed ? "Togli dai visti…" : "Segna come visto…") : "Tieni premuto"}
          className="absolute right-full top-1/2 mr-2 -translate-y-1/2"
        />
      </div>
    </div>
  );
}

interface EpisodeBrowserProps {
  id: string;
  seasons: DetailSeason[];
  fallbackImage?: string | null;
  isLogged: boolean;
  /** Segna o toglie il visto di un episodio (solo con l'accesso) */
  onToggleEpisode?: (season: DetailSeason, episode: DetailEpisode) => void;
}

/** Chiave dell'episodio: episodi e speciali sono tabelle diverse, gli id possono coincidere */
export const episodeKey = (episode: DetailEpisode) => `${episode.special ? "s" : "e"}${episode.id}`;

export default function EpisodeBrowser({ id, seasons, fallbackImage, isLogged, onToggleEpisode }: EpisodeBrowserProps) {
  const [prefs, setPrefs] = useDetailPrefs();
  const [activeIndex, setActiveIndex] = useState(0);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const season = seasons[Math.min(activeIndex, seasons.length - 1)];
  useEffect(() => setVisibleCount(PAGE_SIZE), [activeIndex]);

  if (!season) return null;

  const regular = seasons.filter((s) => !s.isSpecial);
  const totalEpisodes = regular.reduce((sum, s) => sum + s.episodes.length, 0);
  const completed = regular.reduce((sum, s) => sum + s.episodes.filter((e) => e.completed).length, 0);
  const summary = [
    regular.length > 0 && `${regular.length} ${regular.length === 1 ? "stagione" : "stagioni"}`,
    totalEpisodes > 0 && `${totalEpisodes} episodi`,
    isLogged && completed > 0 && `${completed} visti`,
  ].filter(Boolean).join(" · ");

  const episodes = season.episodes.slice(0, visibleCount);
  const toggle = isLogged ? onToggleEpisode : undefined;
  const remaining = season.episodes.length - episodes.length;
  const desktopView = prefs.view === "list" ? "list" : "grid";

  const onTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const delta = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (!delta) return;
    event.preventDefault();
    const next = (index + delta + seasons.length) % seasons.length;
    setActiveIndex(next);
    tabRefs.current[next]?.focus();
  };

  return (
    <section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-36">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 id={`${id}-title`} className="font-display text-[1.6rem] font-semibold leading-tight tracking-[-0.02em] text-white sm:text-[2rem]">
            Episodi
          </h2>
          {summary && <p className="mt-1 text-sm text-white/55">{summary}</p>}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            role="switch"
            aria-checked={prefs.spoilerGuard}
            onClick={() => setPrefs({ spoilerGuard: !prefs.spoilerGuard })}
            title={prefs.spoilerGuard ? "Le anteprime degli episodi sono nascoste" : "Le anteprime degli episodi sono visibili"}
            className={clsx(
              "inline-flex h-10 items-center gap-2.5 rounded-full border border-white/10 bg-white/[0.04] pl-3.5 pr-1.5 text-sm font-medium text-white/80 transition-colors hover:bg-white/[0.08]",
              focusRing,
            )}
          >
            {prefs.spoilerGuard ? <EyeOff className="h-4 w-4" aria-hidden /> : <Eye className="h-4 w-4" aria-hidden />}
            Anti-spoiler
            <span className={clsx("relative h-6 w-10 rounded-full transition-colors", prefs.spoilerGuard ? "bg-primary" : "bg-white/15")}>
              <span
                className={clsx(
                  "absolute left-0 top-1 h-4 w-4 rounded-full bg-white shadow transition-transform duration-200 motion-reduce:transition-none",
                  prefs.spoilerGuard ? "translate-x-5" : "translate-x-1",
                )}
              />
            </span>
          </button>

          <div className="hidden h-10 items-center rounded-full border border-white/10 bg-white/[0.04] p-1 sm:inline-flex" role="group" aria-label="Visualizzazione episodi">
            {(["grid", "list"] as const).map((view) => {
              const Icon = view === "grid" ? LayoutGrid : List;
              const active = desktopView === view;
              return (
                <button
                  key={view}
                  type="button"
                  aria-pressed={active}
                  aria-label={view === "grid" ? "Vista a griglia" : "Vista a elenco"}
                  onClick={() => setPrefs({ view })}
                  className={clsx(
                    "inline-flex h-8 w-9 items-center justify-center rounded-full transition-colors",
                    active ? "bg-white/[0.14] text-white" : "text-white/50 hover:text-white",
                    focusRing,
                  )}
                >
                  <Icon className="h-4 w-4" aria-hidden />
                </button>
              );
            })}
          </div>
        </div>
      </header>

      {seasons.length > 1 && (
        <div
          role="tablist"
          aria-label="Stagioni"
          className="-mx-5 mt-6 flex snap-x gap-1.5 overflow-x-auto px-5 pb-1 scroll-px-5 scrollbar-hide sm:mx-0 sm:flex-wrap sm:px-0 sm:scroll-px-0"
        >
          {seasons.map((s, index) => {
            const active = index === activeIndex;
            return (
              <button
                key={s.key}
                ref={(el) => (tabRefs.current[index] = el)}
                type="button"
                role="tab"
                id={`${id}-tab-${s.key}`}
                aria-selected={active}
                aria-controls={`${id}-panel`}
                tabIndex={active ? 0 : -1}
                onClick={() => setActiveIndex(index)}
                onKeyDown={(event) => onTabKeyDown(event, index)}
                className={clsx(
                  "relative shrink-0 snap-start rounded-full px-4 py-2 text-sm font-semibold transition-colors",
                  active ? "text-white" : "text-white/55 hover:text-white",
                  focusRing,
                )}
              >
                {active && (
                  <motion.span
                    layoutId={`${id}-season-pill`}
                    className="absolute inset-0 rounded-full bg-white/[0.11] ring-1 ring-inset ring-white/15"
                    transition={{ type: "spring", bounce: 0.15, duration: 0.45 }}
                  />
                )}
                <span className="relative inline-flex items-center gap-1.5">
                  {s.isSpecial && <Sparkles className="h-3.5 w-3.5 text-amber-300" aria-hidden />}
                  {s.label}
                  <span className="font-medium text-white/40">{s.episodes.length}</span>
                </span>
              </button>
            );
          })}
        </div>
      )}

      <div
        id={`${id}-panel`}
        role={seasons.length > 1 ? "tabpanel" : undefined}
        aria-labelledby={seasons.length > 1 ? `${id}-tab-${season.key}` : undefined}
        className="mt-6"
      >
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={season.key}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18, ease: "easeOut" }}
          >
            {season.episodes.length === 0 ? (
              <p className="rounded-2xl border border-dashed border-white/10 px-6 py-12 text-center text-sm text-white/55">
                Gli episodi di questa stagione saranno disponibili a breve.
              </p>
            ) : (
              <>
                {/* Mobile: sempre elenco compatto */}
                <ul className="-mx-2 space-y-1 sm:hidden">
                  {episodes.map((episode) => (
                    <li key={episodeKey(episode)}>
                      <EpisodeItem layout="row" onToggle={toggle} episode={episode} season={season} spoilerGuard={prefs.spoilerGuard} fallbackImage={fallbackImage} />
                    </li>
                  ))}
                </ul>

                {/* Tablet e desktop: griglia o elenco a scelta */}
                <ul
                  className={clsx(
                    "-mx-2 hidden sm:grid",
                    desktopView === "grid"
                      ? "gap-x-2 gap-y-4 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5"
                      : "gap-1 lg:grid-cols-2",
                  )}
                >
                  {episodes.map((episode) => (
                    <li key={episodeKey(episode)}>
                      <EpisodeItem
                        layout={desktopView === "grid" ? "card" : "row"}
                        onToggle={toggle}
                        episode={episode}
                        season={season}
                        spoilerGuard={prefs.spoilerGuard}
                        fallbackImage={fallbackImage}
                      />
                    </li>
                  ))}
                </ul>

                {remaining > 0 && (
                  <div className="mt-6 flex justify-center">
                    <button
                      type="button"
                      onClick={() => setVisibleCount((count) => count + PAGE_SIZE)}
                      className={clsx(
                        "inline-flex h-11 items-center rounded-full border border-white/15 bg-white/[0.05] px-6 text-sm font-semibold text-white transition-colors hover:bg-white/[0.1]",
                        focusRing,
                      )}
                    >
                      Mostra altri {Math.min(PAGE_SIZE, remaining)} episodi
                    </button>
                  </div>
                )}
              </>
            )}
          </motion.div>
        </AnimatePresence>
      </div>
    </section>
  );
}
