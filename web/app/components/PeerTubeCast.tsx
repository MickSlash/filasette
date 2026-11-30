import { Airplay, Cast, Square } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { toast } from "sonner";

/**
 * AirPlay e Chromecast per il server PeerTube. Il suo player è un iframe di un altro dominio: i
 * pulsanti stanno sotto e trasmettono direttamente la playlist HLS del video. Dall'iframe si legge
 * la posizione: serve a partire dallo stesso punto sulla TV e a salvare "Continua a guardare".
 */

type Target = "airplay" | "chromecast";
type Active = { target: Target; device: string };
type EmbedStatus = { position?: number; duration?: number | null; playbackState?: string };

const CAST_SDK = "https://www.gstatic.com/cv/js/sender/v1/cast_sender.js?loadCastFramework=1";
const HLS_TYPE = "application/vnd.apple.mpegurl";
const EMBED_SCOPE = "peertube";
/** Ogni quanto si salva l'avanzamento */
const PROGRESS_EVERY_MS = 10_000;

/* eslint-disable @typescript-eslint/no-explicit-any -- le API di Cast e di Safari non hanno tipi nel progetto */
type AirplayVideo = HTMLVideoElement & {
  webkitShowPlaybackTargetPicker: () => void;
  webkitCurrentPlaybackTargetIsWireless: boolean;
};

/** Indirizzo dell'iframe con l'API di PeerTube attiva e, se c'è, il punto da cui riprendere. */
export function embedWithApi(src: string, startAt = 0) {
  try {
    const url = new URL(src);
    url.searchParams.set("api", "1");
    if (startAt > 5) url.searchParams.set("start", String(Math.floor(startAt)));
    return url.toString();
  } catch {
    return src;
  }
}

/** Playlist HLS del video: il file in `files` può essere solo audio, quella ha sempre l'immagine. */
async function videoInfo(embedUrl: string, signal: AbortSignal): Promise<{ playlist: string | null; duration: number }> {
  const url = new URL(embedUrl);
  const id = url.pathname.match(/\/videos\/embed\/([^/?#]+)/)?.[1];
  if (!id) return { playlist: null, duration: 0 };
  const response = await fetch(`${url.origin}/api/v1/videos/${id}`, { signal });
  if (!response.ok) return { playlist: null, duration: 0 };
  const video = (await response.json()) as { duration?: number; streamingPlaylists?: { playlistUrl?: string }[] };
  return { playlist: video.streamingPlaylists?.[0]?.playlistUrl ?? null, duration: video.duration ?? 0 };
}

/**
 * Client minimo del canale `postMessage` dell'iframe di PeerTube. La posizione si legge dagli
 * eventi `playbackStatusUpdate`: il metodo `getCurrentPosition` in PeerTube 8.3 risponde con un errore.
 */
function connectEmbed(frame: HTMLIFrameElement, onStatus: (status: EmbedStatus) => void, onEnded: () => void) {
  const origin = new URL(frame.src).origin;
  const pending = new Map<number, (result: unknown) => void>();
  const queue: Record<string, unknown>[] = [];
  let ready = false;
  let nextId = 1;
  const post = (message: Record<string, unknown>) => frame.contentWindow?.postMessage(JSON.stringify(message), origin);
  const handshake = `${EMBED_SCOPE}::__ready`;

  const onMessage = (event: MessageEvent) => {
    if (event.source !== frame.contentWindow || typeof event.data !== "string") return;
    let message: { id?: number; method?: string; params?: unknown; result?: unknown; error?: unknown };
    try {
      message = JSON.parse(event.data);
    } catch {
      return;
    }
    // Finché la richiesta non ha risposta l'iframe esegue i comandi ma trattiene gli eventi
    if (message.method === handshake) {
      if ((message.params as { type?: string } | null)?.type === "publish-request") post({ method: handshake, params: { type: "publish-reply", publish: [] } });
      ready = true;
      queue.splice(0).forEach(post);
      return;
    }
    if (message.method === `${EMBED_SCOPE}::playbackStatusUpdate`) return onStatus(message.params as EmbedStatus);
    if (message.method === `${EMBED_SCOPE}::playbackStatusChange` && message.params === "ended") return onEnded();
    if (typeof message.id === "number" && pending.has(message.id)) {
      pending.get(message.id)?.(message.error ? undefined : message.result);
      pending.delete(message.id);
    }
  };
  window.addEventListener("message", onMessage);
  // L'iframe può aver già chiesto prima che questa pagina ascoltasse: si chiede anche da qui
  const pinger = window.setInterval(() => (ready ? window.clearInterval(pinger) : post({ method: handshake, params: { type: "publish-request", publish: [] } })), 500);

  const call = (method: string, params?: unknown) =>
    new Promise<unknown>((resolve) => {
      const id = nextId++;
      pending.set(id, resolve);
      const message = { id, method: `${EMBED_SCOPE}::${method}`, params };
      if (ready) post(message);
      else queue.push(message);
      // L'iframe può non rispondere (video non partito): non deve bloccare la trasmissione
      window.setTimeout(() => {
        if (pending.delete(id)) resolve(undefined);
      }, 1500);
    });

  return {
    pause: () => call("pause"),
    seek: (seconds: number) => call("seek", seconds),
    close: () => {
      window.clearInterval(pinger);
      window.removeEventListener("message", onMessage);
    },
  };
}

let castSdk: Promise<any | null> | null = null;

/** Carica il Cast SDK di Google, solo su Chrome/Edge: negli altri browser non esiste. */
function loadCastSdk(): Promise<any | null> {
  const ua = navigator.userAgent;
  if (!/Chrome\//.test(ua) || /iPhone|iPad/.test(ua)) return Promise.resolve(null);
  castSdk ??= new Promise((resolve) => {
    (window as any).__onGCastApiAvailable = (available: boolean) => resolve(available ? (window as any) : null);
    const script = document.createElement("script");
    script.src = CAST_SDK;
    script.async = true;
    script.onerror = () => resolve(null);
    document.head.appendChild(script);
  });
  return castSdk;
}

export function usePeerTubeCast(options: {
  src: string | null;
  title: string;
  poster?: string | null;
  startAt: number;
  frameRef: RefObject<HTMLIFrameElement>;
  onProgress: (time: number, duration: number) => void;
  onEnded: () => void;
}) {
  const { src, title, poster, startAt, frameRef } = options;
  // Sempre le ultime: l'iframe resta collegato per tutto il video
  const handlers = useRef({ onProgress: options.onProgress, onEnded: options.onEnded });
  handlers.current = { onProgress: options.onProgress, onEnded: options.onEnded };
  const positionRef = useRef(0);
  const durationRef = useRef(0);
  const [playlist, setPlaylist] = useState<string | null>(null);
  const [airplay, setAirplay] = useState(false);
  const [chromecast, setChromecast] = useState(false);
  const [active, setActive] = useState<Active | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const embedRef = useRef<ReturnType<typeof connectEmbed> | null>(null);
  const contextRef = useRef<any>(null);
  const windowCast = useRef<any>(null);
  const startAtRef = useRef(startAt);
  startAtRef.current = startAt;

  useEffect(() => {
    setPlaylist(null);
    durationRef.current = 0;
    if (!src) return;
    const controller = new AbortController();
    videoInfo(src, controller.signal)
      .then((info) => {
        setPlaylist(info.playlist);
        durationRef.current = info.duration;
      })
      .catch(() => setPlaylist(null));
    return () => controller.abort();
  }, [src]);

  useEffect(() => {
    const frame = frameRef.current;
    if (!src || !frame) return;
    positionRef.current = 0;
    let lastSaved = Date.now();
    const embed = connectEmbed(
      frame,
      ({ position, duration, playbackState }) => {
        if (typeof position !== "number") return;
        // Prima del play la posizione è 0: non deve coprire il punto da cui riprendere
        if (position > 0) positionRef.current = position;
        if (duration) durationRef.current = duration;
        if (playbackState !== "playing" || position <= 0) return;
        if (Date.now() - lastSaved < PROGRESS_EVERY_MS || !durationRef.current) return;
        lastSaved = Date.now();
        handlers.current.onProgress(position, durationRef.current);
      },
      () => {
        if (durationRef.current) handlers.current.onProgress(durationRef.current, durationRef.current);
        handlers.current.onEnded();
      },
    );
    embedRef.current = embed;
    return () => {
      embed.close();
      embedRef.current = null;
    };
  }, [src, frameRef]);

  // AirPlay: solo Safari. Il picker chiede un <video> con la sorgente già impostata
  useEffect(() => {
    const video = videoRef.current as AirplayVideo | null;
    if (!video || !playlist || !("WebKitPlaybackTargetAvailabilityEvent" in window)) return;
    const onAvailability = (event: Event) => setAirplay((event as Event & { availability?: string }).availability === "available");
    const onWireless = async () => {
      if (video.webkitCurrentPlaybackTargetIsWireless) {
        const embed = embedRef.current;
        await embed?.pause();
        video.currentTime = positionRef.current || startAtRef.current;
        video.play().catch(() => undefined);
        setActive({ target: "airplay", device: "Apple TV" });
      } else {
        video.pause();
        embedRef.current?.seek(video.currentTime);
        setActive(null);
      }
    };
    video.addEventListener("webkitplaybacktargetavailabilitychanged", onAvailability);
    video.addEventListener("webkitcurrentplaybacktargetiswirelesschanged", onWireless);
    return () => {
      video.removeEventListener("webkitplaybacktargetavailabilitychanged", onAvailability);
      video.removeEventListener("webkitcurrentplaybacktargetiswirelesschanged", onWireless);
    };
  }, [playlist]);

  // Chromecast: il pulsante compare solo se il browser vede un dispositivo in rete
  useEffect(() => {
    if (!playlist) return;
    let cancelled = false;
    let cleanup: (() => void) | undefined;
    loadCastSdk().then((sdk) => {
      if (cancelled || !sdk?.cast?.framework) return;
      const { framework } = sdk.cast;
      const context = framework.CastContext.getInstance();
      context.setOptions({
        receiverApplicationId: sdk.chrome.cast.media.DEFAULT_MEDIA_RECEIVER_APP_ID,
        autoJoinPolicy: sdk.chrome.cast.AutoJoinPolicy.ORIGIN_SCOPED,
      });
      contextRef.current = context;
      windowCast.current = sdk;
      const onCastState = () => setChromecast(context.getCastState() !== framework.CastState.NO_DEVICES_AVAILABLE);
      const onSession = (event: { sessionState: string }) => {
        if (event.sessionState === framework.SessionState.SESSION_ENDED) setActive((now) => (now?.target === "chromecast" ? null : now));
      };
      onCastState();
      context.addEventListener(framework.CastContextEventType.CAST_STATE_CHANGED, onCastState);
      context.addEventListener(framework.CastContextEventType.SESSION_STATE_CHANGED, onSession);
      cleanup = () => {
        context.removeEventListener(framework.CastContextEventType.CAST_STATE_CHANGED, onCastState);
        context.removeEventListener(framework.CastContextEventType.SESSION_STATE_CHANGED, onSession);
      };
    });
    return () => {
      cancelled = true;
      cleanup?.();
      setChromecast(false);
    };
  }, [playlist]);

  // Cambiando video non si lascia sulla TV quello vecchio
  useEffect(
    () => () => {
      contextRef.current?.getCurrentSession()?.endSession(true);
      setActive(null);
    },
    [src],
  );

  const startAirplay = useCallback(() => (videoRef.current as AirplayVideo | null)?.webkitShowPlaybackTargetPicker(), []);

  const startChromecast = useCallback(async () => {
    const context = contextRef.current;
    const sdk = windowCast.current;
    if (!context || !sdk || !playlist) return;
    try {
      // Va chiamato subito dal clic: il browser apre la scelta del dispositivo solo così
      await context.requestSession();
    } catch {
      return; // finestra chiusa senza scegliere
    }
    const session = context.getCurrentSession();
    if (!session) return;
    const embed = embedRef.current;
    const { media, Image } = sdk.chrome.cast;
    const info = new media.MediaInfo(playlist, HLS_TYPE);
    info.streamType = media.StreamType.BUFFERED;
    // PeerTube usa fMP4: senza dirlo il ricevitore si aspetta segmenti TS
    info.hlsSegmentFormat = media.HlsSegmentFormat.FMP4;
    info.hlsVideoSegmentFormat = media.HlsVideoSegmentFormat.FMP4;
    info.metadata = new media.MovieMediaMetadata();
    info.metadata.title = title;
    // La TV scarica la locandina da sola: deve essere un indirizzo pubblico
    if (poster?.startsWith("https://")) info.metadata.images = [new Image(poster)];
    const request = new media.LoadRequest(info);
    request.currentTime = positionRef.current || startAt;
    request.autoplay = true;
    try {
      await session.loadMedia(request);
      await embed?.pause();
      setActive({ target: "chromecast", device: session.getCastDevice()?.friendlyName || "Chromecast" });
    } catch {
      toast.error("Trasmissione non riuscita", { description: "Il dispositivo non ha caricato il video." });
      context.endCurrentSession(true);
    }
  }, [playlist, title, poster, startAt]);

  // Sulla TV l'iframe è fermo: l'avanzamento si legge dal dispositivo
  useEffect(() => {
    if (!active) return;
    const timer = window.setInterval(() => {
      const time =
        active.target === "airplay" ? videoRef.current?.currentTime : contextRef.current?.getCurrentSession()?.getMediaSession()?.getEstimatedTime();
      if (typeof time !== "number" || !time || !durationRef.current) return;
      positionRef.current = time;
      handlers.current.onProgress(time, durationRef.current);
    }, PROGRESS_EVERY_MS);
    return () => window.clearInterval(timer);
  }, [active]);

  const pauseEmbed = useCallback(() => {
    embedRef.current?.pause();
  }, []);

  const stop = useCallback(() => {
    if (active?.target === "airplay") {
      // Safari non ha un comando per staccarsi: si riapre la scelta del dispositivo
      (videoRef.current as AirplayVideo | null)?.webkitShowPlaybackTargetPicker();
      return;
    }
    const context = contextRef.current;
    const position = context?.getCurrentSession()?.getMediaSession()?.getEstimatedTime();
    context?.endCurrentSession(true);
    if (typeof position === "number") embedRef.current?.seek(position);
    setActive(null);
  }, [active]);

  return { playlist, airplay, chromecast, active, videoRef, startAirplay, startChromecast, stop, pauseEmbed };
}

const castButton =
  "inline-flex h-9 items-center gap-1.5 rounded-full border border-white/15 px-3.5 text-[13px] font-semibold text-white/75 transition hover:border-white/40 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80";

/** Pulsanti sotto il player: compaiono solo se il browser vede un dispositivo a cui trasmettere. */
export function CastButtons({ cast }: { cast: ReturnType<typeof usePeerTubeCast> }) {
  const { playlist, airplay, chromecast, active, videoRef, startAirplay, startChromecast } = cast;
  if (!playlist) return null;
  return (
    <>
      {/* Il picker di AirPlay lavora su un <video>: resta invisibile, l'immagine la fa la TV */}
      <video ref={videoRef} src={playlist} preload="metadata" playsInline muted={false} aria-hidden tabIndex={-1} className="pointer-events-none absolute h-px w-px opacity-0" {...{ "x-webkit-airplay": "allow" }} />
      {!active && (airplay || chromecast) && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {airplay && (
            <button type="button" onClick={startAirplay} className={castButton}>
              <Airplay className="h-4 w-4" aria-hidden />
              AirPlay
            </button>
          )}
          {chromecast && (
            <button type="button" onClick={startChromecast} className={castButton}>
              <Cast className="h-4 w-4" aria-hidden />
              Chromecast
            </button>
          )}
        </div>
      )}
    </>
  );
}

/** Al posto del player mentre il video è sulla TV. */
export function CastOverlay({ cast }: { cast: ReturnType<typeof usePeerTubeCast> }) {
  const { active, stop } = cast;
  if (!active) return null;
  const Icon = active.target === "airplay" ? Airplay : Cast;
  return (
    <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-black/90 p-6 text-center" role="status">
      <Icon className="h-10 w-10 text-white/80" aria-hidden />
      <p className="text-[15px] font-semibold text-white">In riproduzione su {active.device}</p>
      <button type="button" onClick={stop} className={castButton}>
        <Square className="h-3.5 w-3.5" aria-hidden />
        Interrompi
      </button>
    </div>
  );
}
