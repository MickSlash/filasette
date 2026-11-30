import clsx from "clsx";
import { ImagePlus, RefreshCw, Trash2, Undo2, X } from "lucide-react";
import { useEffect, useId, useRef, useState, type DragEvent } from "react";

const ACCEPT = "image/jpeg,image/png,image/gif,image/webp";
const MAX_BYTES = 20 * 1024 * 1024;

/** Pulsanti appoggiati sull'immagine attuale (Sostituisci, Rimuovi): usati anche dallo sfondo video del profilo. */
export const mediaButtonClass =
  "inline-flex h-8 items-center gap-1.5 rounded-full bg-black/75 px-3 text-xs font-semibold text-white backdrop-blur transition hover:bg-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80 disabled:opacity-50";

/**
 * Caricamento immagini con anteprima: clic o trascinamento. I file restano nell'input
 * (inviati con il form multipart); la conversione in WebP la fa il server.
 * In modifica mostra l'immagine attuale, che si può sostituire o (con `removeName`) togliere.
 */
export default function ImageDrop({
  name,
  label,
  hint,
  aspect,
  multiple = false,
  max = 1,
  error,
  required,
  existing,
  removeName,
  remote,
  onPreview,
}: {
  name: string;
  label: string;
  hint?: string;
  /** Classe Tailwind della proporzione, es. "aspect-[2/3]" */
  aspect: string;
  multiple?: boolean;
  max?: number;
  error?: string[];
  required?: boolean;
  /** URL dell'immagine attuale (modifica) */
  existing?: string | null;
  /** Nome del campo che chiede di togliere l'immagine attuale (es. "rimuovi_logo") */
  removeName?: string;
  /** Immagine proposta da un import (es. TMDB): se non la si sostituisce, il server la scarica da `url` */
  remote?: { name: string; url: string; preview: string };
  /** Immagine che si vede ora (file appena scelto, attuale o null se tolta): per le anteprime */
  onPreview?: (url: string | null) => void;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [previews, setPreviews] = useState<string[]>([]);
  const [dragging, setDragging] = useState(false);
  const [removed, setRemoved] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  // Anteprime: URL temporanei liberati quando cambiano i file
  useEffect(() => {
    const urls = files.map((file) => URL.createObjectURL(file));
    setPreviews(urls);
    return () => urls.forEach((url) => URL.revokeObjectURL(url));
  }, [files]);

  /** Aggiorna sia lo stato sia l'input del form (i file partono con il submit). */
  const apply = (next: File[]) => {
    const valid = next.filter((file) => ACCEPT.split(",").includes(file.type) && file.size <= MAX_BYTES);
    setLocalError(valid.length < next.length ? "Alcuni file sono stati scartati: usa JPG, PNG, GIF o WebP fino a 20 MB." : null);
    const kept = (multiple ? valid : valid.slice(-1)).slice(0, max);
    const transfer = new DataTransfer();
    kept.forEach((file) => transfer.items.add(file));
    if (input.current) input.current.files = transfer.files;
    setFiles(kept);
    if (kept.length) setRemoved(false);
  };

  const onDrop = (event: DragEvent) => {
    event.preventDefault();
    setDragging(false);
    apply(multiple ? [...files, ...Array.from(event.dataTransfer.files)] : Array.from(event.dataTransfer.files));
  };

  const remove = (index: number) => apply(files.filter((_, i) => i !== index));
  const messages = [...(error ?? []), ...(localError ? [localError] : [])];
  const current = existing ?? remote?.preview;
  useEffect(() => {
    if (!multiple) onPreview?.(previews[0] ?? (removed ? null : current ?? null));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [previews, removed]);
  const showExisting = !multiple && current && files.length === 0 && !removed;
  const iconButton = mediaButtonClass;

  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between gap-2">
        <label htmlFor={id} className="text-sm font-semibold text-white/80">
          {label}
          {required && <span className="text-primary"> *</span>}
        </label>
        {multiple && <span className="text-xs tabular-nums text-white/40">{files.length}/{max}</span>}
      </div>

      <input
        ref={input}
        id={id}
        type="file"
        name={name}
        accept={ACCEPT}
        multiple={multiple}
        className="sr-only"
        onChange={(event) => apply(multiple ? [...files, ...Array.from(event.target.files ?? [])] : Array.from(event.target.files ?? []))}
      />
      {removeName && removed && <input type="hidden" name={removeName} value="on" />}
      {remote && !removed && files.length === 0 && <input type="hidden" name={remote.name} value={remote.url} />}

      {showExisting ? (
        <div className={clsx("group relative overflow-hidden rounded-xl bg-black/40 ring-1 ring-white/10", aspect, "max-h-[420px]")}>
          <img src={current} alt={`${label} attuale`} className="h-full w-full object-cover" />
          <span className="absolute left-2 top-2 rounded-full bg-black/70 px-2 py-0.5 text-[11px] font-semibold text-white/85">{remote && !existing ? "Da TMDB" : "Attuale"}</span>
          <div className="absolute inset-x-2 bottom-2 flex flex-wrap justify-end gap-1.5">
            <button type="button" onClick={() => input.current?.click()} className={iconButton}>
              <RefreshCw className="h-3.5 w-3.5" aria-hidden />
              Sostituisci
            </button>
            {(removeName || remote) && (
              <button type="button" onClick={() => setRemoved(true)} className={clsx(iconButton, "hover:bg-red-500")}>
                <Trash2 className="h-3.5 w-3.5" aria-hidden />
                Rimuovi
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className={clsx(multiple && files.length > 0 && "grid grid-cols-2 gap-2 sm:grid-cols-3")}>
          {previews.map((src, index) => (
            <div key={src} className={clsx("group relative overflow-hidden rounded-xl bg-black/40 ring-1 ring-white/10", aspect)}>
              <img src={src} alt={`Anteprima ${index + 1}`} className="h-full w-full object-cover" />
              {current && !multiple && <span className="absolute left-2 top-2 rounded-full bg-white px-2 py-0.5 text-[11px] font-semibold text-ink">Nuova</span>}
              <button
                type="button"
                onClick={() => remove(index)}
                aria-label="Rimuovi immagine"
                className="absolute right-2 top-2 flex h-8 w-8 items-center justify-center rounded-full bg-black/70 text-white opacity-90 transition hover:bg-red-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
              >
                <X className="h-4 w-4" aria-hidden />
              </button>
            </div>
          ))}

          {(multiple ? files.length < max : files.length === 0) && (
            <button
              type="button"
              onClick={() => input.current?.click()}
              onDragEnter={(event) => {
                event.preventDefault();
                setDragging(true);
              }}
              onDragOver={(event) => event.preventDefault()}
              onDragLeave={() => setDragging(false)}
              onDrop={onDrop}
              aria-describedby={hint ? `${id}-hint` : undefined}
              className={clsx(
                "flex w-full flex-col items-center justify-center gap-2 rounded-xl border border-dashed px-4 text-center transition",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80",
                multiple && files.length > 0 ? aspect : clsx(aspect, "max-h-[420px]"),
                dragging ? "border-white/50 bg-white/[0.06] text-white" : "border-white/15 bg-black/20 text-white/55 hover:border-white/30 hover:text-white/80",
                messages.length && "border-red-400/60",
              )}
            >
              <ImagePlus className="h-7 w-7" aria-hidden />
              <span className="text-sm font-semibold">{dragging ? "Rilascia qui" : multiple ? "Aggiungi immagini" : "Scegli o trascina un'immagine"}</span>
            </button>
          )}
        </div>
      )}

      {removed && (
        <p className="mt-1.5 flex items-center gap-2 text-xs text-amber-300">
          {remote && !existing ? "L'immagine di TMDB non verrà usata." : "L'immagine attuale verrà tolta al salvataggio."}
          <button type="button" onClick={() => setRemoved(false)} className="inline-flex items-center gap-1 font-semibold text-white/80 hover:text-white">
            <Undo2 className="h-3.5 w-3.5" aria-hidden />
            Annulla
          </button>
        </p>
      )}
      {messages.length ? (
        <p className="mt-1.5 text-sm text-red-300">{messages.join(" ")}</p>
      ) : hint ? (
        <p id={`${id}-hint`} className="mt-1.5 text-xs text-white/40">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

/** Screenshot già salvati: ognuno si può segnare per la rimozione (campo `rimuovi_screenshot`). */
export function ExistingScreenshots({ items }: { items: { id: number; url: string | null }[] }) {
  const [removed, setRemoved] = useState<number[]>([]);
  if (items.length === 0) return null;
  const toggle = (id: number) => setRemoved((list) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]));
  return (
    <div>
      <p className="mb-1.5 text-sm font-semibold text-white/80">Screenshot attuali</p>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {items.map((item) => {
          const off = removed.includes(item.id);
          return (
            <div key={item.id} className="relative aspect-video overflow-hidden rounded-xl bg-black/40 ring-1 ring-white/10">
              {item.url && <img src={item.url} alt="" loading="lazy" className={clsx("h-full w-full object-cover transition", off && "opacity-25 grayscale")} />}
              {off && <input type="hidden" name="rimuovi_screenshot" value={item.id} />}
              <button
                type="button"
                onClick={() => toggle(item.id)}
                aria-pressed={off}
                aria-label={off ? "Tieni lo screenshot" : "Rimuovi lo screenshot"}
                className={clsx(
                  "absolute right-2 top-2 flex h-8 w-8 items-center justify-center rounded-full text-white transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80",
                  off ? "bg-white/20 hover:bg-white/30" : "bg-black/70 hover:bg-red-500",
                )}
              >
                {off ? <Undo2 className="h-4 w-4" aria-hidden /> : <Trash2 className="h-4 w-4" aria-hidden />}
              </button>
            </div>
          );
        })}
      </div>
      {removed.length > 0 && <p className="mt-1.5 text-xs text-amber-300">{removed.length} screenshot verranno tolti al salvataggio.</p>}
    </div>
  );
}

/** Screenshot proposti da TMDB: tutti scelti all'inizio, ognuno si può escludere (campo `screenshot_url`). */
export function RemoteScreenshots({ items }: { items: { url: string; anteprima: string }[] }) {
  const [skipped, setSkipped] = useState<string[]>([]);
  if (items.length === 0) return null;
  const toggle = (url: string) => setSkipped((list) => (list.includes(url) ? list.filter((x) => x !== url) : [...list, url]));
  return (
    <div>
      <p className="mb-1.5 text-sm font-semibold text-white/80">
        Screenshot da TMDB <span className="font-normal text-white/40">({items.length - skipped.length} scelti)</span>
      </p>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {items.map((item) => {
          const off = skipped.includes(item.url);
          return (
            <div key={item.url} className="relative aspect-video overflow-hidden rounded-xl bg-black/40 ring-1 ring-white/10">
              <img src={item.anteprima} alt="" loading="lazy" className={clsx("h-full w-full object-cover transition", off && "opacity-25 grayscale")} />
              {!off && <input type="hidden" name="screenshot_url" value={item.url} />}
              <button
                type="button"
                onClick={() => toggle(item.url)}
                aria-pressed={!off}
                aria-label={off ? "Usa questo screenshot" : "Escludi questo screenshot"}
                className={clsx(
                  "absolute right-2 top-2 flex h-8 w-8 items-center justify-center rounded-full text-white transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80",
                  off ? "bg-white/20 hover:bg-white/30" : "bg-black/70 hover:bg-red-500",
                )}
              >
                {off ? <Undo2 className="h-4 w-4" aria-hidden /> : <Trash2 className="h-4 w-4" aria-hidden />}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
