import { useFetcher, useSearchParams } from "@remix-run/react";
import clsx from "clsx";
import { ChevronDown, ClipboardPaste, Download, ListPlus, Loader2, Plus, Wand2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { AdminSeason } from "~/components/admin/TitleForm";
import TmdbSearch from "~/components/admin/TmdbSearch";
import { linkFromPattern, type ImportedEpisode, type TmdbEpisode } from "~/components/admin/tmdb";
import { inputClass } from "~/components/auth/Field";
import { primaryButtonClass } from "~/components/detail/DetailActions";

type Reply<T> = { ok: boolean; data?: T; message?: string };
type ActionData = { ok?: boolean; intent?: string; message?: string; notice?: string };

const smallButton =
  "inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-[13px] font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80 disabled:opacity-50";
const outlineButton = clsx(smallButton, "border border-white/15 bg-white/[0.06] text-white hover:bg-white/[0.12]");

/**
 * Nomi (e miniature) degli episodi da TheMovieDB: rinomina gli episodi già presenti oppure
 * prepara l'inserimento in blocco di quelli nuovi.
 */
export default function EpisodeNamesImporter({
  kind,
  title,
  season,
  onPrepareBulk,
}: {
  kind: "anime" | "serietv";
  title: string;
  season: AdminSeason;
  onPrepareBulk: (text: string, first: number) => void;
}) {
  const [params, setParams] = useSearchParams();
  const tmdbId = Number(params.get("tmdb")) || null;
  const [seasonNumber, setSeasonNumber] = useState(String(season.numero_stagione || 1));
  const [rows, setRows] = useState<ImportedEpisode[]>([]);
  const [withThumbs, setWithThumbs] = useState(true);
  const [replaceThumbs, setReplaceThumbs] = useState(false);
  const [pattern, setPattern] = useState("");
  // TMDB a volte divide una stagione in due (es. 12 + 12): l'episodio 1 di TMDB diventa il nostro "firstNumber"
  const [firstNumber, setFirstNumber] = useState("1");
  const tmdbLoad = useFetcher<Reply<TmdbEpisode[]>>();
  const rename = useFetcher<ActionData>();
  // Solo i caricamenti chiesti con un pulsante riempiono la tabella: Remix ricarica i fetcher
  // dopo ogni salvataggio e non deve sovrascrivere le righe già modificate
  const requested = useRef<"tmdb" | null>(null);

  useEffect(() => {
    if (requested.current !== "tmdb" || tmdbLoad.state !== "idle" || !tmdbLoad.data) return;
    requested.current = null;
    if (tmdbLoad.data.ok && tmdbLoad.data.data) {
      const shift = (Number(firstNumber) || 1) - 1;
      setRows(tmdbLoad.data.data.map((e) => ({ numero: e.numero + shift, nome: e.nome, miniatura: e.miniatura?.url ?? null })));
    }
    // firstNumber vale al momento del caricamento
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tmdbLoad.state, tmdbLoad.data]);

  const existing = useMemo(() => new Map(season.episodi.map((e) => [e.numero_episodio, e])), [season.episodi]);
  const toRename = rows.filter((r) => {
    const ep = existing.get(r.numero);
    return ep && (ep.nome_episodio !== r.nome || (withThumbs && r.miniatura && (!ep.thumbnail || replaceThumbs)));
  });
  const fresh = rows.filter((r) => !existing.has(r.numero));

  const pickSeries = (id: number) => {
    const next = new URLSearchParams(params);
    if (id) next.set("tmdb", String(id));
    else next.delete("tmdb");
    setParams(next, { replace: true, preventScrollReset: true });
  };

  const loadTmdb = () => {
    if (!tmdbId) return;
    requested.current = "tmdb";
    tmdbLoad.load(`/admin/tmdb?azione=stagione&id=${tmdbId}&n=${Number(seasonNumber) || 0}`);
  };

  const submitRename = () => {
    const episodi = toRename.map((r) => ({
      numero_episodio: r.numero,
      nome_episodio: r.nome,
      miniatura_url: withThumbs ? r.miniatura ?? null : null,
    }));
    rename.submit(
      { intent: "episodes_rename", season_id: String(season.id), dati: JSON.stringify({ episodi, sostituisci_miniature: replaceThumbs }) },
      { method: "post", preventScrollReset: true },
    );
  };

  // Episodi nuovi senza link: il video si aggiunge poi dalla modifica dell'episodio
  const createMissing = () => {
    const episodi = fresh.map((r) => ({ numero_episodio: r.numero, nome_episodio: r.nome, miniatura_url: withThumbs ? r.miniatura ?? null : null }));
    rename.submit(
      { intent: "episodes_rename", season_id: String(season.id), dati: JSON.stringify({ episodi, sostituisci_miniature: false, crea_mancanti: true }) },
      { method: "post", preventScrollReset: true },
    );
  };

  const prepareBulk = () => {
    const lines = fresh.map((r) => `${r.numero} | ${r.nome} | ${pattern.trim() ? linkFromPattern(pattern.trim(), r.numero) : ""}`);
    onPrepareBulk(lines.join("\n"), fresh[0]?.numero ?? 1);
  };

  return (
    <details className="group rounded-xl bg-white/[0.03] ring-1 ring-inset ring-white/10">
      <summary className="flex cursor-pointer list-none items-center gap-2 p-3 text-sm font-semibold text-white/85 marker:hidden">
        <Wand2 className="h-4 w-4 text-primary" aria-hidden />
        Importa i nomi degli episodi (TMDB)
        <ChevronDown className="ml-auto h-4 w-4 transition group-open:rotate-180" aria-hidden />
      </summary>

      <div className="space-y-4 border-t border-white/10 p-3">
        {!tmdbId ? (
          <div className="space-y-2">
            <p className="text-xs text-white/50">Scegli la serie su TMDB: i nomi arrivano in italiano (in inglese se manca la traduzione), con le miniature.</p>
            <TmdbSearch kind={kind} initialQuery={title} compact onPickId={(r) => pickSeries(r.tmdb_id)} />
          </div>
        ) : (
          <div className="flex flex-wrap items-end gap-2">
            <p className="mr-auto text-sm text-white/65">
              Serie TMDB <span className="font-mono text-white">#{tmdbId}</span>{" "}
              <button type="button" onClick={() => pickSeries(0)} className="font-semibold text-white underline decoration-white/30 underline-offset-4 transition hover:decoration-white">
                cambia
              </button>
            </p>
            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-white/60">Stagione su TMDB</span>
              <input value={seasonNumber} onChange={(e) => setSeasonNumber(e.target.value)} inputMode="numeric" className={clsx(inputClass, "h-9 w-20 text-center")} />
            </label>
            <label className="block" title="Se TMDB divide la stagione in due (es. 12 + 12), per la seconda parte scrivi 13">
              <span className="mb-1 block text-xs font-semibold text-white/60">Il suo ep. 1 è il nostro</span>
              <input value={firstNumber} onChange={(e) => setFirstNumber(e.target.value)} inputMode="numeric" className={clsx(inputClass, "h-9 w-20 text-center")} />
            </label>
            <button type="button" onClick={loadTmdb} disabled={tmdbLoad.state !== "idle"} className={outlineButton}>
              {tmdbLoad.state !== "idle" ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Download className="h-4 w-4" aria-hidden />}
              Carica gli episodi
            </button>
            {tmdbLoad.data && !tmdbLoad.data.ok && <p className="w-full text-sm text-red-300">{tmdbLoad.data.message}</p>}
          </div>
        )}

        {rows.length > 0 && (
          <div className="space-y-3">
            <div className="max-h-80 overflow-y-auto rounded-xl ring-1 ring-inset ring-white/10">
              <table className="w-full text-left text-sm">
                <thead className="sticky top-0 bg-[#171a24] text-xs uppercase tracking-wider text-white/45">
                  <tr>
                    <th className="w-14 px-3 py-2">N.</th>
                    <th className="px-3 py-2">Nome</th>
                    <th className="w-28 px-3 py-2">Stato</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {rows.map((row, index) => {
                    const ep = existing.get(row.numero);
                    const state = !ep ? "nuovo" : ep.nome_episodio === row.nome ? "uguale" : "rinomina";
                    return (
                      <tr key={row.numero}>
                        <td className="px-3 py-1.5 font-mono tabular-nums text-white/70">{row.numero}</td>
                        <td className="px-3 py-1.5">
                          <input
                            value={row.nome}
                            maxLength={200}
                            aria-label={`Nome dell'episodio ${row.numero}`}
                            onChange={(e) => setRows((list) => list.map((r, i) => (i === index ? { ...r, nome: e.target.value } : r)))}
                            className="w-full rounded-md bg-transparent px-1.5 py-1 text-white outline-none ring-primary/60 focus:bg-black/30 focus:ring-1"
                          />
                          {ep && state === "rinomina" && <p className="truncate px-1.5 text-xs text-white/35 line-through">{ep.nome_episodio}</p>}
                        </td>
                        <td className="px-3 py-1.5">
                          <span
                            className={clsx(
                              "rounded-full px-2 py-0.5 text-[11px] font-semibold",
                              state === "nuovo" ? "bg-sky-500/15 text-sky-200" : state === "rinomina" ? "bg-amber-500/15 text-amber-200" : "bg-white/5 text-white/45",
                            )}
                          >
                            {state === "nuovo" ? "da inserire" : state}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {season.episodi.length > 0 && (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl bg-black/20 p-3">
                <label className="flex items-center gap-2 text-sm text-white/70">
                  <input type="checkbox" checked={withThumbs} onChange={(e) => setWithThumbs(e.target.checked)} className="h-4 w-4 accent-[#7b61ff]" />
                  Anche le miniature
                </label>
                {withThumbs && (
                  <label className="flex items-center gap-2 text-sm text-white/70">
                    <input type="checkbox" checked={replaceThumbs} onChange={(e) => setReplaceThumbs(e.target.checked)} className="h-4 w-4 accent-[#7b61ff]" />
                    Sostituisci quelle che ci sono già
                  </label>
                )}
                <button type="button" onClick={submitRename} disabled={toRename.length === 0 || rename.state !== "idle"} className={clsx(primaryButtonClass, "ml-auto h-10 px-5 text-sm disabled:opacity-50")}>
                  {rename.state !== "idle" ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Wand2 className="h-4 w-4" aria-hidden />}
                  Aggiorna {toRename.length} episodi esistenti
                </button>
                {rename.state === "idle" && rename.data && (
                  <p className={clsx("w-full text-sm", rename.data.ok ? "text-emerald-300" : "text-red-300")}>{rename.data.ok ? rename.data.notice : rename.data.message}</p>
                )}
              </div>
            )}

            {fresh.length > 0 && (
              <div className="flex flex-wrap items-end gap-3 rounded-xl bg-black/20 p-3">
                <label className="block min-w-0 flex-1">
                  <span className="mb-1 block text-xs font-semibold text-white/60">
                    Modello del link (facoltativo): <code className="rounded bg-black/40 px-1">{"{nn}"}</code> = numero con lo zero
                  </span>
                  <input
                    value={pattern}
                    onChange={(e) => setPattern(e.target.value)}
                    spellCheck={false}
                    placeholder="https://cdn.example.com/Titolo/E{nn}.m3u8"
                    className={clsx(inputClass, "h-10 font-mono text-[13px]")}
                  />
                </label>
                <button type="button" onClick={prepareBulk} className={clsx(smallButton, "h-10 border border-white/15 bg-white/[0.06] text-white hover:bg-white/[0.12]")}>
                  <ListPlus className="h-4 w-4" aria-hidden />
                  Prepara {fresh.length} episodi nuovi
                </button>
                <p className="w-full text-xs text-white/45">
                  <ClipboardPaste className="mr-1 inline h-3.5 w-3.5" aria-hidden />
                  Con un link di Filasette: le righe finiscono nell&apos;inserimento in blocco qui sotto, controlla i link prima di inserirli.
                </p>
                <div className="flex w-full flex-wrap items-center gap-3 border-t border-white/10 pt-3">
                  <p className="min-w-0 flex-1 text-xs leading-relaxed text-white/55">
                    Senza link: gli episodi vengono creati con il nome{withThumbs ? " e la miniatura" : ""}; il video si aggiunge poi
                    modificando l&apos;episodio.
                  </p>
                  <button type="button" onClick={createMissing} disabled={rename.state !== "idle"} className={clsx(primaryButtonClass, "h-10 px-5 text-sm disabled:opacity-50")}>
                    {rename.state !== "idle" ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Plus className="h-4 w-4" aria-hidden />}
                    Aggiungi {fresh.length} episodi senza link
                  </button>
                  {rename.state === "idle" && rename.data && season.episodi.length === 0 && (
                    <p className={clsx("w-full text-sm", rename.data.ok ? "text-emerald-300" : "text-red-300")}>{rename.data.ok ? rename.data.notice : rename.data.message}</p>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </details>
  );
}
