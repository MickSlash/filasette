// Tipi di Premium (abbonamenti PayPal in modalità Sandbox), come li descrive docs/billing-api.md.

/** Piani disponibili. */
export type PremiumPlanId = "mensile" | "annuale";

/** Stato dell'abbonamento, uguale a quello di PayPal. */
export type SubscriptionStatus = "APPROVAL_PENDING" | "APPROVED" | "ACTIVE" | "SUSPENDED" | "CANCELLED" | "EXPIRED";

/** Un piano di `GET /premium/piani/`. */
export type PremiumPlan = {
  id: PremiumPlanId;
  nome: string;
  /** Prezzo come stringa decimale, es. "1.70" */
  prezzo: string;
  valuta: string;
  intervallo: "MONTH" | "YEAR";
};

/** `GET /premium/piani/` (pubblico). `disponibile` è false se la fatturazione non è configurata. */
export type PremiumPlans = {
  disponibile: boolean;
  modalita: string;
  piani: PremiumPlan[];
  vantaggi: string[];
};

/** Abbonamento dell'utente. I campi facoltativi possono essere null. */
export type Subscription = {
  piano: PremiumPlanId | null;
  stato: SubscriptionStatus;
  prossimo_rinnovo: string | null;
  attivo_fino_al: string | null;
  creato_il: string | null;
  aggiornato_il: string | null;
};

/**
 * `GET /premium/abbonamento/`; stessa risposta di conferma, sospendi, riattiva e annulla.
 * `abbonamento` è null se l'utente non si è mai abbonato.
 */
export type SubscriptionState = {
  premium: boolean;
  abbonamento: Subscription | null;
};

/** `POST /premium/abbonamento/` → 201 */
export type CreatedSubscription = {
  subscription_id: string;
  approva_url: string;
};

/** Azioni sull'abbonamento esistente (`POST /premium/abbonamento/<azione>/`). */
export type SubscriptionAction = "sospendi" | "riattiva" | "annulla";
