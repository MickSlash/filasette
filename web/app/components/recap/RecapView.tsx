import { Link, useFetcher } from "@remix-run/react";
import clsx from "clsx";
import { MotionConfig, motion, useInView, useReducedMotion } from "framer-motion";
import { Check, ChevronDown, Clapperboard, Compass, Globe2, Link2, Loader2, Lock, Share2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import BadgeMedal from "~/components/badges/BadgeMedal";
import { badgeInfo } from "~/components/badges/badges";
import { primaryButtonClass, secondaryButtonClass } from "~/components/detail/DetailActions";
import { fallbackToOriginal, thumb } from "~/utils/img";
import { MONTHS, watchTime, type Recap } from "~/utils/recap";

const KIND_LABEL = { film: "Film", serietv: "Serie TV", anime: "Anime" } as const;
/** Tipi distinti solo dalla luminosità: la sala resta in bianco e nero */
const KIND_SHADE = { film: "bg-white", serietv: "bg-white/55", anime: "bg-white/25" } as const;
const number = new Intl.NumberFormat("it-IT", { maximumFractionDigits: 1 });
const EASE = [0.22, 1, 0.36, 1] as const;

// ---------- Mattoni ----------

/** Frase in Inter Tight, la voce di ogni scheda. */
const sentence = "font-display font-semibold tracking-[-0.02em] text-white [text-wrap:balance]";
/** Il dato della scheda, grande come un titolo di testa. */
const figure = "font-display font-semibold leading-[0.9] tracking-[-0.03em] text-white tabular-nums";
/** Testo di supporto. */
const support = "text-[15px] leading-relaxed tracking-[0.02em] text-white/65 sm:text-[17px]";

/** La "messa a fuoco": la riga principale di ogni scheda passa da sfocata a nitida. */
function FocusPull({ children, delay = 0, className }: { children: ReactNode; delay?: number; className?: string }) {
  return (
    <motion.div
      initial={{ opacity: 0, filter: "blur(14px)" }}
      whileInView={{ opacity: 1, filter: "blur(0px)" }}
      viewport={{ once: true, amount: 0.5 }}
      transition={{ duration: 0.9, delay, ease: EASE }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

/** Numero che sale fino al valore quando entra in vista (il valore vero resta leggibile dai lettori di schermo). */
function CountUp({ value, decimals = 0 }: { value: number; decimals?: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true, amount: 0.6 });
  const reduce = useReducedMotion();
  const [shown, setShown] = useState(value);
  const format = (n: number) => new Intl.NumberFormat("it-IT", { minimumFractionDigits: decimals, maximumFractionDigits: decimals }).format(n);
  useEffect(() => {
    if (!inView || reduce) {
      setShown(value);
      return;
    }
    let frame = 0;
    const start = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / 1400);
      setShown(value * (1 - Math.pow(1 - t, 4)));
      if (t < 1) frame = requestAnimationFrame(step);
    };
    setShown(0);
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [inView, reduce, value]);
  return (
    <span ref={ref}>
      <span aria-hidden>{format(shown)}</span>
      <span className="sr-only">{format(value)}</span>
    </span>
  );
}

type SlideProps = { id: string; label: string; children: ReactNode; backdrop?: ReactNode; className?: string; /** Contenuto in basso, sopra un'immagine a tutto schermo */ bottom?: boolean };

/** Una scheda a tutto schermo nel buio, con la luce del proiettore dall'alto. */
function Slide({ id, label, children, backdrop, className, bottom = false }: SlideProps) {
  return (
    <section
      id={id}
      data-slide
      aria-label={label}
      className={clsx(
        "relative isolate flex min-h-[100svh] snap-start overflow-hidden px-5 pb-[calc(6rem+env(safe-area-inset-bottom))] pt-28 sm:px-8 lg:px-12 lg:pb-24",
        bottom ? "items-end" : "items-center",
        className,
      )}
    >
      {backdrop}
      {/* Fascio del proiettore: solo bianco, molto tenue */}
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(70%_45%_at_50%_-5%,rgba(255,255,255,0.07),transparent_70%)]" />
      <div className="mx-auto w-full max-w-5xl">{children}</div>
    </section>
  );
}

/** L'anno nel colore del marchio: è l'unica cosa colorata della pagina. */
function Year({ children }: { children: ReactNode }) {
  return <span className="text-[#8b74ff]">{children}</span>;
}

/**
 * Parete di locandine a tutto schermo: i titoli guardati riempiono la sala e scorrono lenti, una riga
 * in un verso e la successiva nell'altro (come i commenti in homepage). Il buio sale dal basso, dove
 * sta il titolo.
 */
function PosterWall({ posters }: { posters: string[] }) {
  if (posters.length === 0) return null;
  // Abbastanza locandine per riempire una riga larga, poi ripetute tre volte per lo scorrimento continuo
  const perRow = Math.max(10, posters.length);
  const rows = [0, 1, 2, 3, 4].map((line) => Array.from({ length: perRow }, (_, i) => posters[(i + line * 3) % posters.length]));
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 overflow-hidden bg-ink">
      <div className="absolute -inset-x-[15%] -inset-y-[12%] flex -rotate-6 flex-col justify-center gap-3 sm:gap-4">
        {rows.map((row, line) => (
          <div key={line} className="flex h-[24svh] shrink-0 overflow-hidden sm:h-[27svh]">
            <div
              className={clsx("flex h-full shrink-0 gap-3 motion-reduce:animate-none sm:gap-4", line % 2 ? "animate-marquee-reverse" : "animate-marquee")}
              style={{ animationDuration: `${80 + line * 15}s` }}
            >
              {[...row, ...row, ...row].map((src, i) => (
                <img key={i} src={thumb(src, 320)} alt="" loading={line > 2 ? "lazy" : undefined} className="aspect-[2/3] h-full shrink-0 rounded-[10px] object-cover" />
              ))}
            </div>
          </div>
        ))}
      </div>
      {/* Il buio della sala: pieno in basso dove sta il titolo, più leggero in alto */}
      <div className="absolute inset-0 bg-[linear-gradient(to_top,#0a0a0b_12%,rgba(10,10,11,0.82)_42%,rgba(10,10,11,0.45)_75%,rgba(10,10,11,0.6))]" />
      <div className="absolute inset-0 bg-[radial-gradient(90%_70%_at_0%_100%,rgba(10,10,11,0.85),transparent_70%)]" />
    </div>
  );
}

// ---------- Condivisione ----------

function ShareControls({ recap }: { recap: Recap }) {
  const fetcher = useFetcher<{ ok: boolean; pubblico?: boolean; message?: string }>();
  const [copied, setCopied] = useState(false);
  const shareRef = useRef<HTMLButtonElement>(null);
  const busy = fetcher.state !== "idle";
  const isPublic = fetcher.data?.ok ? Boolean(fetcher.data.pubblico) : recap.pubblico;

  useEffect(() => {
    if (fetcher.state !== "idle" || !fetcher.data) return;
    if (!fetcher.data.ok) toast.error("Non è cambiato nulla", { description: fetcher.data.message });
    // Appena reso pubblico, il pulsante per condividere è già sotto il dito
    else if (fetcher.data.pubblico) shareRef.current?.focus();
  }, [fetcher.state, fetcher.data]);

  const setPublic = (pubblico: boolean) => fetcher.submit({ pubblico, anno: recap.anno }, { method: "post", action: "/riepilogo", encType: "application/json" });
  const share = async () => {
    const url = `${window.location.origin}/riepilogo/${recap.anno}/${encodeURIComponent(recap.utente.user)}`;
    try {
      if (navigator.share) await navigator.share({ title: `Il mio ${recap.anno} su Filasette`, url });
      else {
        await navigator.clipboard.writeText(url);
        setCopied(true);
        window.setTimeout(() => setCopied(false), 2000);
      }
    } catch {
      // condivisione annullata
    }
  };

  return (
    <div className="mt-6 sm:mt-8">
      <div className="flex flex-wrap gap-2">
        {isPublic ? (
          <button ref={shareRef} type="button" onClick={share} className={clsx(primaryButtonClass, "h-12 px-6 text-[15px] uppercase tracking-[0.04em] sm:h-[3.25rem]")}>
            {copied ? <Check className="h-[18px] w-[18px]" aria-hidden /> : <Share2 className="h-[18px] w-[18px]" aria-hidden />}
            {copied ? "Link copiato" : "Condividi il biglietto"}
          </button>
        ) : (
          <button type="button" disabled={busy} onClick={() => setPublic(true)} className={clsx(primaryButtonClass, "h-12 px-6 text-[15px] uppercase tracking-[0.04em] sm:h-[3.25rem]")}>
            {busy ? <Loader2 className="h-[18px] w-[18px] animate-spin" aria-hidden /> : <Globe2 className="h-[18px] w-[18px]" aria-hidden />}
            Rendilo pubblico
          </button>
        )}
        {isPublic && (
          <button type="button" disabled={busy} onClick={() => setPublic(false)} className={clsx(secondaryButtonClass, "uppercase tracking-[0.04em]")}>
            {busy ? <Loader2 className="h-[18px] w-[18px] animate-spin" aria-hidden /> : <Lock className="h-[18px] w-[18px]" aria-hidden />}
            Torna privato
          </button>
        )}
      </div>
      <p role="status" className="mt-3 flex items-center gap-1.5 text-[13px] text-white/50">
        {isPublic ? <Link2 className="h-3.5 w-3.5" aria-hidden /> : <Lock className="h-3.5 w-3.5" aria-hidden />}
        {isPublic ? "Chi ha il link vede il tuo riepilogo." : "Per ora lo vedi solo tu: rendilo pubblico per condividerlo."}
      </p>
    </div>
  );
}

/** Il biglietto della sala: la sintesi dell'anno da condividere. */
function Ticket({ recap }: { recap: Recap }) {
  const first = recap.top[0];
  const genre = recap.generi[0]?.nome;
  const time = recap.minuti < 60 ? `${recap.minuti} min` : `${number.format(recap.ore)} ore`;
  return (
    <div className="relative mx-auto flex w-full max-w-[26rem] rounded-2xl bg-ink-2 shadow-[0_40px_120px_-30px_rgba(0,0,0,1)] ring-1 ring-white/[0.14]">
      <div className="min-w-0 flex-1 p-5 sm:p-6">
        <p className="flex items-center gap-2 text-[13px] font-semibold text-white/70">
          <Clapperboard className="h-4 w-4" aria-hidden />
          Filasette
        </p>
        <p className="mt-3 truncate font-display text-[1.5rem] sm:mt-4 sm:text-[1.75rem] font-semibold leading-tight tracking-[-0.03em] text-white">{recap.utente.user}</p>
        <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 border-t border-dashed border-white/15 pt-4 sm:mt-5 sm:gap-y-4 sm:pt-5">
          <div>
            <dt className="text-[11px] tracking-[0.12em] text-white/45">In sala</dt>
            <dd className="mt-0.5 font-display text-2xl font-semibold tabular-nums text-white">{time}</dd>
          </div>
          <div>
            <dt className="text-[11px] tracking-[0.12em] text-white/45">Titoli</dt>
            <dd className="mt-0.5 font-display text-2xl font-semibold tabular-nums text-white">{recap.titoli}</dd>
          </div>
          {genre && (
            <div className="col-span-2">
              <dt className="text-[11px] tracking-[0.12em] text-white/45">Genere</dt>
              <dd className="mt-0.5 truncate text-[17px] font-semibold text-white">{genre}</dd>
            </div>
          )}
          {first && (
            <div className="col-span-2">
              <dt className="text-[11px] tracking-[0.12em] text-white/45">In prima fila</dt>
              <dd className="mt-0.5 truncate text-[17px] font-semibold text-white">{first.titolo}</dd>
            </div>
          )}
        </dl>
      </div>
      {/* Matrice del biglietto, staccata da una linea tratteggiata con le due tacche */}
      <div className="relative flex w-16 shrink-0 items-center justify-center border-l border-dashed border-white/15 sm:w-20">
        <span aria-hidden className="absolute -left-3 -top-3 h-6 w-6 rounded-full bg-ink ring-1 ring-white/[0.14] [clip-path:inset(50%_0_0_0)]" />
        <span aria-hidden className="absolute -bottom-3 -left-3 h-6 w-6 rounded-full bg-ink ring-1 ring-white/[0.14] [clip-path:inset(0_0_50%_0)]" />
        <span className="rotate-180 font-display text-[2rem] font-semibold tabular-nums tracking-[-0.02em] text-[#8b74ff] [writing-mode:vertical-rl]">{recap.anno}</span>
      </div>
    </div>
  );
}

// ---------- Navigazione tra le schede ----------

function useSlides(scroller: React.RefObject<HTMLElement>) {
  const [active, setActive] = useState(0);
  const [labels, setLabels] = useState<string[]>([]);
  const slides = useCallback(() => Array.from(scroller.current?.querySelectorAll<HTMLElement>("[data-slide]") ?? []), [scroller]);

  useEffect(() => {
    const list = slides();
    setLabels(list.map((s) => s.getAttribute("aria-label") ?? ""));
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) if (entry.isIntersecting) setActive(list.indexOf(entry.target as HTMLElement));
      },
      { root: scroller.current, threshold: 0.55 },
    );
    list.forEach((s) => observer.observe(s));
    return () => observer.disconnect();
  }, [slides, scroller]);

  const go = useCallback(
    (index: number) => {
      const list = slides();
      const target = list[Math.max(0, Math.min(list.length - 1, index))];
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      target?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
    },
    [slides],
  );

  // Frecce, pagina su/giù e spazio passano da una scheda all'altra (non dentro pulsanti e link)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "BUTTON" || tag === "A" || e.metaKey || e.ctrlKey || e.altKey) return;
      const moves: Record<string, number> = { ArrowDown: active + 1, PageDown: active + 1, " ": active + 1, ArrowUp: active - 1, PageUp: active - 1, Home: 0, End: labels.length - 1 };
      if (e.key in moves) {
        e.preventDefault();
        go(moves[e.key]);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active, labels.length, go]);

  return { active, labels, go };
}

/** Segmenti di avanzamento: in alto su telefono, sul bordo destro da desktop. Ognuno porta alla sua scheda. */
function Progress({ active, labels, go }: { active: number; labels: string[]; go: (i: number) => void }) {
  if (labels.length < 2) return null;
  return (
    <nav aria-label="Schede del riepilogo" className="pointer-events-none fixed inset-x-5 top-[4.5rem] z-30 sm:inset-x-8 lg:inset-x-auto lg:right-8 lg:top-1/2 lg:-translate-y-1/2">
      <ol className="pointer-events-auto flex gap-1.5 lg:flex-col lg:items-end lg:gap-0">
        {labels.map((label, i) => (
          <li key={label} className="flex-1 lg:flex-none">
            <button
              type="button"
              onClick={() => go(i)}
              aria-label={`${label}, ${i + 1} di ${labels.length}`}
              aria-current={i === active ? "step" : undefined}
              className="group flex h-6 w-full items-center rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80 lg:h-auto lg:w-8 lg:justify-end lg:py-2"
            >
              <span
                className={clsx(
                  "block h-[3px] w-full rounded-full transition-[width,background-color] duration-500",
                  i === active ? "bg-white lg:w-7" : i < active ? "bg-white/45 lg:w-3.5" : "bg-white/15 group-hover:bg-white/40 lg:w-3.5",
                )}
              />
            </button>
          </li>
        ))}
      </ol>
    </nav>
  );
}

// ---------- Pagina ----------

export default function RecapView({ recap, isLogged }: { recap: Recap; isLogged: boolean }) {
  const scroller = useRef<HTMLElement>(null);
  const { active, labels, go } = useSlides(scroller);

  const mine = recap.mio;
  const you = (me: string, them: string) => (mine ? me : them);
  const historic = recap.modalita === "storico";
  const [first, ...others] = recap.top;
  const posters = recap.locandine?.length ? recap.locandine : recap.top.map((t) => t.immagine_poster).filter((p): p is string => Boolean(p));
  const split = (["film", "serietv", "anime"] as const).map((k) => ({ kind: k, ore: recap.ripartizione[k] })).filter((s) => s.ore > 0);
  const splitTotal = split.reduce((sum, s) => sum + s.ore, 0) || 1;
  const maxMonth = Math.max(1, ...recap.mesi.map((m) => m.ore));
  const [topGenre, ...otherGenres] = recap.generi;
  const days = Math.floor(recap.ore / 24);
  const films = Math.floor(recap.ore / 2);
  const finished = [recap.film > 0 && `${recap.film} film`, recap.episodi > 0 && `${recap.episodi} ${recap.episodi === 1 ? "episodio" : "episodi"}`].filter(Boolean).join(" e ");

  if (recap.vuoto) {
    return (
      <main className="bg-ink uppercase">
        <Slide id="vuoto" label="Riepilogo">
          <FocusPull>
            <h1 className={clsx(sentence, "text-[clamp(2.75rem,9vw,6rem)] leading-[0.95]")}>
              {mine ? "Il tuo " : "Il "}
              <Year>{recap.anno}</Year>
              {mine ? "" : ` di ${recap.utente.user}`} deve ancora cominciare.
            </h1>
          </FocusPull>
          <p className={clsx(support, "mt-6 max-w-xl")}>
            {mine ? "Guarda qualche film, serie o anime: il riepilogo si riempie da solo, minuto dopo minuto." : "Torna più avanti: c'è ancora poco da raccontare."}
          </p>
          <Link to="/film" className={clsx(primaryButtonClass, "mt-8 h-12 px-6 text-[15px] sm:h-[3.25rem]")}>
            <Compass className="h-[18px] w-[18px]" aria-hidden />
            Scegli cosa guardare
          </Link>
        </Slide>
      </main>
    );
  }

  return (
    <MotionConfig reducedMotion="user">
      <Progress active={active} labels={labels} go={go} />
      <main ref={scroller} className="h-[100svh] snap-y snap-mandatory overflow-y-auto overscroll-contain bg-ink uppercase [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {/* Si spengono le luci */}
        <Slide id="apertura" label="Apertura" backdrop={<PosterWall posters={posters} />} bottom={posters.length > 0}>
          <FocusPull>
            <h1 className={clsx(sentence, "text-[clamp(3rem,11vw,6rem)] leading-[0.92]")}>
              {mine ? (
                <>
                  Il tuo <Year>{recap.anno}</Year>
                </>
              ) : (
                <>
                  Il <Year>{recap.anno}</Year> di {recap.utente.user}
                </>
              )}
              <br />
              in sala.
            </h1>
          </FocusPull>
          <p className={clsx(support, "mt-6 max-w-xl")}>
            {historic
              ? `È il primo riepilogo, quindi c'è tutto quello che ${you("hai", "ha")} guardato da quando ${you("sei", "è")} su Filasette. Dal 2027 conterà solo l'anno.`
              : `Cosa ${you("hai", "ha")} guardato, quanto, e cosa ${you("hai", "ha")} scritto.`}
          </p>
          <button
            type="button"
            onClick={() => go(1)}
            className="mt-10 inline-flex items-center gap-2 rounded-lg text-sm font-medium uppercase tracking-[0.08em] text-white/55 transition hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80 focus-visible:ring-offset-4 focus-visible:ring-offset-ink"
          >
            <ChevronDown className="h-4 w-4" aria-hidden />
            Comincia
          </button>
        </Slide>

        {/* Il tempo */}
        <Slide id="tempo" label="Tempo in sala">
          <p className={clsx(sentence, "text-[clamp(1.75rem,5vw,3rem)] text-white/70")}>{you("Hai passato", "Ha passato")}</p>
          <FocusPull>
            <p className={clsx(figure, "mt-1 text-[clamp(4.5rem,20vw,9rem)]")}>
              {recap.minuti < 60 ? <CountUp value={recap.minuti} /> : <CountUp value={recap.ore} decimals={recap.ore < 10 ? 1 : 0} />}
              <span className="ml-[0.2em] text-[0.45em] tracking-[-0.03em]">{recap.minuti < 60 ? "minuti" : "ore"}</span>
            </p>
          </FocusPull>
          <p className={clsx(sentence, "mt-1 text-[clamp(1.75rem,5vw,3rem)] text-white/70")}>davanti allo schermo.</p>
          <p className={clsx(support, "mt-8 max-w-2xl")}>
            {days >= 1
              ? `Più di ${days} ${days === 1 ? "giorno" : "giorni"} di fila, senza mai alzarsi.`
              : films >= 2
                ? `Come ${films} film di due ore, uno dopo l'altro.`
                : "Un buon inizio: il resto dell'anno ha ancora tanti posti liberi."}
            {finished && ` ${you("Hai", "Ha")} visto fino alla fine ${finished}.`}
          </p>
          {split.length > 1 && (
            <div className="mt-10 max-w-2xl">
              <div className="flex h-2 gap-1" aria-hidden>
                {split.map((s, i) => (
                  <motion.span
                    key={s.kind}
                    initial={{ scaleX: 0 }}
                    whileInView={{ scaleX: 1 }}
                    viewport={{ once: true }}
                    transition={{ duration: 0.9, delay: 0.3 + i * 0.1, ease: EASE }}
                    style={{ width: `${(s.ore / splitTotal) * 100}%` }}
                    className={clsx("origin-left rounded-full", KIND_SHADE[s.kind])}
                  />
                ))}
              </div>
              <ul className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-[15px]">
                {split.map((s) => (
                  <li key={s.kind} className="flex items-center gap-2 text-white/80">
                    <span className={clsx("h-2 w-2 rounded-full", KIND_SHADE[s.kind])} aria-hidden />
                    {KIND_LABEL[s.kind]}
                    <span className="tabular-nums text-white/50">{watchTime(s.ore, Math.round(s.ore * 60))}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Slide>

        {/* I generi */}
        {topGenre && (
          <Slide id="generi" label="Generi">
            <p className={clsx(sentence, "text-[clamp(1.75rem,5vw,3rem)] text-white/70")}>{you("Il tuo genere è", "Il suo genere è")}</p>
            <FocusPull>
              <p className={clsx(sentence, "mt-1 break-words text-[clamp(3.25rem,13vw,6rem)] leading-[0.95]")}>{topGenre.nome}.</p>
            </FocusPull>
            <p className={clsx(support, "mt-6 max-w-2xl")}>
              <span className="tabular-nums">{number.format(topGenre.percentuale)}%</span> del tempo
              {otherGenres.length > 0 && (
                <>
                  , poi{" "}
                  {otherGenres.map((g, i) => (
                    <span key={g.nome}>
                      {i > 0 && " e "}
                      <span className="font-semibold text-white">{g.nome}</span> <span className="tabular-nums text-white/50">({number.format(g.percentuale)}%)</span>
                    </span>
                  ))}
                </>
              )}
              .
            </p>
          </Slide>
        )}

        {/* In prima fila: il titolo più guardato, che illumina la sala */}
        {first && (
          <Slide
            id="prima-fila"
            label="Il titolo più guardato"
            backdrop={
              first.immagine_poster ? (
                <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
                  <img src={thumb(first.immagine_poster, 640)} alt="" className="h-full w-full scale-125 object-cover opacity-30 blur-3xl" />
                  <div className="absolute inset-0 bg-[radial-gradient(80%_80%_at_30%_50%,transparent,rgba(10,10,11,0.9))]" />
                </div>
              ) : undefined
            }
          >
            <div className="grid items-center gap-10 md:grid-cols-[minmax(0,19rem)_minmax(0,1fr)] md:gap-16">
              <FocusPull className="mx-auto w-48 sm:w-60 md:w-full">
                <Link to={first.absolute_url} className="group block rounded-[10px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80 focus-visible:ring-offset-4 focus-visible:ring-offset-ink">
                  <span className="sr-only">{first.titolo}</span>
                  <div className="relative aspect-[2/3] overflow-hidden rounded-[10px] bg-ink-3 shadow-[0_40px_120px_-30px_rgba(0,0,0,1)] ring-1 ring-white/[0.14] transition duration-500 group-hover:-translate-y-1">
                    {first.immagine_poster && (
                      <img src={thumb(first.immagine_poster, 640)} onError={fallbackToOriginal(first.immagine_poster)} alt="" className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.03]" />
                    )}
                    <div className="keyvisual-reflection pointer-events-none motion-reduce:hidden" />
                  </div>
                </Link>
              </FocusPull>
              <div className="text-center md:text-left">
                <p className={clsx(sentence, "text-[clamp(1.5rem,4vw,2.5rem)] text-white/70")}>In prima fila, tutto l'anno:</p>
                <Link
                  to={first.absolute_url}
                  className={clsx(
                    sentence,
                    "mt-2 block rounded text-[clamp(2.5rem,7vw,5rem)] leading-[0.95] underline-offset-[0.12em] hover:underline hover:decoration-white/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80",
                  )}
                >
                  {first.titolo}
                </Link>
                <p className={clsx(support, "mt-6")}>
                  <span className="font-semibold text-white">{watchTime(first.ore, first.minuti)}</span>
                  {first.episodi > 0 && (
                    <>
                      {" "}
                      e <span className="font-semibold text-white">{first.episodi} {first.episodi === 1 ? "episodio" : "episodi"}</span> fino alla fine
                    </>
                  )}
                  . {KIND_LABEL[first.tipo]}.
                </p>
              </div>
            </div>
          </Slide>
        )}

        {/* Gli altri titoli */}
        {others.length > 0 && (
          <Slide id="altri" label="Gli altri titoli">
            <FocusPull>
              <h2 className={clsx(sentence, "text-[clamp(2rem,6vw,3.5rem)] leading-tight")}>Subito dietro.</h2>
            </FocusPull>
            <ol className="mt-8 divide-y divide-white/[0.08] border-y border-white/[0.08]">
              {others.map((t, i) => (
                <li key={`${t.tipo}-${t.id}`}>
                  <Link to={t.absolute_url} className="group flex items-center gap-4 py-3.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white/80 sm:gap-5">
                    <span className="w-6 text-right font-display text-xl font-semibold tabular-nums text-white/35 sm:w-8 sm:text-2xl">{i + 2}</span>
                    <span className="relative h-[4.5rem] w-12 shrink-0 overflow-hidden rounded-md bg-ink-3 ring-1 ring-white/10 sm:h-20 sm:w-[3.4rem]">
                      {t.immagine_poster && <img src={thumb(t.immagine_poster, 160)} onError={fallbackToOriginal(t.immagine_poster)} alt="" loading="lazy" className="h-full w-full object-cover" />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-display text-[clamp(1.15rem,3vw,1.75rem)] font-semibold tracking-[-0.02em] text-white/90 transition group-hover:text-white">{t.titolo}</span>
                      <span className="text-[13px] text-white/45">{KIND_LABEL[t.tipo]}</span>
                    </span>
                    <span className="shrink-0 text-right text-[15px] tabular-nums text-white/65 sm:text-lg">{watchTime(t.ore, t.minuti)}</span>
                  </Link>
                </li>
              ))}
            </ol>
          </Slide>
        )}

        {/* I mesi (dal 2027) */}
        {recap.mese_top && recap.mesi.length > 1 && (
          <Slide id="mesi" label="Mesi">
            <p className={clsx(sentence, "text-[clamp(1.75rem,5vw,3rem)] text-white/70")}>{you("Il mese in cui hai guardato di più:", "Il mese in cui ha guardato di più:")}</p>
            <FocusPull>
              <p className={clsx(sentence, "mt-1 text-[clamp(3.5rem,13vw,6rem)] capitalize leading-[0.95]")}>{MONTHS[recap.mese_top.mese - 1]}.</p>
            </FocusPull>
            <p className={clsx(support, "mt-4")}>{number.format(recap.mese_top.ore)} ore in un mese.</p>
            <div className="mt-10 flex h-36 items-end gap-1.5 sm:gap-3" aria-hidden>
              {Array.from({ length: 12 }, (_, i) => {
                const ore = recap.mesi.find((m) => m.mese === i + 1)?.ore ?? 0;
                const top = i + 1 === recap.mese_top?.mese;
                return (
                  <div key={i} className="flex h-full flex-1 flex-col justify-end">
                    <motion.div
                      initial={{ scaleY: 0 }}
                      whileInView={{ scaleY: 1 }}
                      viewport={{ once: true }}
                      transition={{ duration: 0.8, delay: 0.2 + i * 0.04, ease: EASE }}
                      style={{ height: `${Math.max(2, (ore / maxMonth) * 100)}%` }}
                      className={clsx("origin-bottom rounded-t-[4px]", top ? "bg-white" : "bg-white/20")}
                    />
                    <span className={clsx("mt-2 text-center text-[11px] uppercase", top ? "text-white" : "text-white/40")}>{MONTHS[i].slice(0, 3)}</span>
                  </div>
                );
              })}
            </div>
          </Slide>
        )}

        {/* Commenti e badge */}
        {(recap.commenti > 0 || recap.badge.length > 0) && (
          <Slide id="community" label="Commenti e badge">
            {recap.commenti > 0 && (
              <>
                <p className={clsx(sentence, "text-[clamp(1.75rem,5vw,3rem)] text-white/70")}>
                  Nel <Year>{recap.anno}</Year> {you("hai scritto", "ha scritto")}
                </p>
                <FocusPull>
                  <p className={clsx(figure, "mt-1 text-[clamp(4.5rem,20vw,9rem)]")}>
                    <CountUp value={recap.commenti} />
                    <span className="ml-[0.2em] text-[0.45em] tracking-[-0.03em]">{recap.commenti === 1 ? "commento" : "commenti"}</span>
                  </p>
                </FocusPull>
              </>
            )}
            {recap.badge.length > 0 && (
              <div className={recap.commenti > 0 ? "mt-14" : ""}>
                <h2 className={clsx(sentence, "text-[clamp(1.5rem,4vw,2.25rem)] text-white/80")}>
                  {recap.commenti > 0 ? `E ${you("hai", "ha")}` : you("Hai", "Ha")} {recap.badge.length === 1 ? "preso un badge" : `preso ${recap.badge.length} badge`}.
                </h2>
                <ul className="mt-6 flex flex-wrap gap-x-6 gap-y-5">
                  {recap.badge.map((b) => {
                    const info = badgeInfo(b.badge, b.livello);
                    return (
                      <li key={`${b.badge}-${b.livello}`} className="flex w-24 flex-col items-center text-center sm:w-28">
                        <BadgeMedal badge={b.badge} tier={b.livello} size={76} decorative />
                        <span className="mt-3 text-[13px] font-medium text-white/80">{info?.label ?? b.badge}</span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </Slide>
        )}

        {/* Il biglietto */}
        <Slide id="biglietto" label="Il biglietto">
          <div className="grid items-center gap-8 sm:gap-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] lg:gap-16">
            <div className="lg:order-2">
              <FocusPull>
                <Ticket recap={recap} />
              </FocusPull>
            </div>
            <div className="lg:order-1">
              <h2 className={clsx(sentence, "text-[clamp(2.25rem,7vw,5rem)] leading-[0.95]")}>{mine ? "Fine primo tempo." : `Il biglietto di ${recap.utente.user}.`}</h2>
              <p className={clsx(support, "mt-4 max-w-lg sm:mt-5")}>
                {mine ? "Questo è il tuo biglietto dell'anno. Il secondo tempo comincia quando premi play." : `Ecco cosa ha guardato nel ${recap.anno}.`}
              </p>
              {mine ? (
                <ShareControls recap={recap} />
              ) : (
                <div className="mt-8 flex flex-wrap gap-2">
                  <Link to={isLogged ? "/riepilogo" : "/registrati"} className={clsx(primaryButtonClass, "h-12 px-6 text-[15px] uppercase tracking-[0.04em] sm:h-[3.25rem]")}>
                    <Clapperboard className="h-[18px] w-[18px]" aria-hidden />
                    {isLogged ? "Guarda il tuo riepilogo" : "Iscriviti e crea il tuo"}
                  </Link>
                  <Link to={`/utente/${encodeURIComponent(recap.utente.user)}`} className={clsx(secondaryButtonClass, "uppercase tracking-[0.04em]")}>
                    Profilo di {recap.utente.user}
                  </Link>
                </div>
              )}
            </div>
          </div>
        </Slide>
      </main>
    </MotionConfig>
  );
}
