import { Link, useFetcher } from "@remix-run/react";
import clsx from "clsx";
import { AlertTriangle, Film, Loader2, Search, Sparkles, X } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import type { TmdbPrefill, TmdbResult } from "~/components/admin/tmdb";
import { inputClass } from "~/components/auth/Field";
import { primaryButtonClass } from "~/components/detail/DetailActions";

type Reply<T> = { ok: boolean; data?: T; message?: string };

/**
 * Ricerca su TheMovieDB: scelto un risultato, la scheda (titolo, trama, voto, generi, immagini,
 * trailer…) viene passata a `onPick` per compilare il form. `compact` = solo la scelta della serie.
 */
export default function TmdbSearch({
  kind,
  initialQuery = "",
  onPick,
  onPickId,
  compact = false,
}: {
  kind: "film" | "anime" | "serietv";
  initialQuery?: string;
  onPick?: (prefill: TmdbPrefill) => void;
  /** In alternativa a onPick: basta l'id TMDB (es. per gli episodi) */
  onPickId?: (result: TmdbResult) => void;
  compact?: boolean;
}) {
  const search = useFetcher<Reply<TmdbResult[]>>();
  const details = useFetcher<Reply<TmdbPrefill>>();
  const [query, setQuery] = useState(initialQuery);
  const [picked, setPicked] = useState<number | null>(null);
  const handled = useRef<unknown>(null);

  const run = (event?: FormEvent) => {
    event?.preventDefault();
    if (!query.trim()) return;
    search.load(`/admin/tmdb?azione=cerca&tipo=${kind}&q=${encodeURIComponent(query.trim())}`);
  };

  // Scheda arrivata: la si passa al form una volta sola
  useEffect(() => {
    if (details.state !== "idle" || !details.data || handled.current === details.data) return;
    handled.current = details.data;
    if (details.data.ok && details.data.data) onPick?.(details.data.data);
  }, [details.state, details.data, onPick]);

  const choose = (result: TmdbResult) => {
    setPicked(result.tmdb_id);
    if (onPickId) onPickId(result);
    if (onPick) details.load(`/admin/tmdb?azione=scheda&tipo=${kind}&id=${result.tmdb_id}`);
  };

  const results = search.data?.ok ? search.data.data ?? [] : [];
  const error = (search.data && !search.data.ok && search.data.message) || (details.data && !details.data.ok && details.data.message);
  const searching = search.state !== "idle";

  return (
    <div className="space-y-4">
      <form onSubmit={run} role="search" className="flex gap-2">
        <label className="relative min-w-0 flex-1">
          <span className="sr-only">Cerca su TMDB</span>
          <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-white/40" aria-hidden />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={kind === "film" ? "Titolo del film…" : kind === "anime" ? "Titolo dell'anime…" : "Titolo della serie…"}
            className={clsx(inputClass, "pl-10", compact && "h-10")}
          />
        </label>
        <button type="submit" disabled={searching || !query.trim()} className={clsx(primaryButtonClass, compact ? "h-10 px-4 text-sm" : "h-12 px-5 text-sm", "disabled:opacity-60")}>
          {searching ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Search className="h-4 w-4" aria-hidden />}
          Cerca
        </button>
      </form>

      {error && <p className="text-sm text-red-300">{error}</p>}
      {search.data?.ok && results.length === 0 && !searching && <p className="text-sm text-white/55">Nessun risultato su TMDB: prova con il titolo originale o in inglese.</p>}

      {results.length > 0 && (
        <ul className={clsx("grid gap-3", compact ? "sm:grid-cols-2" : "sm:grid-cols-2 xl:grid-cols-3")}>
          {results.map((r) => {
            const loading = picked === r.tmdb_id && details.state !== "idle";
            return (
              <li key={r.tmdb_id}>
                <button
                  type="button"
                  onClick={() => choose(r)}
                  disabled={details.state !== "idle"}
                  className={clsx(
                    "flex w-full gap-3 rounded-xl p-2.5 text-left ring-1 ring-inset transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80 disabled:cursor-wait",
                    picked === r.tmdb_id ? "bg-white/[0.08] ring-white/50" : "bg-white/[0.03] ring-white/10 hover:bg-white/[0.07] hover:ring-white/25",
                  )}
                >
                  <div className="relative aspect-[2/3] w-14 shrink-0 overflow-hidden rounded-lg bg-black/40">
                    {r.poster ? <img src={r.poster} alt="" loading="lazy" className="h-full w-full object-cover" /> : <Film className="absolute inset-0 m-auto h-5 w-5 text-white/25" aria-hidden />}
                    {loading && (
                      <span className="absolute inset-0 flex items-center justify-center bg-black/60">
                        <Loader2 className="h-5 w-5 animate-spin text-white" aria-hidden />
                      </span>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="line-clamp-2 text-sm font-semibold text-white">
                      {r.titolo} {r.anno && <span className="font-normal text-white/45">({r.anno})</span>}
                    </p>
                    {r.titolo_originale && <p className="truncate text-xs text-white/45">{r.titolo_originale}</p>}
                    {!compact && r.descrizione && <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-white/55">{r.descrizione}</p>}
                    {kind === "anime" && r.animazione && (
                      <span className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-primary">
                        <Sparkles className="h-3 w-3" aria-hidden />
                        Animazione
                      </span>
                    )}
                  </div>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/** Riquadro "importato da TMDB" con la possibilità di tornare al form vuoto. */
export function TmdbBadge({ prefill, kind, onClear }: { prefill: TmdbPrefill; kind: string; onClear: () => void }) {
  return (
    <div className="space-y-3">
      {prefill.esistenti.length > 0 && (
        <div role="alert" className="rounded-xl bg-amber-500/10 px-4 py-3 text-sm text-amber-100 ring-1 ring-inset ring-amber-400/30">
          <p className="flex items-center gap-2 font-semibold">
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden />
            Nel catalogo c&apos;è già un titolo con questo nome: controlla di non creare un doppione.
          </p>
          <ul className="mt-1.5 space-y-0.5 pl-6">
            {prefill.esistenti.map((e) => (
              <li key={e.id}>
                <Link to={`/admin/modifica/${kind}/${e.id}`} className="font-semibold text-white underline-offset-2 hover:underline">
                  {e.titolo}
                </Link>
                {e.bozza && <span className="text-amber-200/70"> (bozza)</span>}
              </li>
            ))}
          </ul>
        </div>
      )}
      <TmdbImported prefill={prefill} onClear={onClear} />
    </div>
  );
}

function TmdbImported({ prefill, onClear }: { prefill: TmdbPrefill; onClear: () => void }) {
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-xl bg-emerald-500/10 px-4 py-3 text-sm text-emerald-100 ring-1 ring-inset ring-emerald-400/30">
      {prefill.poster && <img src={prefill.poster.anteprima} alt="" className="h-12 w-8 rounded object-cover" />}
      <p className="min-w-0 flex-1">
        Dati importati da TMDB per <strong className="text-white">{prefill.titolo}</strong>. Controllali e completa il resto: le immagini vengono
        scaricate e convertite in WebP alla pubblicazione.
      </p>
      <button type="button" onClick={onClear} className="inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-[13px] font-semibold text-white/80 transition hover:bg-white/10 hover:text-white">
        <X className="h-4 w-4" aria-hidden />
        Ricomincia a mano
      </button>
    </div>
  );
}
