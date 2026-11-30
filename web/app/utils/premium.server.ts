// Chiamate alle API di Premium (PayPal Subscriptions in modalità Sandbox), vedi docs/billing-api.md.
// Ogni funzione restituisce un esito: niente eccezioni, così le pagine mostrano un messaggio invece di rompersi.

import { PREMIUM_UNAVAILABLE } from "~/components/premium/premium";
import { apiFetch, readErrors } from "~/utils/lcApi.server";
import type {
  CreatedSubscription,
  PremiumPlan,
  PremiumPlanId,
  PremiumPlans,
  Subscription,
  SubscriptionAction,
  SubscriptionState,
  SubscriptionStatus,
} from "~/types/premium";

export type PremiumResult<T> = { ok: true; data: T } | { ok: false; status: number | null; message: string };

const PLAN_IDS: PremiumPlanId[] = ["mensile", "annuale"];
const STATUSES: SubscriptionStatus[] = ["APPROVAL_PENDING", "APPROVED", "ACTIVE", "SUSPENDED", "CANCELLED", "EXPIRED"];

export const isPlanId = (value: unknown): value is PremiumPlanId => PLAN_IDS.includes(value as PremiumPlanId);

const text = (value: unknown) => (typeof value === "string" && value ? value : null);

function toPlan(raw: unknown): PremiumPlan | null {
  if (!raw || typeof raw !== "object") return null;
  const p = raw as Record<string, unknown>;
  if (!isPlanId(p.id) || (p.intervallo !== "MONTH" && p.intervallo !== "YEAR")) return null;
  return {
    id: p.id,
    nome: text(p.nome) ?? (p.id === "mensile" ? "Premium mensile" : "Premium annuale"),
    prezzo: String(p.prezzo ?? ""),
    valuta: text(p.valuta) ?? "EUR",
    intervallo: p.intervallo,
  };
}

function toSubscription(raw: unknown): Subscription | null {
  if (!raw || typeof raw !== "object") return null;
  const s = raw as Record<string, unknown>;
  if (!STATUSES.includes(s.stato as SubscriptionStatus)) return null;
  return {
    piano: isPlanId(s.piano) ? s.piano : null,
    stato: s.stato as SubscriptionStatus,
    prossimo_rinnovo: text(s.prossimo_rinnovo),
    attivo_fino_al: text(s.attivo_fino_al),
    creato_il: text(s.creato_il),
    aggiornato_il: text(s.aggiornato_il),
  };
}

function toState(raw: unknown): SubscriptionState | null {
  if (!raw || typeof raw !== "object" || !("premium" in raw)) return null;
  const s = raw as Record<string, unknown>;
  return { premium: s.premium === true, abbonamento: toSubscription(s.abbonamento) };
}

/** Chiamata alle API con l'esito già letto (messaggio `detail` delle API in caso di errore). */
async function call<T>(path: string, init: { token?: string | null; body?: unknown }, parse: (raw: unknown) => T | null): Promise<PremiumResult<T>> {
  let response: Response;
  try {
    response = await apiFetch(path, {
      token: init.token,
      timeoutMs: 20_000,
      ...(init.body !== undefined
        ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(init.body) }
        : {}),
    });
  } catch {
    return { ok: false, status: null, message: "Il server non risponde: riprova tra poco." };
  }
  if (!response.ok) {
    // 503: fatturazione non configurata; 404 su un endpoint che le API non hanno ancora
    if (response.status === 503) return { ok: false, status: 503, message: PREMIUM_UNAVAILABLE };
    const { message } = await readErrors(response);
    return { ok: false, status: response.status, message };
  }
  const data = parse(await response.json().catch(() => null));
  if (data === null) return { ok: false, status: response.status, message: PREMIUM_UNAVAILABLE };
  return { ok: true, data };
}

/** `GET /premium/piani/` (pubblico). */
export function getPlans(): Promise<PremiumResult<PremiumPlans>> {
  return call("premium/piani/", {}, (raw) => {
    if (!raw || typeof raw !== "object") return null;
    const p = raw as Record<string, unknown>;
    return {
      disponibile: p.disponibile === true,
      modalita: text(p.modalita) ?? "sandbox",
      piani: Array.isArray(p.piani) ? p.piani.map(toPlan).filter((x): x is PremiumPlan => x !== null) : [],
      vantaggi: Array.isArray(p.vantaggi) ? p.vantaggi.filter((v): v is string => typeof v === "string") : [],
    };
  });
}

/** `GET /premium/abbonamento/` */
export function getSubscription(token: string) {
  return call("premium/abbonamento/", { token }, toState);
}

/** `POST /premium/abbonamento/`: crea l'abbonamento su PayPal e restituisce il link di approvazione. */
export function createSubscription(token: string, piano: PremiumPlanId) {
  return call<CreatedSubscription>("premium/abbonamento/", { token, body: { piano, ritorno: "web" } }, (raw) => {
    const r = (raw ?? {}) as Record<string, unknown>;
    const id = text(r.subscription_id);
    const url = text(r.approva_url);
    return id && url ? { subscription_id: id, approva_url: url } : null;
  });
}

/** `POST /premium/abbonamento/conferma/`: rilegge l'abbonamento da PayPal dopo l'approvazione. */
export function confirmSubscription(token: string, subscriptionId: string) {
  return call("premium/abbonamento/conferma/", { token, body: { subscription_id: subscriptionId } }, toState);
}

/** `POST /premium/abbonamento/{sospendi,riattiva,annulla}/` */
export function changeSubscription(token: string, action: SubscriptionAction) {
  return call(`premium/abbonamento/${action}/`, { token, body: {} }, toState);
}

/**
 * Il link di approvazione deve portare alla Sandbox di PayPal (mai al PayPal reale). In sviluppo è
 * ammesso anche un server finto su localhost, come per le API (`PAYPAL_API_BASE` nei test).
 */
export function isSandboxApprovalUrl(value: string) {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  const host = url.hostname.toLowerCase();
  if (url.protocol === "https:" && (host === "sandbox.paypal.com" || host.endsWith(".sandbox.paypal.com"))) return true;
  return process.env.NODE_ENV !== "production" && (host === "localhost" || host === "127.0.0.1");
}
