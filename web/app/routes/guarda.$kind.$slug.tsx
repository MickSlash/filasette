import { json, type LoaderFunctionArgs, type MetaFunction } from "@remix-run/node";
import { Link, useLoaderData, useLocation, useNavigate } from "@remix-run/react";
import { AlertTriangle, ArrowLeft, Check, ChevronLeft, ChevronRight, Play, SkipForward, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import clsx from "clsx";
import { CastButtons, CastOverlay, embedWithApi, usePeerTubeCast } from "~/components/PeerTubeCast";
import VideoPlayer from "~/components/VideoTrailer";
import type { ProgressInfo } from "~/routes/api.progress";
import { apiFetch } from "~/utils/lcApi.server";
import { getToken } from "~/utils/session.server";
import { fallbackToOriginal, thumb, thumbSrcSet } from "~/utils/img";
import type { StreamingLink } from "~/types/streaming";

type Links = StreamingLink[];
type RawEpisode = { id: number; numero_episodio?: number; nome_episodio?: string; titolo?: string; streaming_link?: Links; thumbnail?: string | null };
type RawSeason = { numero_stagione: number; stagione?: RawEpisode[]; stagione_speciali?: RawEpisode[] };
type RawMedia = {
  id: number;
  titolo: string;
  absolute_url: string;
  immagine_background?: string | null;
  immagine_poster?: string | null;
  streaming_link?: Links;
  animestagioni?: RawSeason[];
  seriestagioni?: RawSeason[];
};

/** Una sorgente del video: il link e il nome ("Filasette" o l'etichetta `provider` data dalle API) */
type Source = { src: string; label: string; iframe: boolean };
/** Episodio riproducibile. Gli speciali degli anime stanno in un'altra tabella: id distinti (?s=) */
type Playable = { id: number; special: boolean; label: string; name: string; sources: Source[]; thumbnail: string | null };
/** Voce dell'elenco degli episodi accanto al player */
type EpisodeItem = { key: string; href: string; label: string; name: string; thumbnail: string | null; current: boolean; percent: number; done: boolean };
type TitleProgress = { film?: ProgressInfo | null; episodi?: Record<string, ProgressInfo>; speciali?: Record<string, ProgressInfo> };

const COUNTDOWN_SECONDS = 8;
/** Episodi che partono da soli di fila senza nessuna interazione, poi si chiede "Stai ancora guardando?" */
const MAX_AUTO_ADVANCE = 3;
const AUTO_KEY = "lc-avanti-automatico";
/** Riproduzione continua senza nessuna interazione: poi pausa e "Stai ancora guardando?" */
const IDLE_LIMIT_MS = 90 * 60 * 1000;
/** Stato di navigazione che chiede di far partire subito il video (cambio episodio mentre si guarda) */
const AUTOPLAY_STATE = { autoplay: true };
/** Sorgente scelta, ricordata per episodio (e per titolo, come ripiego) */
const SOURCE_KEY = "lc-sorgente:";

/** Tutti i link di un video come sorgenti: il primo è Filasette, gli eventuali altri hanno `provider`. */
function sourcesOf(links?: Links): Source[] {
  return (links ?? [])
    .filter((l) => Boolean(l.link_embedded))
    .map((l) => ({ src: l.link_embedded, label: l.provider?.trim() || "Filasette", iframe: Boolean(l.iframe) }));
}

function autoCount() {
  try {
    return Number(sessionStorage.getItem(AUTO_KEY)) || 0;
  } catch {
    return 0;
  }
}
function setAutoCount(value: number) {
  try {
    sessionStorage.setItem(AUTO_KEY, String(value));
  } catch {
    // archiviazione non disponibile: si chiede solo dopo ogni episodio, come senza contatore
  }
}

export const meta: MetaFunction<typeof loader> = ({ data }) => [
  { title: data ? `${data.heading}${data.episode ? ` · ${data.episode.label}` : ""} | Filasette` : "Guarda | Filasette" },
  { name: "robots", content: "noindex" },
];

/** Episodi riproducibili in ordine: stagioni normali, poi speciali (stagione 0 ed extra). */
function playableEpisodes(seasons: RawSeason[]): Playable[] {
  const sorted = [...seasons].sort((a, b) => a.numero_stagione - b.numero_stagione);
  const out: Playable[] = [];
  for (const season of sorted.filter((s) => s.numero_stagione !== 0)) {
    for (const ep of [...(season.stagione ?? [])].sort((a, b) => (a.numero_episodio ?? 0) - (b.numero_episodio ?? 0))) {
      const sources = sourcesOf(ep.streaming_link);
      if (sources.length) out.push({ id: ep.id, special: false, label: `S${season.numero_stagione} · E${ep.numero_episodio}`, name: ep.nome_episodio || "Episodio", sources, thumbnail: ep.thumbnail ?? null });
    }
  }
  // Stagione 0: episodi normali usati come speciali
  for (const ep of sorted.filter((s) => s.numero_stagione === 0).flatMap((s) => s.stagione ?? [])) {
    const sources = sourcesOf(ep.streaming_link);
    if (sources.length) out.push({ id: ep.id, special: false, label: "Speciale", name: ep.nome_episodio || ep.titolo || "Speciale", sources, thumbnail: ep.thumbnail ?? null });
  }
  for (const ep of sorted.flatMap((s) => s.stagione_speciali ?? [])) {
    const sources = sourcesOf(ep.streaming_link);
    if (sources.length) out.push({ id: ep.id, special: true, label: "Speciale", name: ep.titolo || ep.nome_episodio || "Speciale", sources, thumbnail: ep.thumbnail ?? null });
  }
  return out;
}

const hrefOf = (ep: Playable) => `?${ep.special ? "s" : "e"}=${ep.id}`;

export async function loader({ params, request }: LoaderFunctionArgs) {
  const kind = params.kind;
  if (kind !== "film" && kind !== "anime" && kind !== "serietv") throw new Response("Non trovato", { status: 404 });
  const token = await getToken(request);
  const response = await apiFetch(`${kind}/${params.slug}/`, { token, signal: request.signal });
  if (response.status === 404) throw new Response("Titolo non trovato", { status: 404 });
  if (!response.ok) throw new Response("Il video non è disponibile in questo momento.", { status: 502 });
  const media = (await response.json()) as RawMedia;

  // Avanzamento dell'utente su questo titolo (per riprendere e per le barre degli episodi)
  let progress: TitleProgress = {};
  if (token) {
    try {
      const res = await apiFetch(`progresso/${kind}/${media.id}/`, { token, signal: request.signal, timeoutMs: 5000 });
      if (res.ok) progress = (await res.json()) as TitleProgress;
    } catch {
      // senza avanzamento si parte dall'inizio
    }
  }

  const base = {
    kind,
    mediaId: media.id,
    heading: media.titolo,
    backHref: media.absolute_url,
    poster: media.immagine_background ?? media.immagine_poster ?? null,
    isLogged: Boolean(token),
  };

  if (kind === "film") {
    const sources = sourcesOf(media.streaming_link);
    if (!sources.length) throw new Response("Il video di questo film non è ancora disponibile.", { status: 404 });
    const film = progress.film;
    return json({
      ...base,
      sources,
      sourceKey: `film:${media.id}`,
      startAt: film && !film.completato ? film.tempo : 0,
      episode: null,
      episodes: [] as EpisodeItem[],
      prev: null,
      next: null,
    });
  }

  const episodes = playableEpisodes((kind === "anime" ? media.animestagioni : media.seriestagioni) ?? []);
  if (!episodes.length) throw new Response("Nessun episodio disponibile.", { status: 404 });
  const progressOf = (ep: Playable) => (ep.special ? progress.speciali : progress.episodi)?.[String(ep.id)];

  const url = new URL(request.url);
  const wantedEpisode = Number(url.searchParams.get("e"));
  const wantedSpecial = Number(url.searchParams.get("s"));
  let index = episodes.findIndex((ep) => (wantedSpecial ? ep.special && ep.id === wantedSpecial : !ep.special && ep.id === wantedEpisode));
  if (index < 0) {
    // Nessun episodio indicato: il primo non ancora finito (o il primo in assoluto)
    index = Math.max(0, episodes.findIndex((ep) => !progressOf(ep)?.completato));
  }
  const episode = episodes[index];
  const current = progressOf(episode);
  const link = (ep?: Playable) => (ep ? { href: hrefOf(ep), label: ep.label, name: ep.name } : null);

  return json({
    ...base,
    sources: episode.sources,
    sourceKey: `${kind}:${episode.special ? "s" : "e"}${episode.id}`,
    poster: episode.thumbnail ?? base.poster,
    startAt: current && !current.completato ? current.tempo : 0,
    episode: { id: episode.id, special: episode.special, label: episode.label, name: episode.name },
    episodes: episodes.map((ep, i): EpisodeItem => {
      const p = progressOf(ep);
      return { key: `${ep.special ? "s" : "e"}${ep.id}`, href: hrefOf(ep), label: ep.label, name: ep.name, thumbnail: ep.thumbnail, current: i === index, percent: p?.percentuale ?? 0, done: Boolean(p?.completato) };
    }),
    prev: link(episodes[index - 1]),
    next: link(episodes[index + 1]),
  });
}

/** Salva l'avanzamento (keepalive: arriva anche se la pagina si sta chiudendo). */
function saveProgress(body: { tipo: string; id: number; speciale: boolean; tempo: number; durata: number }) {
  fetch("/api/progress", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), keepalive: true }).catch(() => {});
}

export default function WatchPage() {
  const { kind, mediaId, heading, backHref, poster, sources, sourceKey, startAt, episode, episodes, prev, next, isLogged } = useLoaderData<typeof loader>();
  const navigate = useNavigate();
  const location = useLocation();
  // Aprendo la pagina il video NON parte da solo: parte con il play. Parte subito solo cambiando
  // episodio mentre si sta già guardando (elenco, successivo, conto alla rovescia)
  const autoPlay = Boolean((location.state as { autoplay?: boolean } | null)?.autoplay);
  const playerBoxRef = useRef<HTMLDivElement>(null);

  // Sorgente del video: la prima (Filasette) o quella scelta l'ultima volta per questo episodio/titolo.
  // Le sorgenti che non partono restano segnate, così si vede quale provare.
  const [sourceIndex, setSourceIndex] = useState(0);
  const [failedSources, setFailedSources] = useState<number[]>([]);
  const [resumeAt, setResumeAt] = useState<number | null>(null);
  const [switchedSource, setSwitchedSource] = useState(false);
  // Avviso del cambio automatico: "SERVER 1 non è partito, ora SERVER 2"
  const [autoSwitched, setAutoSwitched] = useState<{ from: number; to: number } | null>(null);
  // Ultimo punto riprodotto e se il video stava andando: servono al cambio automatico
  const lastTime = useRef(0);
  const titleSourceKey = `${SOURCE_KEY}${kind}:${mediaId}`;
  useEffect(() => {
    let index = 0;
    try {
      const saved = localStorage.getItem(`${SOURCE_KEY}${sourceKey}`) ?? localStorage.getItem(titleSourceKey);
      const found = sources.findIndex((s) => s.label === saved);
      if (found >= 0) index = found;
    } catch {
      // archiviazione non disponibile: si parte dalla prima sorgente
    }
    setSourceIndex(index);
    setFailedSources([]);
    setResumeAt(null);
    setSwitchedSource(false);
    setAutoSwitched(null);
    lastTime.current = 0;
    // sources cambia insieme a sourceKey (stesso episodio = stesse sorgenti)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sourceKey]);
  const src = (sources[sourceIndex] ?? sources[0]).src;
  // Server che si apre nel player del suo sito (es. PeerTube): l'avanzamento arriva dall'iframe
  const iframe = (sources[sourceIndex] ?? sources[0]).iframe;
  // Il player usa le API del browser (MediaSource): si monta solo sul client
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const peertubeFrame = useRef<HTMLIFrameElement>(null);
  const pausePeerTube = useRef<(() => void) | null>(null);

  // Barra dell'episodio in corso aggiornata mentre si guarda
  const [livePercent, setLivePercent] = useState<number | null>(null);
  const [countdown, setCountdown] = useState<number | null>(null);
  // "Stai ancora guardando?": dopo troppi episodi partiti da soli ("next") o dopo troppo tempo
  // di riproduzione senza interazioni ("idle", il video viene messo in pausa)
  const [stillWatching, setStillWatching] = useState<null | "next" | "idle">(null);
  useEffect(() => {
    setLivePercent(null);
    setCountdown(null);
    setStillWatching(null);
  }, [src]);

  // Qualsiasi interazione azzera il conto degli episodi partiti da soli e il tempo senza interazioni
  const lastInteraction = useRef(Date.now());
  useEffect(() => {
    const reset = () => {
      setAutoCount(0);
      lastInteraction.current = Date.now();
    };
    const events = ["pointerdown", "keydown", "wheel", "touchstart"] as const;
    events.forEach((name) => window.addEventListener(name, reset, { passive: true }));
    return () => events.forEach((name) => window.removeEventListener(name, reset));
  }, []);

  const goNext = useCallback(() => {
    if (next) navigate(next.href, { replace: true, state: AUTOPLAY_STATE });
  }, [navigate, next]);

  const video = () => playerBoxRef.current?.querySelector("video") ?? null;

  // Cambio di sorgente: riparte dallo stesso punto e ricorda la scelta
  const chooseSource = (index: number) => {
    if (index === sourceIndex) return;
    const current = Math.max(video()?.currentTime ?? 0, lastTime.current);
    if (current > 5) setResumeAt(current);
    setSwitchedSource(true);
    setAutoSwitched(null);
    setSourceIndex(index);
    try {
      localStorage.setItem(`${SOURCE_KEY}${sourceKey}`, sources[index].label);
      localStorage.setItem(titleSourceKey, sources[index].label);
    } catch {
      // ignorato: la scelta vale comunque per questa visione
    }
  };

  // Una sorgente non parte (o si interrompe): si passa da soli alla prossima non ancora provata,
  // dallo stesso punto. La scelta automatica non viene ricordata: la prossima volta si riprova
  // quella preferita. Se non ne resta nessuna, il player mostra l'errore.
  const onSourceError = () => {
    const failed = failedSources.includes(sourceIndex) ? failedSources : [...failedSources, sourceIndex];
    setFailedSources(failed);
    const nextIndex = sources.map((_, i) => (sourceIndex + 1 + i) % sources.length).find((i) => !failed.includes(i));
    if (nextIndex === undefined) return;
    const current = Math.max(video()?.currentTime ?? 0, lastTime.current);
    if (current > 5) setResumeAt(current);
    // Riparte da solo solo se si stava già guardando (o si era appena premuto play)
    const player = video();
    setSwitchedSource(autoPlay || switchedSource || lastTime.current > 0 || (player !== null && !player.paused));
    setAutoSwitched({ from: sourceIndex, to: nextIndex });
    setSourceIndex(nextIndex);
  };

  const onProgress = useCallback(
    (time: number, duration: number) => {
      lastTime.current = time;
      setLivePercent(Math.min(100, (time / duration) * 100));
      // Troppo tempo senza toccare nulla: la pagina potrebbe essere rimasta aperta da sola
      if (Date.now() - lastInteraction.current > IDLE_LIMIT_MS) {
        video()?.pause();
        pausePeerTube.current?.();
        setStillWatching("idle");
      }
      if (!isLogged) return;
      saveProgress({ tipo: kind, id: episode ? episode.id : mediaId, speciale: Boolean(episode?.special), tempo: time, durata: duration });
    },
    [isLogged, kind, episode, mediaId],
  );

  // Fine episodio: conto alla rovescia verso il successivo (annullabile). Dopo qualche episodio
  // partito da solo senza interazioni ci si ferma: la pagina potrebbe essere rimasta aperta da sola
  const onEnded = useCallback(() => {
    if (!next) return;
    if (autoCount() >= MAX_AUTO_ADVANCE) setStillWatching("next");
    else setCountdown(COUNTDOWN_SECONDS);
  }, [next]);

  // AirPlay, Chromecast e "Continua a guardare" sul server PeerTube
  const cast = usePeerTubeCast({
    src: mounted && iframe ? src : null,
    title: episode ? `${heading} · ${episode.name}` : heading,
    poster,
    startAt: resumeAt ?? startAt,
    frameRef: peertubeFrame,
    onProgress,
    onEnded,
  });
  pausePeerTube.current = cast.pauseEmbed;

  useEffect(() => {
    if (countdown === null) return;
    if (countdown <= 0) {
      // Prima si ferma il conto: altrimenti, cambiato l'episodio, "successivo" punta già al prossimo
      // e il conto (ancora a zero) farebbe saltare un episodio
      setCountdown(null);
      setAutoCount(autoCount() + 1);
      goNext();
      return;
    }
    const t = window.setTimeout(() => setCountdown((c) => (c === null ? null : c - 1)), 1000);
    return () => window.clearTimeout(t);
  }, [countdown, goNext]);

  // N: episodio successivo (da qualsiasi punto della pagina)
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== "n" || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return;
      goNext();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [goNext]);

  // L'episodio in corso resta in vista nell'elenco (scorre solo l'elenco, non la pagina)
  const listRef = useRef<HTMLOListElement>(null);
  useEffect(() => {
    const list = listRef.current;
    const item = list?.querySelector<HTMLElement>("[aria-current='true']");
    if (list && item) list.scrollTop = item.offsetTop - list.clientHeight / 2 + item.clientHeight / 2;
  }, [src]);

  const navButton =
    "inline-flex h-10 items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.04] px-4 text-sm font-semibold text-white transition hover:border-white/25 hover:bg-white/[0.08] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80";

  return (
    <main className="min-h-[100svh] bg-ink pb-20 pt-20 sm:pt-24">
      <div className={clsx("mx-auto w-full max-w-page px-4 sm:px-8 lg:px-12", episodes.length > 0 && "lg:grid lg:grid-cols-[minmax(0,1fr)_360px] lg:gap-8")}>
        <div className="min-w-0">
          <Link to={backHref} className="mb-4 inline-flex items-center gap-1.5 rounded text-sm font-medium text-white/55 transition hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80">
            <ArrowLeft className="h-4 w-4" aria-hidden />
            Torna alla scheda
          </Link>

          <div ref={playerBoxRef} className="relative aspect-video w-full overflow-hidden rounded-xl bg-black shadow-[0_40px_120px_-40px_rgba(0,0,0,1)] ring-1 ring-line">
            {mounted && iframe ? (
              <iframe
                ref={peertubeFrame}
                key={src}
                src={embedWithApi(src, resumeAt ?? startAt)}
                title={episode ? `${heading} · ${episode.name}` : heading}
                // I permessi valgono per l'origine del src: serve l'indirizzo diretto
                // dell'istanza PeerTube, altrimenti niente schermo intero
                allow="autoplay; fullscreen; picture-in-picture"
                allowFullScreen
                // Come l'iframe proposto da PeerTube: script e stessa origine per il suo player
                sandbox="allow-same-origin allow-scripts allow-popups allow-forms"
                referrerPolicy="origin"
                className="absolute inset-0 h-full w-full border-0"
              />
            ) : mounted ? (
              <VideoPlayer
                key={src}
                src={src}
                title={episode ? `${heading} · ${episode.name}` : heading}
                poster={poster ?? undefined}
                autoPlay={autoPlay || switchedSource}
                autoFocus
                startAt={resumeAt ?? startAt}
                errorMessage={sources.length > 1 ? "Nessun server disponibile al momento. Riprova più tardi." : undefined}
                onError={onSourceError}
                onProgress={onProgress}
                onEnded={onEnded}
                airplay
              />
            ) : (
              poster && <img src={poster} alt="" className="h-full w-full object-cover opacity-40" />
            )}

            <CastOverlay cast={cast} />

            {stillWatching && (stillWatching === "idle" || next) && (
              <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/80 p-6 backdrop-blur-sm" role="dialog" aria-label="Stai ancora guardando?">
                <div className="w-full max-w-sm text-center">
                  <p className="font-display text-2xl font-semibold tracking-[-0.02em] text-white">Stai ancora guardando?</p>
                  <p className="mt-2 text-sm text-white/55">
                    {stillWatching === "idle" ? "Abbiamo messo in pausa: riprendi quando vuoi." : `Il prossimo è ${next?.label} · ${next?.name}`}
                  </p>
                  <div className="mt-6 flex justify-center gap-2">
                    <Link to={backHref} className={navButton}>
                      Torna alla scheda
                    </Link>
                    <button
                      type="button"
                      autoFocus
                      onClick={() => {
                        setAutoCount(0);
                        lastInteraction.current = Date.now();
                        if (stillWatching === "idle") {
                          setStillWatching(null);
                          video()?.play().catch(() => {});
                        } else goNext();
                      }}
                      className={clsx(navButton, "border-white bg-white text-ink hover:border-white/90 hover:bg-white/90")}
                    >
                      <Play className="h-4 w-4 fill-current" aria-hidden />
                      Continua a guardare
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Fine episodio: il successivo parte da solo dopo qualche secondo */}
            {countdown !== null && next && (
              <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/75 p-6 backdrop-blur-sm" role="dialog" aria-label="Episodio successivo">
                <div className="w-full max-w-sm text-center">
                  <p className="text-[11px] font-semibold uppercase tracking-eyebrow text-white/50">Episodio successivo</p>
                  <p className="mt-2 font-display text-xl font-semibold tracking-[-0.02em] text-white">
                    {next.label} · {next.name}
                  </p>
                  <div className="mx-auto mt-5 h-1 w-48 overflow-hidden rounded-full bg-white/15">
                    <div className="h-full bg-white transition-[width] duration-1000 ease-linear" style={{ width: `${((COUNTDOWN_SECONDS - countdown) / COUNTDOWN_SECONDS) * 100}%` }} />
                  </div>
                  <p className="mt-2 text-sm tabular-nums text-white/55" aria-live="polite">
                    Parte tra {countdown} {countdown === 1 ? "secondo" : "secondi"}
                  </p>
                  <div className="mt-5 flex justify-center gap-2">
                    <button type="button" onClick={() => setCountdown(null)} className={navButton}>
                      <X className="h-4 w-4" aria-hidden />
                      Annulla
                    </button>
                    <button type="button" onClick={goNext} autoFocus className={clsx(navButton, "border-white bg-white text-ink hover:border-white/90 hover:bg-white/90")}>
                      <Play className="h-4 w-4 fill-current" aria-hidden />
                      Guarda ora
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          <CastButtons cast={cast} />

          {/* Più sorgenti per lo stesso video: si sceglie quale usare */}
          {sources.length > 1 && (
            <div className="mt-3">
              <div role="radiogroup" aria-label="Sorgente del video" className="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1 py-1">
                {sources.map((source, index) => {
                  const active = index === sourceIndex;
                  const failed = failedSources.includes(index);
                  return (
                    <button
                      key={`${index}-${source.src}`}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => chooseSource(index)}
                      title={failed ? "Questa sorgente non è partita: provane un'altra" : undefined}
                      className={clsx(
                        "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border px-3 text-[13px] font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80",
                        active ? "border-white bg-white text-ink" : "border-white/15 text-white/70 hover:border-white/30 hover:text-white",
                        failed && !active && "opacity-60",
                      )}
                    >
                      {/* Solo il numero: il nome della sorgente non si mostra */}
                      <span className="font-semibold uppercase tracking-[0.06em] tabular-nums">Server {index + 1}</span>
                      {failed && <AlertTriangle className={clsx("h-3.5 w-3.5", active ? "text-amber-600" : "text-amber-400")} aria-label="Non disponibile" />}
                    </button>
                  );
                })}
              </div>
              {failedSources.includes(sourceIndex) ? (
                <p role="status" className="mt-1.5 text-[13px] text-amber-300/90">
                  Nessun server è partito: riprova più tardi o scegline uno a mano.
                </p>
              ) : (
                autoSwitched && (
                  <p role="status" className="mt-1.5 text-[13px] text-white/55">
                    Server {autoSwitched.from + 1} non disponibile: passato al Server {autoSwitched.to + 1}.
                  </p>
                )
              )}
            </div>
          )}

          <div className="mt-6 flex flex-col gap-4 border-b border-line pb-6 sm:flex-row sm:items-end sm:justify-between">
            <div className="min-w-0">
              {episode && <p className="mb-2 text-[11px] font-semibold uppercase tracking-eyebrow text-white/45">{episode.label}</p>}
              <h1 className="font-display text-[1.6rem] font-semibold leading-tight tracking-[-0.02em] text-white sm:text-[2rem]">{heading}</h1>
              {episode && <p className="mt-1.5 text-[15px] text-white/60">{episode.name}</p>}
              {startAt > 5 && !autoPlay && (
                <p className="mt-2 text-[13px] tabular-nums text-white/45">
                  Riprendi da {Math.floor(startAt / 60)}:{String(Math.floor(startAt % 60)).padStart(2, "0")}
                </p>
              )}
            </div>
            {(prev || next) && (
              <nav aria-label="Episodi" className="flex shrink-0 gap-2">
                {prev && (
                  <Link to={prev.href} replace state={AUTOPLAY_STATE} className={navButton} title={prev.name}>
                    <ChevronLeft className="h-4 w-4" aria-hidden />
                    {prev.label}
                  </Link>
                )}
                {next && (
                  <Link to={next.href} replace state={AUTOPLAY_STATE} className={clsx(navButton, "border-white bg-white text-ink hover:border-white/90 hover:bg-white/90")} title={`${next.name} (N)`}>
                    {next.label}
                    <ChevronRight className="h-4 w-4" aria-hidden />
                  </Link>
                )}
              </nav>
            )}
          </div>

          {/* Nel player di PeerTube (iframe) le scorciatoie del sito non valgono */}
          <p className={clsx("mt-4 hidden text-[12px] text-white/35", !iframe && "sm:block")}>
            Scorciatoie: <Kbd>Spazio</Kbd> pausa · <Kbd>←</Kbd> <Kbd>→</Kbd> 5 secondi · <Kbd>↑</Kbd> <Kbd>↓</Kbd> volume · <Kbd>F</Kbd> schermo intero · <Kbd>M</Kbd> muto · <Kbd>Z</Kbd> riempi
            {next && (
              <>
                {" "}
                · <Kbd>N</Kbd> episodio successivo
              </>
            )}
          </p>
        </div>

        {episodes.length > 0 && (
          <aside aria-labelledby="episodi-title" className="mt-10 lg:sticky lg:top-24 lg:mt-[2.25rem] lg:self-start">
            <div className="flex items-baseline justify-between border-b border-line pb-3">
              <h2 id="episodi-title" className="font-display text-lg font-semibold tracking-[-0.02em] text-white">
                Episodi
              </h2>
              <span className="text-[13px] tabular-nums text-white/40">{episodes.length}</span>
            </div>
            <ol ref={listRef} className="relative mt-2 max-h-[70vh] space-y-1 overflow-y-auto pr-1 [scrollbar-width:thin] lg:max-h-[calc(100svh-11rem)]">
              {episodes.map((ep) => {
                const percent = ep.current && livePercent !== null ? Math.max(livePercent, ep.done ? 100 : 0) : ep.done ? 100 : ep.percent;
                return (
                  <li key={ep.key}>
                    <Link
                      to={ep.href}
                      replace
                      state={AUTOPLAY_STATE}
                      aria-current={ep.current}
                      className={clsx(
                        "group flex gap-3 rounded-xl p-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80",
                        ep.current ? "bg-white/[0.08]" : "hover:bg-white/[0.04]",
                      )}
                    >
                      <span className="relative aspect-video w-32 shrink-0 overflow-hidden rounded-lg bg-ink-3 ring-1 ring-line">
                        {ep.thumbnail ? (
                          <img src={thumb(ep.thumbnail, 240)} onError={fallbackToOriginal(ep.thumbnail)} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" />
                        ) : (
                          <span className="flex h-full items-center justify-center text-[11px] text-white/30">{ep.label}</span>
                        )}
                        {ep.current && (
                          <span className="absolute inset-0 flex items-center justify-center bg-black/45">
                            <Play className="h-5 w-5 fill-white text-white" aria-hidden />
                          </span>
                        )}
                        {percent > 0 && (
                          <span className="absolute inset-x-0 bottom-0 h-[3px] bg-white/20">
                            <span className={clsx("block h-full", ep.done && !ep.current ? "bg-white/60" : "bg-primary")} style={{ width: `${percent}%` }} />
                          </span>
                        )}
                      </span>
                      <span className="min-w-0 flex-1 py-0.5">
                        <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-white/40">
                          {ep.label}
                          {ep.done && <Check className="h-3 w-3 text-white/60" aria-label="Visto" />}
                        </span>
                        <span className={clsx("mt-1 line-clamp-2 text-[13px] leading-snug", ep.current ? "font-medium text-white" : "text-white/70 group-hover:text-white")}>{ep.name}</span>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ol>
            {next && (
              <button type="button" onClick={goNext} className={clsx(navButton, "mt-4 w-full justify-center lg:hidden")}>
                <SkipForward className="h-4 w-4" aria-hidden />
                Episodio successivo
              </button>
            )}
          </aside>
        )}
      </div>
    </main>
  );
}

function Kbd({ children }: { children: React.ReactNode }) {
  return <kbd className="rounded border border-white/10 px-1 py-px font-sans text-[11px] text-white/50">{children}</kbd>;
}
