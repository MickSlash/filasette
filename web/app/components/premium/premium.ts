import type { PremiumPlan, Subscription, SubscriptionStatus } from "~/types/premium";

// Testi e formati condivisi dalle pagine di Premium. Date e prezzi si formattano nel loader
// (stesso fuso orario sul server e nel browser: niente differenze dopo l'hydration).

export const SANDBOX_NOTICE = "Pagamenti in modalità PayPal Sandbox: nessun addebito reale.";

export const PREMIUM_UNAVAILABLE = "Premium non disponibile al momento.";

export const STATUS_LABEL: Record<SubscriptionStatus, string> = {
  APPROVAL_PENDING: "In attesa di approvazione",
  APPROVED: "Approvato, in attivazione",
  ACTIVE: "Attivo",
  SUSPENDED: "Sospeso",
  CANCELLED: "Annullato",
  EXPIRED: "Scaduto",
};

/** Stati in cui PayPal non ha ancora attivato l'abbonamento. */
export const PENDING_STATUSES: SubscriptionStatus[] = ["APPROVAL_PENDING", "APPROVED"];

/** Con un abbonamento in questi stati non se ne crea un altro (ce n'è già uno da gestire). */
export const OPEN_STATUSES: SubscriptionStatus[] = ["ACTIVE", "SUSPENDED", "APPROVED"];

const dateFormat = new Intl.DateTimeFormat("it-IT", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Rome" });

export function formatDate(value: string | null | undefined) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : dateFormat.format(date);
}

export function formatPrice(prezzo: string, valuta: string) {
  const amount = Number(prezzo);
  if (!Number.isFinite(amount)) return `${prezzo} ${valuta}`;
  try {
    return new Intl.NumberFormat("it-IT", { style: "currency", currency: valuta }).format(amount);
  } catch {
    return `${amount.toFixed(2).replace(".", ",")} ${valuta}`;
  }
}

/** Piano pronto da mostrare. */
export type PlanView = {
  id: PremiumPlan["id"];
  name: string;
  price: string;
  period: string;
  /** Risparmio dell'annuale rispetto a dodici mesi del mensile, es. "Risparmi il 26%" */
  saving: string | null;
};

export function planViews(plans: PremiumPlan[]): PlanView[] {
  const monthly = plans.find((p) => p.intervallo === "MONTH");
  return plans.map((plan) => {
    let saving: string | null = null;
    if (plan.intervallo === "YEAR" && monthly && monthly.valuta === plan.valuta) {
      const full = Number(monthly.prezzo) * 12;
      const percent = Math.round((1 - Number(plan.prezzo) / full) * 100);
      if (Number.isFinite(percent) && percent > 0) saving = `Risparmi il ${percent}%`;
    }
    return {
      id: plan.id,
      name: plan.nome,
      price: formatPrice(plan.prezzo, plan.valuta),
      period: plan.intervallo === "YEAR" ? "all'anno" : "al mese",
      saving,
    };
  });
}

/** Abbonamento pronto da mostrare. */
export type SubscriptionView = {
  status: SubscriptionStatus;
  statusLabel: string;
  plan: string | null;
  nextRenewal: string | null;
  paidUntil: string | null;
  createdAt: string | null;
  updatedAt: string | null;
};

export function subscriptionView(sub: Subscription, plans: PremiumPlan[] = []): SubscriptionView {
  const plan = sub.piano ? (plans.find((p) => p.id === sub.piano)?.nome ?? (sub.piano === "annuale" ? "Premium annuale" : "Premium mensile")) : null;
  return {
    status: sub.stato,
    statusLabel: STATUS_LABEL[sub.stato],
    plan,
    nextRenewal: formatDate(sub.prossimo_rinnovo),
    paidUntil: formatDate(sub.attivo_fino_al),
    createdAt: formatDate(sub.creato_il),
    updatedAt: formatDate(sub.aggiornato_il),
  };
}
