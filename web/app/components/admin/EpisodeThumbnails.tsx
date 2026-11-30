import { useFetcher, useLocation, useRevalidator, useSearchParams } from "@remix-run/react";
import clsx from "clsx";
import { CheckCircle2, ChevronDown, Download, Film, ImageIcon, Loader2, Square, XCircle } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import type { AdminSeason } from "~/components/admin/TitleForm";
import TmdbSearch from "~/components/admin/TmdbSearch";
import type { TmdbEpisode } from "~/components/admin/tmdb";
import { inputClass } from "~/components/auth/Field";
import { primaryButtonClass } from "~/components/detail/DetailActions";

type Reply<T> = { ok: boolean; data?: T; message?: string };
type ActionData = { ok?: boolean; intent?: string; message?: string; notice?: string };
type FramesReply = { ok?: boolean; message?: string; frames?: { miniature: number; saltati: number; errori: { numero: number; messaggio: string }[] } };
type Source = "tmdb" | "video";
/** Stato di ffmpeg sul server (GET /api/admin/strumenti/ffmpeg/) */
type FfmpegStatus = { installato: boolean; programma: string; versione: string | null; errore: string | null };

/** Episodi per richiesta al backend quando si prendono i fotogrammi (come il suo limite) */
const FRAME_CHUNK = 8;

const smallButton =
  "inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-[13px] font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80 disabled:opacity-50";
const outlineButton = clsx(smallButton, "border border-white/15 bg-white/[0.06] text-white hover:bg-white/[0.12]");

/**
 * Miniature degli episodi di una stagione: da TheMovieDB (immagini ufficiali, anche con la
 * numerazione spostata) oppure un fotogramma preso dal video dell'episodio.
 */
export default function EpisodeThumbnails({ kind, title, season }: { kind: "anime" | "serietv"; title: string; season: AdminSeason }) {
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const revalidator = useRevalidator();
  const tmdbId = Number(params.get("tmdb")) || null;
  const [source, setSource] = useState<Source>("tmdb");
  const [replace, setReplace] = useState(false);
  const [tmdbSeason, setTmdbSeason] = useState(String(season.numero_stagione || 1));
  const [firstNumber, setFirstNumber] = useState("1");
  const [stills, setStills] = useState<{ numero: number; url: string }[] | null>(null);
  const [second, setSecond] = useState("150");
  const [frames, setFrames] = useState<{ done: number; total: number; ok: number; errori: { numero: number; messaggio: string }[] } | null>(null);
  const [running, setRunning] = useState(false);
  const stop = useRef(false);
  const tmdbLoad = useFetcher<Reply<TmdbEpisode[]>>();
  // ffmpeg sul server: si controlla quando si apre la scheda "Dal video"
  const ffmpegLoad = useFetcher<Reply<FfmpegStatus>>();
  const ffmpeg = ffmpegLoad.data?.ok ? ffmpegLoad.data.data ?? null : null;
  useEffect(() => {
    if (source === "video" && !ffmpegLoad.data && ffmpegLoad.state === "idle") ffmpegLoad.load("/admin/tmdb?azione=ffmpeg");
    // ffmpegLoad cambia a ogni render
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source]);
  const save = useFetcher<ActionData>();
  const requested = useRef(false);

  const total = season.episodi.length;
  const withThumb = season.episodi.filter((e) => e.thumbnail).length;
  const wanted = season.episodi.filter((e) => replace || !e.thumbnail);

  // Immagini di TMDB, con la numerazione spostata se TMDB divide la stagione (es. 12 + 12)
  useEffect(() => {
    if (!requested.current || tmdbLoad.state !== "idle" || !tmdbLoad.data) return;
    requested.current = false;
    if (!tmdbLoad.data.ok || !tmdbLoad.data.data) return;
    const shift = (Number(firstNumber) || 1) - 1;
    setStills(tmdbLoad.data.data.filter((e) => e.miniatura?.url).map((e) => ({ numero: e.numero + shift, url: e.miniatura!.url })));
    // firstNumber vale al momento del caricamento
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tmdbLoad.state, tmdbLoad.data]);

  useEffect(() => {
    if (save.state !== "idle" || !save.data) return;
    if (save.data.ok) toast.success(save.data.notice ?? "Miniature aggiornate");
    else toast.error("Miniature non salvate", { description: save.data.message });
  }, [save.state, save.data]);

  const pickSeries = (id: number) => {
    const next = new URLSearchParams(params);
    if (id) next.set("tmdb", String(id));
    else next.delete("tmdb");
    setParams(next, { replace: true, preventScrollReset: true });
    setStills(null);
  };

  const loadTmdb = () => {
    if (!tmdbId) return;
    requested.current = true;
    setStills(null);
    tmdbLoad.load(`/admin/tmdb?azione=stagione&id=${tmdbId}&n=${Number(tmdbSeason) || 0}`);
  };

  const wantedNumbers = new Set(wanted.map((e) => e.numero_episodio));
  const usable = (stills ?? []).filter((s) => wantedNumbers.has(s.numero));

  const saveTmdb = () => {
    // Nome vuoto: il backend non rinomina, scarica solo la miniatura
    const episodi = usable.map((s) => ({ numero_episodio: s.numero, nome_episodio: "", miniatura_url: s.url }));
    save.submit(
      { intent: "episodes_rename", season_id: String(season.id), dati: JSON.stringify({ episodi, sostituisci_miniature: replace }) },
      { method: "post", preventScrollReset: true },
    );
  };

  // Dal video: pochi episodi per richiesta, uno dopo l'altro (ffmpeg impiega qualche secondo ciascuno)
  const runFrames = async () => {
    if (running || !wanted.length) return;
    setRunning(true);
    stop.current = false;
    const numbers = wanted.map((e) => e.numero_episodio).sort((a, b) => a - b);
    const progress = { done: 0, total: numbers.length, ok: 0, errori: [] as { numero: number; messaggio: string }[] };
    setFrames({ ...progress });
    const url = `${location.pathname}?_data=${encodeURIComponent("routes/admin.modifica.$kind.$id")}`;
    for (let i = 0; i < numbers.length && !stop.current; i += FRAME_CHUNK) {
      const chunk = numbers.slice(i, i + FRAME_CHUNK);
      const form = new FormData();
      form.set("intent", "episodes_frames");
      form.set("season_id", String(season.id));
      form.set("dati", JSON.stringify({ episodi: chunk, sostituisci: replace, secondo: Number(second) || 150 }));
      let reply: FramesReply;
      try {
        reply = (await (await fetch(url, { method: "POST", body: form })).json()) as FramesReply;
      } catch {
        reply = { ok: false, message: "Richiesta non riuscita." };
      }
      if (reply.ok && reply.frames) {
        progress.ok += reply.frames.miniature;
        progress.errori.push(...reply.frames.errori);
      } else progress.errori.push(...chunk.map((numero) => ({ numero, messaggio: reply.message ?? "non riuscita" })));
      progress.done += chunk.length;
      setFrames({ ...progress, errori: [...progress.errori] });
      // Senza ffmpeg sul server è inutile continuare
      if (progress.errori.some((e) => e.messaggio.includes("ffmpeg non è installato"))) break;
    }
    setRunning(false);
    if (progress.ok) toast.success(`${progress.ok} miniature prese dal video`);
    else toast.error("Nessuna miniatura presa dal video");
    revalidator.revalidate();
  };

  return (
    <details className="group rounded-xl bg-white/[0.03] ring-1 ring-inset ring-white/10">
      <summary className="flex cursor-pointer list-none items-center gap-2 p-3 text-sm font-semibold text-white/85 marker:hidden">
        <ImageIcon className="h-4 w-4 text-primary" aria-hidden />
        Miniature degli episodi
        <span className="text-[12px] font-medium tabular-nums text-white/45">
          {withThumb} di {total}
        </span>
        <ChevronDown className="ml-auto h-4 w-4 transition group-open:rotate-180" aria-hidden />
      </summary>

      <div className="space-y-4 border-t border-white/10 p-3">
        <div className="flex flex-wrap items-center gap-3">
          <div role="tablist" aria-label="Fonte delle miniature" className="inline-flex rounded-full bg-black/30 p-1 ring-1 ring-inset ring-white/10">
            {(
              [
                ["tmdb", "TheMovieDB"],
                ["video", "Dal video"],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                role="tab"
                aria-selected={source === value}
                onClick={() => setSource(value)}
                className={clsx("rounded-full px-3.5 py-1.5 text-sm font-semibold transition", source === value ? "bg-white/10 text-white" : "text-white/55 hover:text-white")}
              >
                {label}
              </button>
            ))}
          </div>
          <label className="flex items-center gap-2 text-sm text-white/70">
            <input type="checkbox" checked={replace} onChange={(e) => setReplace(e.target.checked)} disabled={running} className="h-4 w-4 accent-[#7b61ff]" />
            Sostituisci anche quelle che ci sono già
          </label>
        </div>

        {source === "tmdb" ? (
          !tmdbId ? (
            <div className="space-y-2">
              <p className="text-xs text-white/50">Scegli la serie su TMDB: si usano le immagini ufficiali degli episodi.</p>
              <TmdbSearch kind={kind} initialQuery={title} compact onPickId={(r) => pickSeries(r.tmdb_id)} />
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex flex-wrap items-end gap-2">
                <p className="mr-auto text-sm text-white/65">
                  Serie TMDB <span className="font-mono text-white">#{tmdbId}</span>{" "}
                  <button type="button" onClick={() => pickSeries(0)} className="font-semibold text-white underline decoration-white/30 underline-offset-4 transition hover:decoration-white">
                    cambia
                  </button>
                </p>
                <label className="block">
                  <span className="mb-1 block text-xs font-semibold text-white/60">Stagione su TMDB</span>
                  <input value={tmdbSeason} onChange={(e) => setTmdbSeason(e.target.value)} inputMode="numeric" className={clsx(inputClass, "h-9 w-20 text-center")} />
                </label>
                <label className="block" title="Se TMDB divide la stagione in due (es. 12 + 12), per la seconda parte scrivi 13">
                  <span className="mb-1 block text-xs font-semibold text-white/60">Il suo ep. 1 è il nostro</span>
                  <input value={firstNumber} onChange={(e) => setFirstNumber(e.target.value)} inputMode="numeric" className={clsx(inputClass, "h-9 w-20 text-center")} />
                </label>
                <button type="button" onClick={loadTmdb} disabled={tmdbLoad.state !== "idle"} className={outlineButton}>
                  {tmdbLoad.state !== "idle" ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Download className="h-4 w-4" aria-hidden />}
                  Carica da TMDB
                </button>
              </div>
              {tmdbLoad.state === "idle" && tmdbLoad.data && !tmdbLoad.data.ok && <p className="text-sm text-red-300">{tmdbLoad.data.message}</p>}
              {stills && (
                <div className="flex flex-wrap items-center gap-3 rounded-xl bg-black/20 p-3">
                  <p className="min-w-0 flex-1 text-sm text-white/65">
                    TMDB ha {stills.length} immagini
                    {stills.length > 0 && ` (episodi ${stills[0].numero}–${stills[stills.length - 1].numero})`}: {usable.length} per episodi{" "}
                    {replace ? "di questa stagione" : "senza miniatura"}.
                  </p>
                  <button type="button" onClick={saveTmdb} disabled={!usable.length || save.state !== "idle"} className={clsx(primaryButtonClass, "h-10 px-5 text-sm disabled:opacity-50")}>
                    {save.state !== "idle" ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Download className="h-4 w-4" aria-hidden />}
                    Scarica {usable.length} miniature
                  </button>
                </div>
              )}
            </div>
          )
        ) : (
          <div className="space-y-3">
            <p className="text-xs leading-relaxed text-white/55">
              Un fotogramma dal video di ogni episodio (dal suo link), dopo la sigla. Serve per gli episodi che su TMDB non
              hanno immagini.
            </p>
            <p role="status" className="flex items-center gap-1.5 text-xs">
              {ffmpegLoad.state !== "idle" && !ffmpeg ? (
                <span className="inline-flex items-center gap-1.5 text-white/50">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
                  Controllo di ffmpeg…
                </span>
              ) : ffmpeg?.installato ? (
                <span className="inline-flex items-center gap-1.5 text-emerald-300">
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden />
                  ffmpeg installato{ffmpeg.versione ? ` (${ffmpeg.versione})` : ""}
                </span>
              ) : ffmpeg ? (
                <span className="inline-flex items-start gap-1.5 text-red-300">
                  <XCircle className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden />
                  {ffmpeg.errore ?? "ffmpeg non installato"} Sul server: sudo apt install ffmpeg.
                </span>
              ) : null}
            </p>
            <div className="flex flex-wrap items-end gap-2">
              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-white/60">Al secondo</span>
                <input value={second} onChange={(e) => setSecond(e.target.value)} inputMode="numeric" disabled={running} className={clsx(inputClass, "h-9 w-24 text-center")} />
              </label>
              <span className="pb-2 text-xs tabular-nums text-white/40">
                = {Math.floor((Number(second) || 0) / 60)}:{String((Number(second) || 0) % 60).padStart(2, "0")}
              </span>
              <button
                type="button"
                onClick={runFrames}
                disabled={running || !wanted.length || ffmpeg?.installato === false}
                className={clsx(primaryButtonClass, "ml-auto h-10 px-5 text-sm disabled:opacity-50")}
              >
                {running ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Film className="h-4 w-4" aria-hidden />}
                {running ? "Fotogrammi in corso…" : `Prendi ${wanted.length} fotogrammi`}
              </button>
              {running && (
                <button type="button" onClick={() => (stop.current = true)} className={outlineButton}>
                  <Square className="h-3.5 w-3.5 fill-current" aria-hidden />
                  Fermati
                </button>
              )}
            </div>
            {frames && (
              <div role="status" className="space-y-2 rounded-xl bg-black/20 p-3 text-sm">
                <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
                  <div className="h-full bg-white transition-[width] duration-500" style={{ width: `${(frames.done / frames.total) * 100}%` }} />
                </div>
                <p className="text-white/70 tabular-nums">
                  {frames.done} di {frames.total} · <span className="text-emerald-300">{frames.ok} miniature</span>
                  {frames.errori.length > 0 && <span className="text-amber-300"> · {frames.errori.length} non riuscite</span>}
                </p>
                {frames.errori.length > 0 && !running && (
                  <ul className="space-y-0.5 text-[12.5px] text-white/55">
                    {frames.errori.slice(0, 12).map((e) => (
                      <li key={e.numero}>
                        <span className="tabular-nums text-white/80">E{e.numero}</span> · {e.messaggio}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </details>
  );
}
