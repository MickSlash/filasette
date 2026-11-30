import { json, redirect, type LoaderFunctionArgs, type MetaFunction } from "@remix-run/node";
import { Link, useLoaderData, useRevalidator } from "@remix-run/react";
import clsx from "clsx";
import { AlertCircle, Check, Clock, Loader2, RefreshCw } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";
import { primaryButtonClass, secondaryButtonClass } from "~/components/detail/DetailActions";
import { useRootUser } from "~/components/detail/hooks";
import { PENDING_STATUSES, SANDBOX_NOTICE, subscriptionView, type SubscriptionView } from "~/components/premium/premium";
import { confirmSubscription } from "~/utils/premium.server";
import { getToken } from "~/utils/session.server";

export const meta: MetaFunction = () => [{ title: "Conferma Premium | Filasette" }, { name: "robots", content: "noindex" }];

type Outcome = "active" | "pending" | "other" | "error";

type ConfirmData = {
  outcome: Outcome;
  message: string | null;
  subscription: SubscriptionView | null;
  /** C'è un abbonamento da ricontrollare (senza identificativo "Riprova" non serve) */
  canRetry: boolean;
};

/** Identificativi degli abbonamenti PayPal, es. "I-BW452GLLEP1G". */
const SUBSCRIPTION_ID = /^[A-Za-z0-9-]{3,64}$/;

/**
 * Ritorno da PayPal dopo l'approvazione: PayPal aggiunge `subscription_id` (con `ba_token` e `token`).
 * Le API rileggono l'abbonamento da PayPal e aggiornano il Premium dell'utente.
 */
export async function loader({ request }: LoaderFunctionArgs) {
  const url = new URL(request.url);
  const loginUrl = `/accedi?redirectTo=${encodeURIComponent(url.pathname + url.search)}`;
  const token = await getToken(request);
  if (!token) throw redirect(loginUrl);

  const id = url.searchParams.get("subscription_id")?.trim() ?? "";
  if (!SUBSCRIPTION_ID.test(id)) {
    return json<ConfirmData>({
      outcome: "error",
      message: "Manca l'identificativo dell'abbonamento: torna alla pagina Premium e riprova.",
      subscription: null,
      canRetry: false,
    });
  }

  const result = await confirmSubscription(token, id);
  if (!result.ok) {
    if (result.status === 401) throw redirect(loginUrl);
    const message = result.status === 404 ? "Non abbiamo trovato questo abbonamento, oppure appartiene a un altro account." : result.message;
    return json<ConfirmData>({ outcome: "error", message, subscription: null, canRetry: true });
  }

  const sub = result.data.abbonamento;
  const outcome: Outcome = !sub ? "error" : sub.stato === "ACTIVE" ? "active" : PENDING_STATUSES.includes(sub.stato) ? "pending" : "other";
  return json<ConfirmData>({
    outcome,
    message: sub ? null : "PayPal non ha restituito l'abbonamento: riprova tra qualche istante.",
    subscription: sub ? subscriptionView(sub) : null,
    canRetry: true,
  });
}

function RefreshButton({ primary = false, label }: { primary?: boolean; label: string }) {
  const revalidator = useRevalidator();
  const busy = revalidator.state !== "idle";
  return (
    <button
      type="button"
      onClick={() => revalidator.revalidate()}
      disabled={busy}
      className={clsx(primary ? primaryButtonClass : secondaryButtonClass, "h-12 px-6 text-[15px] sm:h-12")}
    >
      {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <RefreshCw className="h-4 w-4" aria-hidden />}
      {busy ? "Controllo…" : label}
    </button>
  );
}

function Shell({ icon, title, children, actions }: { icon: ReactNode; title: string; children: ReactNode; actions: ReactNode }) {
  return (
    <main className="flex min-h-[100svh] items-center justify-center bg-ink px-5 pb-16 pt-28 text-white">
      <div className="w-full max-w-lg text-center">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-white/[0.06] ring-1 ring-inset ring-white/15" aria-hidden>
          {icon}
        </div>
        <h1 className="mt-6 font-display text-[clamp(1.8rem,4vw,2.4rem)] font-semibold leading-tight tracking-[-0.03em] [text-wrap:balance]">{title}</h1>
        <div className="mt-3 space-y-2 text-[15px] leading-relaxed text-white/65">{children}</div>
        <div className="mt-8 flex flex-wrap justify-center gap-3">{actions}</div>
        <p className="mt-10 text-xs text-white/40">{SANDBOX_NOTICE}</p>
      </div>
    </main>
  );
}

const linkButton = clsx(secondaryButtonClass, "h-12 px-6 text-[15px] sm:h-12");

export default function PremiumConfirmPage() {
  const { outcome, message, subscription, canRetry } = useLoaderData<typeof loader>();
  const { isPremium } = useRootUser();
  const revalidator = useRevalidator();

  // Il loader di root legge il profilo insieme a questa pagina, a volte prima della conferma:
  // una volta sola si ricaricano i dati, così menu e profilo vedono subito il Premium
  const refreshed = useRef(false);
  useEffect(() => {
    if (outcome !== "active" || isPremium || refreshed.current) return;
    refreshed.current = true;
    revalidator.revalidate();
  }, [outcome, isPremium, revalidator]);

  if (outcome === "active") {
    return (
      <Shell
        icon={<Check className="h-7 w-7 text-emerald-400" strokeWidth={2.5} />}
        title="Il tuo Premium è attivo"
        actions={
          <>
            <Link to="/profilo" prefetch="intent" className={clsx(primaryButtonClass, "h-12 px-6 text-[15px]")}>
              Personalizza il profilo
            </Link>
            <Link to="/premium" prefetch="intent" className={linkButton}>
              Gestisci l&apos;abbonamento
            </Link>
          </>
        }
      >
        <p>
          {subscription?.plan ? `${subscription.plan}: abbonamento attivo.` : "Il tuo abbonamento è attivo."}
          {subscription?.nextRenewal ? ` Prossimo rinnovo il ${subscription.nextRenewal}.` : ""}
        </p>
        <p>Ora puoi scegliere i temi del profilo e lo sfondo video animato.</p>
      </Shell>
    );
  }

  if (outcome === "pending") {
    return (
      <Shell
        icon={<Clock className="h-7 w-7 text-white/80" />}
        title="In attesa di conferma da PayPal"
        actions={
          <>
            <RefreshButton primary label="Aggiorna" />
            <Link to="/premium" prefetch="intent" className={linkButton}>
              Torna a Premium
            </Link>
          </>
        }
      >
        <p>PayPal non ha ancora attivato l&apos;abbonamento. Di solito bastano pochi secondi: aggiorna la pagina tra un momento.</p>
        {subscription && <p className="text-sm text-white/45">Stato attuale: {subscription.statusLabel}.</p>}
      </Shell>
    );
  }

  if (outcome === "other" && subscription) {
    return (
      <Shell
        icon={<AlertCircle className="h-7 w-7 text-white/80" />}
        title={`Abbonamento ${subscription.statusLabel.toLowerCase()}`}
        actions={
          <Link to="/premium" prefetch="intent" className={clsx(primaryButtonClass, "h-12 px-6 text-[15px]")}>
            Torna a Premium
          </Link>
        }
      >
        <p>Questo abbonamento non è attivo: dalla pagina Premium puoi vederne lo stato o abbonarti di nuovo.</p>
      </Shell>
    );
  }

  return (
    <Shell
      icon={<AlertCircle className="h-7 w-7 text-red-300" />}
      title="Non siamo riusciti a confermare l'abbonamento"
      actions={
        <>
          {canRetry && <RefreshButton label="Riprova" />}
          <Link to="/premium" prefetch="intent" className={clsx(primaryButtonClass, "h-12 px-6 text-[15px]")}>
            Torna a Premium
          </Link>
        </>
      }
    >
      <p role="alert">{message ?? "Qualcosa è andato storto."}</p>
    </Shell>
  );
}
