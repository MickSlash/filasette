import React, { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
// hls.js (circa 160 KB compressi) si scarica solo quando parte un video HLS, non con la pagina
import type Hls from 'hls.js';
import { YouTubeEmbed, youtubeId } from '~/utils/youtube';
import { isHlsUrl } from '~/types/streaming';
import { 
  Play, 
  Pause, 
  Volume2, 
  VolumeX, 
  Maximize, 
  SkipForward,
  SkipBack,
  Frown,
  Expand,
  Shrink,
  RectangleHorizontal,
  Check,
  Airplay,
} from 'lucide-react';

interface VideoTrailerProps {
  src: string;
  title: string;
  poster?: string;
  /** Avvia la riproduzione appena il flusso è pronto (es. trailer aperto da un pulsante) */
  autoPlay?: boolean;
  /** Secondo da cui ripartire (avanzamento salvato) */
  startAt?: number;
  /** Chiamata durante la riproduzione e alla pausa, con tempo e durata in secondi */
  onProgress?: (time: number, duration: number, reason: 'tick' | 'pause' | 'ended') => void;
  /** Fine del video (es. per passare all'episodio successivo) */
  onEnded?: () => void;
  /** Mette il focus sul player al caricamento, così le scorciatoie da tastiera funzionano subito */
  autoFocus?: boolean;
  /** Testo mostrato se il video non si riesce a riprodurre (predefinito: quello dei trailer) */
  errorMessage?: string;
  /** Il video non si riesce a riprodurre (es. link scaduto) */
  onError?: () => void;
  /**
   * Su Safari (iPhone, iPad, Mac) usa il suo player HLS, così funziona AirPlay verso la Apple TV.
   * Non per i trailer: il player di Safari non legge i loro fMP4 a byte-range.
   */
  airplay?: boolean;
}

const VOLUME_KEY = 'lc-trailer-volume';
const FORMAT_KEY = 'lc-player-formato';

/**
 * Proporzioni con cui mostrare il video. "auto" = quelle del file; le altre correggono i video
 * codificati deformati (es. un 4:3 allargato a 16:9), con le bande nere dove serve.
 */
const ASPECTS = [
  { key: 'auto', label: 'Originale', ratio: null },
  { key: '4:3', label: '4:3', ratio: 4 / 3 },
  { key: '16:9', label: '16:9', ratio: 16 / 9 },
  { key: '21:9', label: '21:9', ratio: 21 / 9 },
] as const;
type AspectKey = (typeof ASPECTS)[number]['key'];

/**
 * Riquadro del video dentro il player. "Adatta": tutto il video visibile, bande nere ai lati o
 * sopra e sotto. "Riempi": il video si ingrandisce fino a coprire tutto il player (i bordi
 * escono dallo schermo), così le bande spariscono. Il video si stira sulle proporzioni scelte.
 */
function videoBox(container: { w: number; h: number }, ratio: number, fill: boolean): CSSProperties {
  const { w, h } = container;
  const wider = ratio > w / h;
  const width = wider === fill ? h * ratio : w;
  const height = wider === fill ? h : w / ratio;
  return { position: 'absolute', left: '50%', top: '50%', width, height, maxWidth: 'none', transform: 'translate(-50%, -50%)', objectFit: 'fill' };
}

// Pulsanti dei controlli: stesso stile (pillola, hover tenue, anello di focus) del resto del sito
const controlButton =
  'inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-white/85 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80 sm:h-10 sm:w-10';

// Slider orizzontale: traccia sottile, riempimento indigo (dallo stile inline), pallino bianco
const volumeRange =
  'h-1 w-full cursor-pointer appearance-none rounded-full bg-transparent outline-none ' +
  '[&::-webkit-slider-thumb]:h-3 [&::-webkit-slider-thumb]:w-3 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-white [&::-webkit-slider-thumb]:shadow-[0_0_0_4px_rgba(255,255,255,0.15)] [&::-webkit-slider-thumb]:transition-transform hover:[&::-webkit-slider-thumb]:scale-125 ' +
  '[&::-moz-range-thumb]:h-3 [&::-moz-range-thumb]:w-3 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:bg-white ' +
  'focus-visible:[&::-webkit-slider-thumb]:scale-125 focus-visible:[&::-webkit-slider-thumb]:shadow-[0_0_0_4px_rgba(255,255,255,0.35)]';

/** Player dei trailer e degli episodi: HLS con hls.js, oppure il player di YouTube per i link YouTube. */
export default function VideoPlayer(props: VideoTrailerProps) {
  const id = youtubeId(props.src);
  if (id) return <YouTubeEmbed id={id} title={props.title} autoPlay={props.autoPlay} />;
  return <HlsPlayer {...props} />;
}

/** `<video>` con lo schermo intero nativo di iOS (Safari su iPhone non supporta requestFullscreen) */
type NativeVideo = HTMLVideoElement & { webkitEnterFullscreen?: () => void };
/** `<video>` di Safari con AirPlay */
type AirplayVideo = HTMLVideoElement & { webkitShowPlaybackTargetPicker?: () => void; webkitCurrentPlaybackTargetIsWireless?: boolean };

/** Safari con AirPlay e player HLS proprio (Chrome ora dice di leggere HLS, ma non ha AirPlay) */
function safariAirplay(video: HTMLVideoElement) {
  return 'WebKitPlaybackTargetAvailabilityEvent' in window && video.canPlayType('application/vnd.apple.mpegurl') !== '';
}
/** `screen.orientation` con lock/unlock (non in tutti i tipi del DOM) */
type LockableOrientation = ScreenOrientation & { lock?: (orientation: string) => Promise<void>; unlock?: () => void };

/** Player nativo di iOS a schermo intero. Serve che il video abbia già i metadati: se non li ha, parte prima la riproduzione. */
function enterNativeFullscreen(video: NativeVideo) {
  if (!video.webkitEnterFullscreen) return;
  try {
    video.webkitEnterFullscreen();
  } catch {
    video.play().catch(() => {});
    video.addEventListener('loadedmetadata', () => {
      try {
        video.webkitEnterFullscreen?.();
      } catch {
        // iOS può rifiutarlo fuori dal tocco dell'utente: resta il player della pagina
      }
    }, { once: true });
  }
}

function HlsPlayer({ src, poster, title, autoPlay = false, startAt, onProgress, onEnded, autoFocus = false, errorMessage, onError, airplay = false }: VideoTrailerProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const progressBarRef = useRef<HTMLDivElement | null>(null);
  const controlsTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(1);
  const [isMuted, setIsMuted] = useState(false);
  const [showControls, setShowControls] = useState(true);
  const [isHovering, setIsHovering] = useState(false);
  const [buffered, setBuffered] = useState(0);
  const [error, setError] = useState<string | null>(null);
  // Ultime callback in un ref: gli ascoltatori del video restano gli stessi per tutta la vita del player
  const callbacks = useRef({ onProgress, onEnded, startAt, onError, errorMessage });
  callbacks.current = { onProgress, onEnded, startAt, onError, errorMessage };
  const lastTick = useRef(0);
  // Formato dell'immagine: proporzioni (contro i video deformati) e "riempi schermo" (senza bande)
  const [aspect, setAspect] = useState<AspectKey>('auto');
  const [fill, setFill] = useState(false);
  const [formatOpen, setFormatOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [box, setBox] = useState<{ w: number; h: number } | null>(null);
  const [natural, setNatural] = useState<number | null>(null);
  // AirPlay: c'è una Apple TV raggiungibile / il video sta andando sulla TV
  const [canAirplay, setCanAirplay] = useState(false);
  const [onTv, setOnTv] = useState(false);

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(FORMAT_KEY) ?? 'null');
      if (saved && ASPECTS.some((a) => a.key === saved.aspect)) setAspect(saved.aspect);
      if (saved?.fill) setFill(true);
    } catch {
      // archiviazione non disponibile o valore vecchio: si resta su "Originale"
    }
  }, []);

  const changeFormat = (next: { aspect?: AspectKey; fill?: boolean }) => {
    const a = next.aspect ?? aspect;
    const f = next.fill ?? fill;
    setAspect(a);
    setFill(f);
    const label = ASPECTS.find((x) => x.key === a)?.label ?? a;
    setNotice(`${label} · ${f ? 'Riempi schermo' : 'Bande nere'}`);
    try {
      localStorage.setItem(FORMAT_KEY, JSON.stringify({ aspect: a, fill: f }));
    } catch {
      // ignorato: il formato vale comunque per questa riproduzione
    }
  };

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 1400);
    return () => clearTimeout(t);
  }, [notice]);

  // Misure del player (cambiano anche entrando/uscendo dallo schermo intero)
  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const measure = () => setBox({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [src]);

  const ratio = ASPECTS.find((a) => a.key === aspect)?.ratio ?? natural;
  const videoStyle = box && box.w > 0 && box.h > 0 && ratio ? videoBox(box, ratio, fill) : undefined;
  // Setup HLS
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !src) return;

    const processedSrc = src;

    setError(null);

    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }

    // Video che non si riesce a riprodurre: messaggio nel player e avviso alla pagina
    const fail = (fallback: string) => {
      setError(callbacks.current.errorMessage ?? fallback);
      setShowControls(true);
      callbacks.current.onError?.();
    };

    // Non tutti i link sono HLS (es. gli .mp4): quelli vanno al video normale
    if (!isHlsUrl(processedSrc)) {
      const onNativeError = () => fail('Il video non è disponibile in questo momento. Riprova più tardi.');
      const onNativeReady = () => {
        if (autoPlay) video.play().catch(() => {});
      };
      video.addEventListener('error', onNativeError);
      video.addEventListener('loadedmetadata', onNativeReady);
      video.src = processedSrc;
      return () => {
        video.removeEventListener('error', onNativeError);
        video.removeEventListener('loadedmetadata', onNativeReady);
        video.removeAttribute('src');
        video.load();
      };
    }

    let cancelled = false;
    let stopNative: (() => void) | null = null;

    // Preferiamo hls.js (MSE): gestisce correttamente i trailer fMP4/CMAF
    // single-file con #EXT-X-MAP + byte-range, che il player nativo di
    // Safari/iOS NON riesce a riprodurre ("no supported sources").
    const loadHls = (play: boolean) =>
      import('hls.js')
        .then(({ default: HlsLib }) => {
          // Cambiato video (o chiusa la pagina) mentre si scaricava hls.js
          if (cancelled) return;
          startHls(HlsLib, video, play);
        })
        .catch(() => {
          if (!cancelled) fail('Il player non si è caricato: ricarica la pagina.');
        });

    if (airplay && safariAirplay(video)) {
      // Film ed episodi su Safari: il suo player HLS. Con hls.js iOS usa ManagedMediaSource e
      // spegne AirPlay (disableRemotePlayback). Se il player di Safari non legge il flusso prima
      // di partire si passa a hls.js: si guarda lo stesso, senza AirPlay.
      let started = false;
      let requested = autoPlay;
      const onPlay = () => {
        requested = true;
      };
      const onPlaying = () => {
        started = true;
      };
      const onReady = () => {
        if (autoPlay) video.play().catch(() => {});
      };
      const detach = () => {
        video.removeEventListener('play', onPlay);
        video.removeEventListener('playing', onPlaying);
        video.removeEventListener('loadedmetadata', onReady);
        video.removeEventListener('error', onNativeError);
      };
      const onNativeError = () => {
        detach();
        stopNative = null;
        if (started) {
          fail('Il video non è disponibile in questo momento. Riprova più tardi.');
          return;
        }
        video.removeAttribute('src');
        video.load();
        loadHls(requested);
      };
      video.addEventListener('play', onPlay);
      video.addEventListener('playing', onPlaying);
      video.addEventListener('loadedmetadata', onReady);
      video.addEventListener('error', onNativeError);
      // hls.js lo lascia spento dopo un video precedente
      video.disableRemotePlayback = false;
      video.src = processedSrc;
      stopNative = () => {
        detach();
        video.removeAttribute('src');
        video.load();
      };
    } else {
      loadHls(autoPlay);
    }

    // Il video passa come parametro: dentro una funzione TypeScript non ricorda che non è null
    function startHls(Hls: typeof import('hls.js').default, video: HTMLVideoElement, play: boolean) {
      if (Hls.isSupported()) {
        const hls = new Hls({
          enableWorker: false,
          autoStartLoad: true,
          maxBufferLength: 10,
          maxMaxBufferLength: 20,
        });
        hlsRef.current = hls;
        hls.loadSource(processedSrc);
        hls.attachMedia(video);

        hls.on(Hls.Events.MANIFEST_PARSED, () => {
          setShowControls(true);
          if (play) video.play().catch(() => {});
        });

        // Errori: qualche nuovo tentativo, poi ci si arrende (un link scaduto non torna da solo)
        let networkRetries = 0;
        hls.on(Hls.Events.ERROR, (_event, data) => {
          if (!data.fatal) return;
          console.error('HLS Fatal Error:', data.type, data.details);
          switch (data.type) {
            case Hls.ErrorTypes.NETWORK_ERROR:
              if (networkRetries < 2) {
                networkRetries += 1;
                // Senza playlist startLoad() non riparte: va richiesta di nuovo (prima il player restava fermo)
                if (data.details.startsWith('manifest')) hls.loadSource(processedSrc);
                else hls.startLoad();
                break;
              }
              fail('Il trailer non è disponibile in questo momento. Riprova più tardi.');
              hls.destroy();
              hlsRef.current = null;
              break;
            case Hls.ErrorTypes.MEDIA_ERROR:
              hls.recoverMediaError();
              break;
            default:
              fail('Il trailer non è disponibile in questo momento. Riprova più tardi.');
              hls.destroy();
              hlsRef.current = null;
              break;
          }
        });
      } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
        // Fallback nativo solo se MSE non è disponibile
        video.src = processedSrc;
        if (play) {
          video.addEventListener('loadedmetadata', () => {
            video.play().catch(() => {});
          });
        }
      } else {
        fail('Il browser non supporta la riproduzione HLS.');
      }
    }

    return () => {
      cancelled = true;
      stopNative?.();
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
    };
  }, [src, autoPlay, airplay]);

  // AirPlay (solo Safari): il pulsante compare quando c'è una Apple TV e il video la può usare
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !('WebKitPlaybackTargetAvailabilityEvent' in window)) return;
    const onAvailability = (event: Event) => setCanAirplay((event as Event & { availability?: string }).availability === 'available');
    const onTarget = () => setOnTv(Boolean((video as AirplayVideo).webkitCurrentPlaybackTargetIsWireless));
    video.addEventListener('webkitplaybacktargetavailabilitychanged', onAvailability);
    video.addEventListener('webkitcurrentplaybacktargetiswirelesschanged', onTarget);
    return () => {
      video.removeEventListener('webkitplaybacktargetavailabilitychanged', onAvailability);
      video.removeEventListener('webkitcurrentplaybacktargetiswirelesschanged', onTarget);
    };
  }, []);

  // Video event listeners
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const handleTimeUpdate = () => setCurrentTime(video.currentTime);
    const handleDurationChange = () => setDuration(video.duration);
    const handleMetadata = () => {
      if (video.videoWidth && video.videoHeight) setNatural(video.videoWidth / video.videoHeight);
    };
    // Riprende dal punto salvato (non se mancano meno di 30 secondi: si riparte dall'inizio)
    let resumed = false;
    const handleResume = () => {
      const start = callbacks.current.startAt ?? 0;
      if (resumed || !(start > 5) || !Number.isFinite(video.duration)) return;
      resumed = true;
      if (start < video.duration - 30) video.currentTime = start;
    };
    const reportTick = () => {
      if (video.paused || !Number.isFinite(video.duration) || video.duration <= 0) return;
      const now = Date.now();
      if (now - lastTick.current < 10000) return;
      lastTick.current = now;
      callbacks.current.onProgress?.(video.currentTime, video.duration, 'tick');
    };
    const reportPause = () => {
      if (Number.isFinite(video.duration) && video.duration > 0 && !video.ended) callbacks.current.onProgress?.(video.currentTime, video.duration, 'pause');
    };
    const reportEnded = () => {
      if (Number.isFinite(video.duration) && video.duration > 0) callbacks.current.onProgress?.(video.duration, video.duration, 'ended');
      callbacks.current.onEnded?.();
    };
    const handleVolumeChange = () => {
      setVolume(video.volume);
      setIsMuted(video.muted);
    };
    const handleProgress = () => {
      if (video.buffered.length > 0) {
        const bufferedEnd = video.buffered.end(video.buffered.length - 1);
        const percentage = (bufferedEnd / video.duration) * 100;
        setBuffered(percentage);
      }
    };

    video.addEventListener('timeupdate', handleTimeUpdate);
    video.addEventListener('durationchange', handleDurationChange);
    video.addEventListener('loadedmetadata', handleMetadata);
    video.addEventListener('loadedmetadata', handleResume);
    video.addEventListener('durationchange', handleResume);
    video.addEventListener('resize', handleMetadata);
    video.addEventListener('timeupdate', reportTick);
    video.addEventListener('pause', reportPause);
    video.addEventListener('ended', reportEnded);
    video.addEventListener('volumechange', handleVolumeChange);
    video.addEventListener('progress', handleProgress);
    video.addEventListener('play', () => setIsPlaying(true));
    video.addEventListener('playing', () => setError(null));
    video.addEventListener('pause', () => setIsPlaying(false));

    return () => {
      video.removeEventListener('timeupdate', handleTimeUpdate);
      video.removeEventListener('durationchange', handleDurationChange);
      video.removeEventListener('loadedmetadata', handleMetadata);
      video.removeEventListener('loadedmetadata', handleResume);
      video.removeEventListener('durationchange', handleResume);
      video.removeEventListener('resize', handleMetadata);
      video.removeEventListener('timeupdate', reportTick);
      video.removeEventListener('pause', reportPause);
      video.removeEventListener('ended', reportEnded);
      video.removeEventListener('volumechange', handleVolumeChange);
      video.removeEventListener('progress', handleProgress);
    };
  }, []);

  // Ultimo volume scelto dall'utente (solo il livello: l'audio non parte mai da solo più forte)
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    try {
      const saved = parseFloat(localStorage.getItem(VOLUME_KEY) ?? '');
      if (saved > 0 && saved <= 1) video.volume = saved;
    } catch {
      // archiviazione non disponibile: si resta al volume predefinito
    }
  }, []);

  useEffect(() => {
    if (autoFocus) containerRef.current?.focus({ preventScroll: true });
  }, [autoFocus]);

  // Auto-hide controls
  useEffect(() => {
    if (isPlaying && !isHovering) {
      controlsTimeoutRef.current = setTimeout(() => {
        setShowControls(false);
      }, 3000);
    } else {
      setShowControls(true);
    }

    return () => {
      if (controlsTimeoutRef.current) {
        clearTimeout(controlsTimeoutRef.current);
      }
    };
  }, [isPlaying, isHovering]);

  const togglePlay = () => {
    if (!src) return;
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      video.play().catch((err) => {
        console.error('Play error:', err);
        setError(errorMessage ?? "Impossibile avviare il video. Riprova più tardi.");
      });
    } else {
      video.pause();
    }
  };

  const toggleMute = () => {
    const video = videoRef.current;
    if (!video) return;
    // Riattivare l'audio con lo slider a zero riporterebbe il silenzio: si torna all'ultimo volume
    if (video.volume === 0) {
      let saved = 0.5;
      try {
        saved = parseFloat(localStorage.getItem(VOLUME_KEY) ?? '') || 0.5;
      } catch {
        // archiviazione non disponibile
      }
      video.volume = saved;
      video.muted = false;
      return;
    }
    video.muted = !video.muted;
  };

  const handleVolumeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const video = videoRef.current;
    const newVolume = parseFloat(e.target.value);
    if (!video) return;
    video.volume = newVolume;
    // Portare lo slider a zero equivale a togliere l'audio, alzarlo lo riattiva
    video.muted = newVolume === 0;
    if (newVolume > 0) {
      try {
        localStorage.setItem(VOLUME_KEY, String(newVolume));
      } catch {
        // ignorato: il volume vale comunque per questa riproduzione
      }
    }
  };

  // Tasto M: attiva/disattiva l'audio quando il focus è sui controlli del volume
  const handleVolumeKeys = (e: React.KeyboardEvent) => {
    if (e.key.toLowerCase() === 'm') toggleMute();
  };

  const handleProgressClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const video = videoRef.current;
    if (!video || !progressBarRef.current) return;
    const rect = progressBarRef.current.getBoundingClientRect();
    const pos = (e.clientX - rect.left) / rect.width;
    video.currentTime = pos * video.duration;
  };

  const skip = (seconds: number) => {
    const video = videoRef.current;
    if (!video) return;
    video.currentTime = Math.max(0, Math.min(video.currentTime + seconds, video.duration));
  };

  // Schermo intero: su telefoni e tablet si usa il player nativo del sistema (iPhone: quello di
  // iOS, l'unico possibile; Android: il video da solo con i controlli di Chrome, in orizzontale).
  // Da computer va a schermo intero tutto il player, con i nostri controlli.
  const toggleFullscreen = () => {
    const video = videoRef.current as NativeVideo | null;
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
      return;
    }
    if (!video) return;
    const touch = window.matchMedia('(pointer: coarse)').matches;
    if (touch && typeof video.requestFullscreen === 'function') {
      // I controlli nativi si accendono solo a schermo intero avvenuto: nella pagina restano i nostri
      video
        .requestFullscreen()
        .then(() => {
          video.controls = true;
          return (screen.orientation as LockableOrientation | undefined)?.lock?.('landscape');
        })
        .catch(() => {});
      return;
    }
    if (touch || typeof containerRef.current?.requestFullscreen !== 'function') {
      enterNativeFullscreen(video);
      return;
    }
    containerRef.current.requestFullscreen().catch(() => enterNativeFullscreen(video));
  };

  // Uscendo dallo schermo intero nativo tornano i nostri controlli
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const onExit = () => {
      if (document.fullscreenElement) return;
      video.controls = false;
      (screen.orientation as LockableOrientation | undefined)?.unlock?.();
    };
    document.addEventListener('fullscreenchange', onExit);
    video.addEventListener('webkitendfullscreen', onExit);
    return () => {
      document.removeEventListener('fullscreenchange', onExit);
      video.removeEventListener('webkitendfullscreen', onExit);
    };
  }, []);

  const formatTime = (seconds: number) => {
    if (isNaN(seconds)) return '0:00';
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const progressPercentage = (currentTime / duration) * 100 || 0;

  // Se non c'è il trailer, mostra placeholder
  if (!src) {
    return (
      <div
        ref={containerRef}
        className="relative h-full w-full bg-black group overflow-hidden"
        style={{
          backgroundImage: poster ? `url(${poster})` : undefined,
          backgroundSize: 'cover',
          backgroundPosition: 'center',
        }}
      >
        {/* Dark overlay */}
        <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" />

        {/* Content */}
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 p-4">
          <div className="relative animate-bounce">
            <Frown className="h-20 w-20 text-white/80 md:h-24 md:w-24" />
          </div>
          <div className="text-center space-y-2">
            <h3 className="text-xl md:text-2xl font-bold text-white">
              Trailer non disponibile
            </h3>
            <p className="text-sm md:text-base text-white/70">
              Torna più tardi per guardare il trailer
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className="relative h-full w-full overflow-hidden bg-black outline-none group"
      tabIndex={0}
      aria-label={`Player: ${title}`}
      onKeyDown={(e) => {
        // Scorciatoie (come YouTube): non mentre si usa lo slider del volume o un pulsante con Invio/Spazio
        if (e.target instanceof HTMLInputElement || e.ctrlKey || e.metaKey || e.altKey) return;
        const onButton = e.target instanceof HTMLButtonElement;
        const video = videoRef.current;
        const key = e.key.toLowerCase();
        const handled = () => {
          e.preventDefault();
          setShowControls(true);
        };
        if ((key === ' ' && !onButton) || key === 'k') {
          handled();
          togglePlay();
        } else if (key === 'arrowleft' || key === 'j') {
          handled();
          skip(key === 'j' ? -10 : -5);
        } else if (key === 'arrowright' || key === 'l') {
          handled();
          skip(key === 'l' ? 10 : 5);
        } else if ((key === 'arrowup' || key === 'arrowdown') && video) {
          handled();
          video.muted = false;
          video.volume = Math.max(0, Math.min(1, Math.round((video.volume + (key === 'arrowup' ? 0.1 : -0.1)) * 10) / 10));
        } else if (key === 'f') {
          handled();
          toggleFullscreen();
        } else if (key === 'm') {
          handled();
          toggleMute();
        } else if (key === 'z') {
          handled();
          changeFormat({ fill: !fill });
        }
      }}
      onMouseEnter={() => setIsHovering(true)}
      onMouseLeave={() => setIsHovering(false)}
      onMouseMove={() => {
        setShowControls(true);
        if (controlsTimeoutRef.current) {
          clearTimeout(controlsTimeoutRef.current);
        }
      }}
      onTouchStart={() => setShowControls(true)}
    >
      {/* Video element */}
      <video
        ref={videoRef}
        poster={poster}
        className={videoStyle ? 'cursor-pointer' : 'h-full w-full cursor-pointer object-contain'}
        style={videoStyle}
        onClick={() => {
          if (formatOpen) setFormatOpen(false);
          else togglePlay();
        }}
        playsInline
        {...{ 'x-webkit-airplay': 'allow' }}
      >
        Il tuo browser non supporta la riproduzione video.
      </video>

      {/* Dark overlay per poster */}
      <div className={`absolute inset-0 bg-black/30 pointer-events-none ${isPlaying ? 'opacity-0' : 'opacity-100'}`} />

      {/* Error overlay */}
      {error && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/80 pointer-events-none">
          <div className="text-center space-y-2 px-4">
            <Frown className="h-10 w-10 text-red-400 mx-auto" />
            <p className="text-sm text-red-300 font-semibold">
              Errore di riproduzione
            </p>
            <p className="text-xs text-white/60">{error}</p>
          </div>
        </div>
      )}

      {/* Video sulla Apple TV: qui restano solo i controlli */}
      {onTv && !error && (
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/70 text-white/80">
          <Airplay className="h-10 w-10" aria-hidden />
          <p className="text-sm font-semibold">In riproduzione con AirPlay</p>
        </div>
      )}

      {/* Formato appena scelto */}
      {notice && (
        <div className="pointer-events-none absolute left-1/2 top-4 -translate-x-1/2 rounded-full bg-black/70 px-4 py-1.5 text-sm font-semibold text-white backdrop-blur-sm" role="status">
          {notice}
        </div>
      )}

      {/* Pulsante play centrale: cerchio bianco con alone sottile (stile dei pulsanti principali del sito) */}
      {!isPlaying && !error && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <button
            type="button"
            onClick={togglePlay}
            aria-label="Riproduci"
            className="group/play pointer-events-auto inline-flex h-14 w-14 animate-detail-fade-up items-center justify-center rounded-full bg-white text-ink shadow-[0_20px_60px_-15px_rgba(0,0,0,0.9)] ring-[10px] ring-white/10 transition-[transform,box-shadow] duration-200 ease-out hover:scale-105 hover:ring-white/20 active:scale-95 focus-visible:outline-none focus-visible:ring-white/40 motion-reduce:animate-none motion-reduce:transition-none sm:h-[72px] sm:w-[72px] sm:ring-[12px] md:h-20 md:w-20"
          >
            {/* Il triangolo va spostato un po' a destra per sembrare centrato */}
            <Play className="ml-[3px] h-6 w-6 fill-current sm:ml-1 sm:h-7 sm:w-7 md:h-8 md:w-8" strokeWidth={0} aria-hidden />
          </button>
        </div>
      )}

      {/* Controls overlay */}
      <div
        className={`absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/60 to-transparent transition-opacity duration-300 ${
          showControls ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
      >
        {/* Progress bar */}
        <div className="px-2 sm:px-3 md:px-4 pb-2">
          <div
            ref={progressBarRef}
            className="group/progress relative h-1 sm:h-1.5 w-full cursor-pointer rounded-full bg-white/30 hover:h-1.5 sm:hover:h-2 transition-all"
            onClick={handleProgressClick}
          >
            {/* Buffered progress */}
            <div
              className="absolute h-full rounded-full bg-white/50"
              style={{ width: `${buffered}%` }}
            />
            {/* Current progress */}
            <div
              className="absolute h-full rounded-full bg-white"
              style={{ width: `${progressPercentage}%` }}
            >
              <div className="absolute right-0 top-1/2 h-2 w-2 sm:h-3 sm:w-3 -translate-y-1/2 rounded-full bg-white shadow-lg opacity-0 group-hover/progress:opacity-100 transition-opacity" />
            </div>
          </div>
        </div>

        {/* Control buttons */}
        <div className="flex items-center justify-between px-2 sm:px-3 md:px-4 pb-2 md:pb-3 gap-2">
          <div className="flex items-center gap-0.5 sm:gap-1">
            {/* Play/Pause */}
            <button
              onClick={togglePlay}
              className={controlButton}
              aria-label={isPlaying ? 'Pausa' : 'Riproduci'}
            >
              {isPlaying ? (
                <Pause className="h-[18px] w-[18px] fill-current sm:h-5 sm:w-5" />
              ) : (
                <Play className="h-[18px] w-[18px] fill-current sm:h-5 sm:w-5" />
              )}
            </button>

            {/* Skip back - Hidden on mobile */}
            <button
              onClick={() => skip(-10)}
              className={`${controlButton} max-sm:hidden`}
              aria-label="Indietro di 10 secondi"
            >
              <SkipBack className="h-4 w-4 sm:h-5 sm:w-5" />
            </button>

            {/* Skip forward - Hidden on mobile */}
            <button
              onClick={() => skip(10)}
              className={`${controlButton} max-sm:hidden`}
              aria-label="Avanti di 10 secondi"
            >
              <SkipForward className="h-4 w-4 sm:h-5 sm:w-5" />
            </button>

            {/* Volume: lo slider si apre accanto all'icona con mouse o tastiera (su telefono si usano i tasti del dispositivo) */}
            <div className="group/volume flex items-center" onKeyDown={handleVolumeKeys}>
              <button
                onClick={toggleMute}
                className={controlButton}
                aria-label={isMuted || volume === 0 ? 'Riattiva audio' : 'Disattiva audio'}
                title={isMuted || volume === 0 ? 'Riattiva audio (M)' : 'Disattiva audio (M)'}
              >
                {isMuted || volume === 0 ? (
                  <VolumeX className="h-[18px] w-[18px] sm:h-5 sm:w-5" />
                ) : (
                  <Volume2 className="h-[18px] w-[18px] sm:h-5 sm:w-5" />
                )}
              </button>
              <div className="hidden w-0 items-center overflow-hidden opacity-0 transition-[width,opacity] duration-200 ease-out group-focus-within/volume:w-24 group-focus-within/volume:opacity-100 group-hover/volume:w-24 group-hover/volume:opacity-100 motion-reduce:transition-none sm:flex">
                <div className="flex h-9 w-full items-center px-2">
                  <input
                    type="range"
                    min="0"
                    max="1"
                    step="0.05"
                    value={(isMuted ? 0 : volume)}
                    onChange={handleVolumeChange}
                    aria-label="Volume"
                    aria-valuetext={`${Math.round((isMuted ? 0 : volume) * 100)}%`}
                    className={volumeRange}
                    style={{
                      background: `linear-gradient(to right, #ffffff ${(isMuted ? 0 : volume) * 100}%, rgba(255,255,255,0.25) ${(isMuted ? 0 : volume) * 100}%)`,
                    }}
                  />
                </div>
              </div>
            </div>

            {/* Time display - Hidden su mobile */}
            <div className="ml-1 hidden text-xs font-medium tabular-nums text-white/80 sm:block sm:text-sm">
              {formatTime(currentTime)} / {formatTime(duration)}
            </div>
          </div>

          <div className="flex items-center gap-1 sm:gap-2">
            {/* AirPlay verso la Apple TV */}
            {canAirplay && (
              <button
                onClick={() => (videoRef.current as AirplayVideo | null)?.webkitShowPlaybackTargetPicker?.()}
                className={controlButton}
                aria-label="AirPlay"
                title="AirPlay"
              >
                <Airplay className="h-4 w-4 sm:h-5 sm:w-5" />
              </button>
            )}

            {/* Proporzioni del video */}
            <div className="relative">
              <button
                onClick={() => setFormatOpen((o) => !o)}
                className={controlButton}
                aria-label="Formato del video"
                aria-expanded={formatOpen}
                title="Formato del video"
              >
                <RectangleHorizontal className="h-4 w-4 sm:h-5 sm:w-5" />
              </button>
              {formatOpen && (
                <div className="absolute bottom-full right-0 mb-2 w-52 overflow-hidden rounded-xl bg-ink-3/95 p-1.5 text-sm text-white shadow-2xl ring-1 ring-white/15 backdrop-blur" role="menu">
                  <p className="px-2.5 pb-1 pt-1.5 text-[11px] font-semibold uppercase tracking-wider text-white/45">Proporzioni</p>
                  {ASPECTS.map((a) => (
                    <button
                      key={a.key}
                      role="menuitemradio"
                      aria-checked={aspect === a.key}
                      onClick={() => changeFormat({ aspect: a.key })}
                      className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left transition hover:bg-white/10"
                    >
                      {a.label}
                      {aspect === a.key && <Check className="h-4 w-4 text-primary" />}
                    </button>
                  ))}
                  <div className="my-1 h-px bg-white/10" />
                  <button
                    role="menuitemcheckbox"
                    aria-checked={fill}
                    onClick={() => changeFormat({ fill: !fill })}
                    className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left transition hover:bg-white/10"
                  >
                    <span>
                      Riempi schermo <span className="text-xs text-white/40">(Z)</span>
                    </span>
                    {fill && <Check className="h-4 w-4 text-primary" />}
                  </button>
                </div>
              )}
            </div>

            {/* Riempi schermo: toglie le bande nere ingrandendo il video */}
            <button
              onClick={() => changeFormat({ fill: !fill })}
              className={controlButton}
              aria-label={fill ? 'Mostra il video intero (bande nere)' : 'Riempi lo schermo (toglie le bande nere)'}
              aria-pressed={fill}
              title={fill ? 'Mostra il video intero (Z)' : 'Riempi lo schermo (Z)'}
            >
              {fill ? <Shrink className="h-4 w-4 sm:h-5 sm:w-5" /> : <Expand className="h-4 w-4 sm:h-5 sm:w-5" />}
            </button>

            {/* Fullscreen */}
            <button
              onClick={toggleFullscreen}
              className={controlButton}
              aria-label="Schermo intero"
            >
              <Maximize className="h-4 w-4 sm:h-5 sm:w-5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}