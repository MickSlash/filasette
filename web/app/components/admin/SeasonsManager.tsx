import { useFetcher } from "@remix-run/react";
import clsx from "clsx";
import { ChevronDown, ImageIcon, Layers, Link2, ListPlus, Loader2, Pencil, Plus, Trash2, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import EpisodeNamesImporter from "~/components/admin/EpisodeNamesImporter";
import EpisodeThumbnails from "~/components/admin/EpisodeThumbnails";
import type { AdminEpisode, AdminSeason, AdminSpecial } from "~/components/admin/TitleForm";
import { Card } from "~/components/admin/TitleForm";
import Field, { inputClass } from "~/components/auth/Field";
import { primaryButtonClass } from "~/components/detail/DetailActions";

type FetcherData = { ok?: boolean; intent?: string; fields?: Record<string, string[]>; message?: string; notice?: string };

const smallButton =
  "inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-[13px] font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80 disabled:opacity-50";

function seasonLabel(n: number) {
  return n === 0 ? "Speciali" : `Stagione ${n}`;
}

function Feedback({ data }: { data?: FetcherData }) {
  if (!data) return null;
  if (data.message && !data.ok) return <p className="text-sm text-red-300">{data.message}</p>;
  if (data.notice) return <p className="text-sm text-emerald-300">{data.notice}</p>;
  return null;
}

/** Riga di un episodio: dati, modifica in linea ed eliminazione. */
function EpisodeRow({ episode }: { episode: AdminEpisode }) {
  const edit = useFetcher<FetcherData>();
  const remove = useFetcher<FetcherData>();
  const [open, setOpen] = useState(false);
  const deleting = remove.state !== "idle";

  // Chiude il pannello di modifica dopo un salvataggio riuscito
  useEffect(() => {
    if (edit.state === "idle" && edit.data?.ok) setOpen(false);
  }, [edit.state, edit.data]);

  return (
    <li className={clsx("rounded-xl bg-white/[0.03] ring-1 ring-inset ring-white/10 transition", deleting && "opacity-40")}>
      <div className="flex items-center gap-3 p-2.5 sm:gap-4">
        <div className="relative aspect-video w-24 shrink-0 overflow-hidden rounded-lg bg-black/40 sm:w-32">
          {episode.thumbnail ? (
            <img src={episode.thumbnail} alt="" loading="lazy" className="h-full w-full object-cover" />
          ) : (
            <ImageIcon className="absolute inset-0 m-auto h-5 w-5 text-white/25" aria-hidden />
          )}
          <span className="absolute bottom-1 left-1 rounded bg-black/75 px-1.5 text-[11px] font-bold tabular-nums text-white">E{episode.numero_episodio}</span>
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-white">{episode.nome_episodio}</p>
          <p className="mt-0.5 flex items-center gap-1 truncate text-xs text-white/45">
            <Link2 className="h-3 w-3 shrink-0" aria-hidden />
            {episode.streaming_url ?? <span className="text-amber-300">link mancante</span>}
          </p>
        </div>
        <div className="flex shrink-0 gap-1">
          <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className={clsx(smallButton, "text-white/70 hover:bg-white/10 hover:text-white")}>
            <Pencil className="h-4 w-4" aria-hidden />
            <span className="max-sm:sr-only">Modifica</span>
          </button>
          <remove.Form
            method="post"
            onSubmit={(event) => {
              if (!confirm(`Eliminare l'episodio ${episode.numero_episodio} "${episode.nome_episodio}"?`)) event.preventDefault();
            }}
          >
            <input type="hidden" name="intent" value="episode_delete" />
            <input type="hidden" name="episode_id" value={episode.id} />
            <button type="submit" disabled={deleting} aria-label={`Elimina l'episodio ${episode.numero_episodio}`} className={clsx(smallButton, "text-white/60 hover:bg-red-500/20 hover:text-red-200")}>
              {deleting ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Trash2 className="h-4 w-4" aria-hidden />}
            </button>
          </remove.Form>
        </div>
      </div>

      {open && (
        <edit.Form method="post" encType="multipart/form-data" className="grid gap-3 border-t border-white/10 p-3 sm:grid-cols-[110px_minmax(0,1fr)]">
          <input type="hidden" name="intent" value="episode_update" />
          <input type="hidden" name="episode_id" value={episode.id} />
          <Field label="Numero" name="numero_episodio" inputMode="numeric" defaultValue={String(episode.numero_episodio)} error={edit.data?.fields?.numero_episodio} />
          <Field label="Nome" name="nome_episodio" defaultValue={episode.nome_episodio} maxLength={200} error={edit.data?.fields?.nome_episodio} />
          <div className="sm:col-span-2">
            <Field label="Link (.m3u8)" name="streaming_url" type="url" defaultValue={episode.streaming_url ?? ""} error={edit.data?.fields?.streaming_url} />
          </div>
          <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
            <label className="text-sm text-white/70">
              <span className="mr-2 font-semibold">Nuova thumbnail</span>
              <input type="file" name="thumbnail" accept="image/jpeg,image/png,image/gif,image/webp" className="text-xs text-white/60 file:mr-2 file:rounded-full file:border-0 file:bg-white/10 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-white" />
            </label>
            {episode.thumbnail && (
              <label className="flex items-center gap-2 text-sm text-white/70">
                <input type="checkbox" name="rimuovi_thumbnail" className="h-4 w-4 accent-[#7b61ff]" />
                Togli la thumbnail
              </label>
            )}
            <div className="ml-auto flex gap-2">
              <button type="button" onClick={() => setOpen(false)} className={clsx(smallButton, "text-white/70 hover:bg-white/10")}>
                <X className="h-4 w-4" aria-hidden />
                Annulla
              </button>
              <button type="submit" disabled={edit.state !== "idle"} className={clsx(primaryButtonClass, "h-9 px-4 text-[13px] disabled:opacity-60")}>
                {edit.state !== "idle" && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
                Salva episodio
              </button>
            </div>
          </div>
          {edit.data?.message && !edit.data.ok && <p className="text-sm text-red-300 sm:col-span-2">{edit.data.message}</p>}
        </edit.Form>
      )}
    </li>
  );
}

/** Riga di un video speciale (OVA, corto…): come un episodio ma senza numero. */
function SpecialRow({ special }: { special: AdminSpecial }) {
  const edit = useFetcher<FetcherData>();
  const remove = useFetcher<FetcherData>();
  const [open, setOpen] = useState(false);
  const deleting = remove.state !== "idle";

  useEffect(() => {
    if (edit.state === "idle" && edit.data?.ok) setOpen(false);
  }, [edit.state, edit.data]);

  return (
    <li className={clsx("rounded-xl bg-white/[0.03] ring-1 ring-inset ring-white/10 transition", deleting && "opacity-40")}>
      <div className="flex items-center gap-3 p-2.5 sm:gap-4">
        <div className="relative aspect-video w-24 shrink-0 overflow-hidden rounded-lg bg-black/40 sm:w-32">
          {special.thumbnail ? (
            <img src={special.thumbnail} alt="" loading="lazy" className="h-full w-full object-cover" />
          ) : (
            <ImageIcon className="absolute inset-0 m-auto h-5 w-5 text-white/25" aria-hidden />
          )}
          <span className="absolute bottom-1 left-1 rounded bg-black/75 px-1.5 text-[11px] font-bold text-white">SP</span>
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-white">{special.titolo}</p>
          <p className="mt-0.5 flex items-center gap-1 truncate text-xs text-white/45">
            <Link2 className="h-3 w-3 shrink-0" aria-hidden />
            {special.streaming_url ?? <span className="text-amber-300">link mancante</span>}
          </p>
        </div>
        <div className="flex shrink-0 gap-1">
          <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className={clsx(smallButton, "text-white/70 hover:bg-white/10 hover:text-white")}>
            <Pencil className="h-4 w-4" aria-hidden />
            <span className="max-sm:sr-only">Modifica</span>
          </button>
          <remove.Form
            method="post"
            onSubmit={(event) => {
              if (!confirm(`Eliminare lo speciale "${special.titolo}"?`)) event.preventDefault();
            }}
          >
            <input type="hidden" name="intent" value="special_delete" />
            <input type="hidden" name="special_id" value={special.id} />
            <button type="submit" disabled={deleting} aria-label={`Elimina lo speciale ${special.titolo}`} className={clsx(smallButton, "text-white/60 hover:bg-red-500/20 hover:text-red-200")}>
              {deleting ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Trash2 className="h-4 w-4" aria-hidden />}
            </button>
          </remove.Form>
        </div>
      </div>
      {remove.data?.message && !remove.data.ok && <p className="px-3 pb-2 text-sm text-red-300">{remove.data.message}</p>}

      {open && (
        <edit.Form method="post" encType="multipart/form-data" className="grid gap-3 border-t border-white/10 p-3">
          <input type="hidden" name="intent" value="special_update" />
          <input type="hidden" name="special_id" value={special.id} />
          <Field label="Titolo" name="titolo" defaultValue={special.titolo} maxLength={120} error={edit.data?.fields?.titolo} />
          <Field label="Link (.m3u8)" name="streaming_url" type="url" defaultValue={special.streaming_url ?? ""} error={edit.data?.fields?.streaming_url} />
          <div className="flex flex-wrap items-center gap-3">
            <label className="text-sm text-white/70">
              <span className="mr-2 font-semibold">Nuova thumbnail</span>
              <input type="file" name="thumbnail" accept="image/jpeg,image/png,image/gif,image/webp" className="text-xs text-white/60 file:mr-2 file:rounded-full file:border-0 file:bg-white/10 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-white" />
            </label>
            {special.thumbnail && (
              <label className="flex items-center gap-2 text-sm text-white/70">
                <input type="checkbox" name="rimuovi_thumbnail" className="h-4 w-4 accent-[#7b61ff]" />
                Togli la thumbnail
              </label>
            )}
            <div className="ml-auto flex gap-2">
              <button type="button" onClick={() => setOpen(false)} className={clsx(smallButton, "text-white/70 hover:bg-white/10")}>
                <X className="h-4 w-4" aria-hidden />
                Annulla
              </button>
              <button type="submit" disabled={edit.state !== "idle"} className={clsx(primaryButtonClass, "h-9 px-4 text-[13px] disabled:opacity-60")}>
                {edit.state !== "idle" && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
                Salva speciale
              </button>
            </div>
          </div>
          {edit.data?.message && !edit.data.ok && <p className="text-sm text-red-300">{edit.data.message}</p>}
        </edit.Form>
      )}
    </li>
  );
}

/** Aggiunta di un video speciale alla stagione (titolo, link, thumbnail facoltativa). */
function AddSpecial({ seasonId }: { seasonId: number }) {
  const fetcher = useFetcher<FetcherData>();
  const form = useRef<HTMLFormElement>(null);
  const busy = fetcher.state !== "idle";

  useEffect(() => {
    if (fetcher.state === "idle" && fetcher.data?.ok) form.current?.reset();
  }, [fetcher.state, fetcher.data]);

  return (
    <fetcher.Form ref={form} method="post" encType="multipart/form-data" className="grid gap-3">
      <input type="hidden" name="intent" value="special_create" />
      <input type="hidden" name="season_id" value={seasonId} />
      <Field label="Titolo" name="titolo" placeholder="Es. OVA, film, episodio extra" maxLength={120} error={fetcher.data?.fields?.titolo} />
      <Field label="Link (.m3u8)" name="streaming_url" type="url" placeholder="https://cdn.example.com/…/speciale.m3u8" error={fetcher.data?.fields?.streaming_url} />
      <div className="flex flex-wrap items-center gap-3">
        <label className="text-sm text-white/70">
          <span className="mr-2 font-semibold">Thumbnail</span>
          <input type="file" name="thumbnail" accept="image/jpeg,image/png,image/gif,image/webp" className="text-xs text-white/60 file:mr-2 file:rounded-full file:border-0 file:bg-white/10 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-white" />
        </label>
        <button type="submit" disabled={busy} className={clsx(primaryButtonClass, "ml-auto h-10 px-5 text-sm disabled:opacity-60")}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Plus className="h-4 w-4" aria-hidden />}
          Aggiungi speciale
        </button>
      </div>
      <Feedback data={fetcher.data} />
    </fetcher.Form>
  );
}

/** Aggiunta di un episodio singolo, con thumbnail facoltativa. */
function AddEpisode({ seasonId, nextNumber }: { seasonId: number; nextNumber: number }) {
  const fetcher = useFetcher<FetcherData>();
  const form = useRef<HTMLFormElement>(null);
  const busy = fetcher.state !== "idle";

  useEffect(() => {
    if (fetcher.state === "idle" && fetcher.data?.ok) form.current?.reset();
  }, [fetcher.state, fetcher.data]);

  return (
    <fetcher.Form ref={form} method="post" encType="multipart/form-data" className="grid gap-3 sm:grid-cols-[110px_minmax(0,1fr)]">
      <input type="hidden" name="intent" value="episode_create" />
      <input type="hidden" name="season_id" value={seasonId} />
      <Field key={`n-${nextNumber}`} label="Numero" name="numero_episodio" inputMode="numeric" defaultValue={String(nextNumber)} error={fetcher.data?.fields?.numero_episodio} />
      <Field label="Nome" name="nome_episodio" placeholder="Titolo dell'episodio" maxLength={200} error={fetcher.data?.fields?.nome_episodio} />
      <div className="sm:col-span-2">
        <Field label="Link (.m3u8)" name="streaming_url" type="url" placeholder="https://cdn.example.com/…/episodio.m3u8" error={fetcher.data?.fields?.streaming_url} />
      </div>
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
        <label className="text-sm text-white/70">
          <span className="mr-2 font-semibold">Thumbnail</span>
          <input type="file" name="thumbnail" accept="image/jpeg,image/png,image/gif,image/webp" className="text-xs text-white/60 file:mr-2 file:rounded-full file:border-0 file:bg-white/10 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-white" />
        </label>
        <button type="submit" disabled={busy} className={clsx(primaryButtonClass, "ml-auto h-10 px-5 text-sm disabled:opacity-60")}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Plus className="h-4 w-4" aria-hidden />}
          Aggiungi episodio
        </button>
      </div>
      <div className="sm:col-span-2">
        <Feedback data={fetcher.data} />
      </div>
    </fetcher.Form>
  );
}

type BulkDraft = { text: string; first: number };

/** Aggiunta in blocco: una riga per episodio. `draft` = righe preparate dall'importazione dei nomi. */
function BulkEpisodes({ seasonId, nextNumber, draft }: { seasonId: number; nextNumber: number; draft?: BulkDraft }) {
  const fetcher = useFetcher<FetcherData>();
  const form = useRef<HTMLFormElement>(null);
  const busy = fetcher.state !== "idle";
  const errors = fetcher.data?.fields?.episodi ?? fetcher.data?.fields?.testo;

  useEffect(() => {
    if (fetcher.state === "idle" && fetcher.data?.ok) {
      form.current?.reset();
      // Le righe preparate dall'importazione sono state usate: il campo torna vuoto
      const text = form.current?.querySelector("textarea");
      if (text) text.value = "";
    }
  }, [fetcher.state, fetcher.data]);

  return (
    <details open={draft ? true : undefined} className="group rounded-xl bg-white/[0.03] ring-1 ring-inset ring-white/10">
      <summary className="flex cursor-pointer list-none items-center gap-2 p-3 text-sm font-semibold text-white/85 marker:hidden">
        <ListPlus className="h-4 w-4 text-primary" aria-hidden />
        Aggiungi più episodi insieme
        <ChevronDown className="ml-auto h-4 w-4 transition group-open:rotate-180" aria-hidden />
      </summary>
      <fetcher.Form ref={form} method="post" className="space-y-3 border-t border-white/10 p-3">
        <input type="hidden" name="intent" value="episodes_bulk" />
        <input type="hidden" name="season_id" value={seasonId} />
        <p className="text-xs leading-relaxed text-white/50">
          Una riga per episodio: <code className="rounded bg-black/40 px-1">numero | nome | link</code>, oppure{" "}
          <code className="rounded bg-black/40 px-1">nome | link</code> (numerati in ordine) o solo il <code className="rounded bg-black/40 px-1">link</code>.
          Funziona anche incollando colonne da un foglio di calcolo. Se una riga è sbagliata non viene inserito nulla.
        </p>
        <div className="grid gap-3 sm:grid-cols-[140px_minmax(0,1fr)]">
          <Field key={`b-${nextNumber}`} label="Primo numero" name="primo_numero" inputMode="numeric" defaultValue={String(draft?.first ?? nextNumber)} />
          <label className="block">
            <span className="mb-1.5 block text-sm font-semibold text-white/80">Episodi</span>
            <textarea
              name="testo"
              rows={draft ? Math.min(16, Math.max(6, draft.text.split("\n").length + 1)) : 6}
              defaultValue={draft?.text}
              spellCheck={false}
              placeholder={`${nextNumber} | Il primo episodio | https://…/e${String(nextNumber).padStart(2, "0")}.m3u8`}
              className={clsx(inputClass, "h-auto resize-y py-3 font-mono text-[13px] leading-relaxed", errors && "ring-red-400/70")}
            />
          </label>
        </div>
        {errors && (
          <ul className="space-y-0.5 text-sm text-red-300">
            {errors.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        )}
        <div className="flex items-center gap-3">
          <Feedback data={fetcher.data?.ok ? fetcher.data : fetcher.data?.message && !errors ? fetcher.data : undefined} />
          <button type="submit" disabled={busy} className={clsx(primaryButtonClass, "ml-auto h-10 px-5 text-sm disabled:opacity-60")}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <ListPlus className="h-4 w-4" aria-hidden />}
            Inserisci episodi
          </button>
        </div>
      </fetcher.Form>
    </details>
  );
}

/** Stagioni ed episodi di un anime o di una serie TV. */
export default function SeasonsManager({
  seasons,
  kind,
  title,
}: {
  seasons: AdminSeason[];
  kind: "anime" | "serietv";
  title: string;
}) {
  // Di partenza la prima stagione con episodi (non "Speciali" vuota, dove gli strumenti non compaiono)
  const [selectedId, setSelectedId] = useState<number | null>((seasons.find((s) => s.episodi.length > 0) ?? seasons[0])?.id ?? null);
  // Righe preparate dall'importazione dei nomi, per stagione; `version` rimonta il form in blocco
  const [draft, setDraft] = useState<{ seasonId: number; version: number } & BulkDraft>();
  const addSeason = useFetcher<FetcherData>();
  const removeSeason = useFetcher<FetcherData>();
  const selected = seasons.find((s) => s.id === selectedId) ?? seasons[0];
  const nextSeason = useMemo(() => Math.max(0, ...seasons.map((s) => s.numero_stagione)) + 1, [seasons]);
  const numbers = selected?.episodi.map((e) => e.numero_episodio) ?? [];
  const nextEpisode = numbers.length ? Math.max(...numbers) + 1 : 1;

  // Dopo aver creato una stagione la si seleziona
  useEffect(() => {
    if (addSeason.state === "idle" && addSeason.data?.ok) {
      const newest = [...seasons].sort((a, b) => b.id - a.id)[0];
      if (newest) setSelectedId(newest.id);
    }
  }, [addSeason.state, addSeason.data, seasons]);

  return (
    <Card title="Stagioni ed episodi" className="mt-6">
      <div className="flex flex-wrap items-end gap-2">
        <div role="tablist" aria-label="Stagioni" className="flex flex-wrap gap-1.5">
          {seasons.map((s) => (
            <button
              key={s.id}
              type="button"
              role="tab"
              aria-selected={s.id === selected?.id}
              onClick={() => setSelectedId(s.id)}
              className={clsx(
                "rounded-full px-4 py-2 text-sm font-semibold ring-1 ring-inset transition",
                s.id === selected?.id ? "bg-white text-ink ring-white" : "bg-white/[0.04] text-white/65 ring-white/10 hover:text-white",
              )}
            >
              {seasonLabel(s.numero_stagione)}
              <span className="ml-1.5 text-xs opacity-70">{s.episodi.length + s.speciali.length}</span>
            </button>
          ))}
        </div>
        <addSeason.Form method="post" className="ml-auto flex items-end gap-2">
          <input type="hidden" name="intent" value="season_create" />
          <label className="block">
            <span className="sr-only">Numero della nuova stagione</span>
            <input
              key={nextSeason}
              name="numero_stagione"
              inputMode="numeric"
              defaultValue={nextSeason}
              aria-label="Numero della nuova stagione (0 = speciali)"
              className={clsx(inputClass, "h-9 w-20 text-center")}
            />
          </label>
          <button type="submit" disabled={addSeason.state !== "idle"} className={clsx(smallButton, "border border-white/15 bg-white/[0.06] text-white hover:bg-white/[0.12]")}>
            {addSeason.state !== "idle" ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Layers className="h-4 w-4" aria-hidden />}
            Nuova stagione
          </button>
        </addSeason.Form>
      </div>
      {addSeason.data && !addSeason.data.ok && (
        <p className="text-sm text-red-300">{addSeason.data.fields?.numero_stagione?.join(" ") ?? addSeason.data.message}</p>
      )}

      {!selected ? (
        <p className="rounded-xl border border-dashed border-white/10 px-4 py-8 text-center text-sm text-white/55">
          Nessuna stagione: creane una per aggiungere gli episodi (0 = speciali).
        </p>
      ) : (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-3 border-b border-white/10 pb-3">
            <h3 className="font-display text-xl font-bold uppercase text-white">
              {seasonLabel(selected.numero_stagione)}
              <span className="ml-2 font-sans text-sm font-semibold normal-case text-white/50">
                {selected.episodi.length} episodi
                {selected.speciali.length > 0 && ` · ${selected.speciali.length} ${selected.speciali.length === 1 ? "speciale" : "speciali"}`}
              </span>
            </h3>
            <div className="flex items-center gap-1">
              <removeSeason.Form
                method="post"
                onSubmit={(event) => {
                  if (!confirm(`Eliminare ${seasonLabel(selected.numero_stagione).toLowerCase()} con tutti i suoi ${selected.episodi.length} episodi?`)) event.preventDefault();
                }}
              >
                <input type="hidden" name="intent" value="season_delete" />
                <input type="hidden" name="season_id" value={selected.id} />
                <button type="submit" disabled={removeSeason.state !== "idle"} className={clsx(smallButton, "text-red-200/80 hover:bg-red-500/15 hover:text-red-100")}>
                  {removeSeason.state !== "idle" ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Trash2 className="h-4 w-4" aria-hidden />}
                  Elimina stagione
                </button>
              </removeSeason.Form>
            </div>
          </div>

          {selected.episodi.length > 0 ? (
            <ol className="space-y-2">
              {selected.episodi.map((episode) => (
                <EpisodeRow key={episode.id} episode={episode} />
              ))}
            </ol>
          ) : (
            <p className="text-sm text-white/55">
              {selected.speciali.length > 0 ? "Nessun episodio normale: questa stagione contiene solo video speciali." : "Ancora nessun episodio in questa stagione."}
            </p>
          )}

          {/* Video speciali (solo anime): OVA, corti, film collegati alla stagione */}
          {kind === "anime" && (
            <div className="space-y-3 rounded-xl bg-black/20 p-4 ring-1 ring-inset ring-white/10">
              <p className="text-sm font-semibold text-white">
                Video speciali <span className="font-normal text-white/45">({selected.speciali.length})</span>
              </p>
              {selected.speciali.length > 0 && (
                <ol className="space-y-2">
                  {selected.speciali.map((special) => (
                    <SpecialRow key={special.id} special={special} />
                  ))}
                </ol>
              )}
              <details className="group">
                <summary className="cursor-pointer list-none text-[13px] font-semibold text-white/70 marker:hidden hover:text-white">
                  <Plus className="mr-1 inline h-3.5 w-3.5" aria-hidden />
                  Aggiungi un video speciale
                </summary>
                <div className="mt-3">
                  <AddSpecial key={selected.id} seasonId={selected.id} />
                </div>
              </details>
            </div>
          )}

          <div className="space-y-3 rounded-xl bg-black/20 p-4 ring-1 ring-inset ring-white/10">
            <p className="text-sm font-semibold text-white">Nuovo episodio</p>
            <AddEpisode key={selected.id} seasonId={selected.id} nextNumber={nextEpisode} />
          </div>
          <EpisodeNamesImporter
            key={`names-${selected.id}`}
            kind={kind}
            title={title}
            season={selected}
            onPrepareBulk={(text, first) => setDraft((d) => ({ seasonId: selected.id, text, first, version: (d?.version ?? 0) + 1 }))}
          />
          {selected.episodi.length > 0 && <EpisodeThumbnails key={`thumbs-${selected.id}`} kind={kind} title={title} season={selected} />}
          <BulkEpisodes
            key={`bulk-${selected.id}-${draft?.seasonId === selected.id ? draft.version : 0}`}
            seasonId={selected.id}
            nextNumber={nextEpisode}
            draft={draft?.seasonId === selected.id ? draft : undefined}
          />
        </div>
      )}
    </Card>
  );
}
