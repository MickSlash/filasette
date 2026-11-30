export interface FormFields {
  title: string;
  value: string;
  placeholder?: string;
  handleChangeText(text: string): void;
  keyboardType:
    | "email-address"
    | "numeric"
    | "default"
    | "number-pad"
    | "phone-pad"
    | "visible-password"
    | "password"
    | "url";
  otherStyle?: string;
  icon?: string;
  maxLength?: number;
}

export interface Generi {
  id: number;
  absolute_url: string;
  genere: string;
}

export interface StreamingLink {
  link_embedded: string;
}

export interface Episodi {
  id: number;
  numero_episodio: number;
  nome_episodio: string;
  streaming_link: StreamingLink[];
  is_completed: boolean;
  // Solo gli speciali degli anime (che non hanno il numero dell'episodio)
  titolo?: string;
}

export interface Stagioni {
  id: number;
  stagione: Episodi[];
  numero_stagione: number;
  stagione_speciali?: Episodi[];
}

export interface ImmaginiScreenshot {
  id: number;
  immagini: string;
}

export interface FetchResponse<T> {
  count: number;
  next: string | null;
  previous: string | null;
  results: MediaProps[];
}

export interface MediaProps {
  id: number;
  genere: Generi[];
  streaming_link?: StreamingLink[];
  id_meilisearch: string;
  absolute_url: string;
  titolo: string;
  descrizione: string;
  qualità_video: string;
  età_consigliata: string;
  immagine_background: string;
  immagine_poster: string;
  lingua: string;
  voto: number;
  creato_in_data: string;
  aggiornato_in_data: string;
  slug: string;
  data_uscita: string;
  visualizazioni: number;
  durata: string;
  trailer: string;
  bozza: boolean;
  preferito: [];
  guarda_dopo: [];
  seriestagioni?: Stagioni[];
  animestagioni?: Stagioni[];
  is_completed?: boolean;
  is_favorite?: boolean;
  immagini_screenshot?: ImmaginiScreenshot[];
  commenti?: Commenti[];
  logo?: string;
}

// Titolo in forma ridotta (liste del profilo): MediaProps ha tutti questi campi
export interface MediaCard {
  id: number;
  titolo: string;
  absolute_url: string;
  immagine_poster: string | null;
  voto?: number | null;
  data_uscita?: string | null;
}

export interface ListMediaProps {
  content: MediaCard[] | ContinueWatching[] | undefined;
  titolo: string;
  list?: boolean;
  watched?: boolean;
  style?: any;
  fetchData?: () => void;
}

export interface CardMediaProps {
  item: MediaCard | ContinueWatching;
  list?: boolean;
  watched?: boolean;
  style?: any;
}

// ---------- Premium (PayPal Sandbox, vedi docs/billing-api.md) ----------

export type PremiumPlanId = "mensile" | "annuale";

// Stato dell'abbonamento PayPal
export type PremiumStatus =
  | "APPROVAL_PENDING"
  | "APPROVED"
  | "ACTIVE"
  | "SUSPENDED"
  | "CANCELLED"
  | "EXPIRED";

export interface PremiumPlan {
  id: PremiumPlanId;
  nome: string;
  prezzo: string;
  valuta: string;
  intervallo: "MONTH" | "YEAR";
}

// GET /api/premium/piani/
export interface PremiumPlans {
  disponibile: boolean;
  modalita: string;
  piani: PremiumPlan[];
  vantaggi: string[];
}

export interface Abbonamento {
  piano: PremiumPlanId;
  stato: PremiumStatus;
  prossimo_rinnovo: string | null;
  attivo_fino_al: string | null;
  creato_il: string | null;
  aggiornato_il: string | null;
}

// GET /api/premium/abbonamento/ (stessa risposta di conferma, sospendi, riattiva e annulla)
export interface PremiumSubscription {
  premium: boolean;
  abbonamento: Abbonamento | null;
}

// POST /api/premium/abbonamento/ (201)
export interface PremiumCheckout {
  subscription_id: string;
  approva_url: string;
}

export interface User {
  amici: User[] | null;
  background_image: string | null;
  biografia: string | null;
  bordo_profilo: string | null;
  colore_tema: string;
  commento_immagine: number;
  immagine_profilo: string;
  // GET /api/my_profile/ e profili pubblici: l'utente è abbonato Premium
  premium?: boolean;
  is_staff?: boolean;
  is_online: boolean;
  user: string;
  email: string;
}

export interface Progresso {
  tempo: number;
  durata: number;
  completato: boolean;
  percentuale: number;
}

// Elemento di GET /api/continua/
export interface ContinueWatching {
  tipo: "film" | "serietv" | "anime";
  titolo: string;
  url: string;
  href: string;
  immagine: string | null;
  poster: string | null;
  etichetta: string | null;
  nome_episodio: string | null;
  prossimo: boolean;
  progresso: Progresso;
}

export interface ContinueWatchingResponse {
  elementi: ContinueWatching[];
}

// GET /api/progresso/{tipo}/{id}/: il film, oppure episodi e speciali per id
export interface ProgressResponse {
  film?: Progresso | null;
  episodi?: Record<string, Progresso>;
  speciali?: Record<string, Progresso>;
}

export interface ProfileMediaList {
  film: MediaCard[];
  serietv: MediaCard[];
  anime: MediaCard[];
}

// Parte del profilo pubblico (GET /api/profilo/{username}/) usata dall'app
export interface PublicProfile {
  user: string;
  preferiti: ProfileMediaList;
  visti: ProfileMediaList;
  da_guardare: ProfileMediaList;
}

export interface MediaQuery {
  voto?: number;
  generi?: string[];
  order_by?: "voto" | "data_uscita" | "visualizzazioni" | "popular" | "titolo" | "-voto" | "-data_uscita" | "-visualizzazioni" | "-popular" | "-titolo" | string;
}

export interface Commenti {
  id: number;
  utente: User;
  commento: string;
  data_commento: string;
  // Titolo del contenuto commentato
  media: string;
  like?: any[];
  dislike?: any[];
}

export interface UpdateProfileHook<T = Partial<User>> {
  updateProfile: (userData: T) => void;
  isPending: boolean;
  isSuccess: boolean;
  error: Error | null;
  reset: () => void;
}
