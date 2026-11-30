import type { ProfileCard } from "~/components/profile/ProfileMediaSection";

export type ListVisibility = "privata" | "link" | "pubblica";

/** Lista in breve (profilo e menu "Aggiungi a una lista") */
export type ListSummary = {
  slug: string;
  nome: string;
  descrizione: string;
  visibilita: ListVisibility;
  conteggio: number;
  copertine: string[];
  aggiornato: string;
  /** Il titolo chiesto è già nella lista (solo nel menu) */
  contiene?: boolean;
};

export type ListDetail = {
  slug: string;
  nome: string;
  descrizione: string;
  visibilita: ListVisibility;
  mia: boolean;
  autore: { user: string; immagine_profilo: string | null };
  creato: string;
  aggiornato: string;
  titoli: ProfileCard[];
};

export const VISIBILITY: Record<ListVisibility, { label: string; hint: string }> = {
  privata: { label: "Privata", hint: "La vedi solo tu." },
  link: { label: "Con il link", hint: "La vede chi ha il link. Non compare nel profilo." },
  pubblica: { label: "Pubblica", hint: "Compare nel tuo profilo e la vede chiunque." },
};

export const LIST_NAME_MAX = 60;
export const LIST_DESCRIPTION_MAX = 300;

/** Risposta di `/api/liste` */
export type ListsReply = { ok: boolean; error?: string; liste?: ListSummary[]; slug?: string };

/** Corpo di `POST /api/liste` */
export type ListsRequest =
  | { azione: "crea"; nome: string; descrizione?: string; visibilita?: ListVisibility; tipo?: string; id?: number }
  | { azione: "titolo"; slug: string; tipo: string; id: number; presente: boolean }
  | { azione: "modifica"; slug: string; nome?: string; descrizione?: string; visibilita?: ListVisibility }
  | { azione: "elimina"; slug: string };

export async function postLists(body: ListsRequest): Promise<ListsReply> {
  try {
    const response = await fetch("/api/liste", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    return ((await response.json().catch(() => null)) as ListsReply | null) ?? { ok: false, error: "Risposta non valida." };
  } catch {
    return { ok: false, error: "Connessione interrotta: riprova." };
  }
}
