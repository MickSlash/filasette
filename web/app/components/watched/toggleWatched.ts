import { toast } from "sonner";
import { useWatchedStore } from "~/stores/watchedStore";
import type { MarkRequest, MarkResult } from "~/utils/watched";

async function send(request: MarkRequest): Promise<MarkResult> {
  try {
    const res = await fetch("/api/watched", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(request) });
    return (await res.json()) as MarkResult;
  } catch {
    return { ok: false, visto: false, titoloVisto: false, url: null, contenuti: 0, error: "Connessione non riuscita." };
  }
}

interface ToggleOptions {
  request: MarkRequest;
  /** Nome mostrato nella notifica (titolo, o "Episodio 3") */
  label: string;
  /** Aggiorna subito l'interfaccia (`true` = visto); in caso d'errore si richiama con il valore di prima */
  apply?: (watched: boolean) => void;
  /** Indirizzo della scheda, per aggiornare il segno sulle locandine anche prima della risposta */
  href?: string;
}

/**
 * Segna o toglie il visto: aggiorna l'interfaccia subito, poi conferma col server. La notifica
 * permette di annullare (che rifà l'operazione al contrario).
 */
export async function toggleWatched({ request, label, apply, href }: ToggleOptions) {
  const { setTitle } = useWatchedStore.getState();
  const wanted = request.visto;
  const wholeTitle = !("episodio" in request);
  apply?.(wanted);
  if (href && wholeTitle) setTitle(href, wanted);

  const result = await send(request);
  if (!result.ok) {
    apply?.(!wanted);
    if (href && wholeTitle) setTitle(href, !wanted);
    toast.error(wanted ? "Non segnato come visto" : "Visto non tolto", { description: result.error || "Riprova tra qualche istante." });
    return;
  }
  if (result.url) setTitle(result.url, result.titoloVisto);

  const episodes = wholeTitle && request.tipo !== "film" && result.contenuti > 1 ? ` · ${result.contenuti} episodi` : "";
  toast.success(wanted ? "Segnato come visto" : "Tolto dai visti", {
    description: `${label}${episodes}`,
    action: {
      label: "Annulla",
      onClick: () => toggleWatched({ request: { ...request, visto: !wanted }, label, apply, href }),
    },
  });
}
