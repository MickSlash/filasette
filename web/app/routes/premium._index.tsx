import { json, redirect, type ActionFunctionArgs, type LoaderFunctionArgs, type MetaFunction } from "@remix-run/node";
import { Form, Link, useActionData, useFetcher, useLoaderData, useNavigation, useRevalidator } from "@remix-run/react";
import clsx from "clsx";
import { AlertCircle, Check, Clapperboard, Crown, Info, Loader2, Palette, RefreshCw, ShieldCheck, Sparkles } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { FormError } from "~/components/auth/Field";
import { cn } from "~/lib/utils";
import { focusRing, primaryButtonClass, secondaryButtonClass } from "~/components/detail/DetailActions";
import {
  OPEN_STATUSES,
  PENDING_STATUSES,
  PREMIUM_UNAVAILABLE,
  SANDBOX_NOTICE,
  planViews,
  subscriptionView,
  type PlanView,
  type SubscriptionView,
} from "~/components/premium/premium";
import type { SubscriptionAction } from "~/types/premium";
import {
  changeSubscription,
  createSubscription,
  getPlans,
  getSubscription,
  isPlanId,
  isSandboxApprovalUrl,
} from "~/utils/premium.server";
import { getToken } from "~/utils/session.server";

export const meta: MetaFunction = () => [
  { title: "Premium | Filasette" },
  {
    name: "description",
    content: "Filasette Premium: sfondo video animato, temi e badge per il tuo profilo. Demo con PayPal Sandbox, nessun addebito reale.",
  },
];

/** Dopo l'accesso si torna qui. */
const LOGIN_URL = `/accedi?redirectTo=${encodeURIComponent("/premium")}`;

export async function loader({ request }: LoaderFunctionArgs) {
  const url = new URL(request.url);
  const token = await getToken(request);
  const [plans, state] = await Promise.all([getPlans(), token ? getSubscription(token) : Promise.resolve(null)]);
  // Token scaduto: la pagina si mostra come a chi non ha fatto l'accesso (il cookie lo pulisce il loader di root)
  const isLogged = Boolean(token) && !(state && !state.ok && state.status === 401);
  const stateFailed = Boolean(isLogged && state && !state.ok);
  const available = plans.ok && plans.data.disponibile && !stateFailed;
  const subscription = state?.ok ? state.data : null;

  return json({
    isLogged,
    cancelled: url.searchParams.get("annullato") === "1",
    available,
    perks: plans.ok ? plans.data.vantaggi : [],
    plans: plans.ok ? planViews(plans.data.piani) : [],
    premium: subscription?.premium ?? false,
    subscription: subscription?.abbonamento ? subscriptionView(subscription.abbonamento, plans.ok ? plans.data.piani : []) : null,
  });
}

type PremiumActionData = { ok?: boolean; intent: string; message?: string; notice?: string };

const ACTION_NOTICE: Record<SubscriptionAction, string> = {
  sospendi: "Abbonamento sospeso.",
  riattiva: "Abbonamento riattivato.",
  annulla: "Abbonamento annullato.",
};

const isSubscriptionAction = (value: string): value is SubscriptionAction => value in ACTION_NOTICE;

export async function action({ request }: ActionFunctionArgs) {
  const token = await getToken(request);
  if (!token) throw redirect(LOGIN_URL);
  const form = await request.formData();
  const intent = String(form.get("intent") ?? "");

  if (intent === "abbonati") {
    const piano = form.get("piano");
    if (!isPlanId(piano)) return json<PremiumActionData>({ intent, message: "Scegli un piano." }, { status: 400 });
    const result = await createSubscription(token, piano);
    if (!result.ok) {
      if (result.status === 401) throw redirect(LOGIN_URL);
      return json<PremiumActionData>({ intent, message: result.message }, { status: result.status ?? 502 });
    }
    // Solo la Sandbox di PayPal: un link verso il PayPal reale (o altrove) non si segue
    if (!isSandboxApprovalUrl(result.data.approva_url)) {
      return json<PremiumActionData>({ intent, message: "Il link di approvazione non è della PayPal Sandbox: abbonamento non avviato." }, { status: 502 });
    }
    throw redirect(result.data.approva_url);
  }

  if (isSubscriptionAction(intent)) {
    const result = await changeSubscription(token, intent);
    if (!result.ok) {
      if (result.status === 401) throw redirect(LOGIN_URL);
      return json<PremiumActionData>({ intent, message: result.message }, { status: result.status ?? 502 });
    }
    return json<PremiumActionData>({ ok: true, intent, notice: ACTION_NOTICE[intent] });
  }

  throw redirect("/premium");
}

const eyebrow = "text-[11px] font-semibold uppercase tracking-eyebrow text-white/45";

function perkIcon(perk: string) {
  if (/video/i.test(perk)) return Clapperboard;
  if (/tem/i.test(perk)) return Palette;
  if (/badge/i.test(perk)) return Crown;
  return Sparkles;
}

/** Riquadro informativo (avvisi della pagina). */
function Callout({ icon, children, tone = "neutral" }: { icon: ReactNode; children: ReactNode; tone?: "neutral" | "strong" }) {
  return (
    <div
      role="note"
      className={clsx(
        "flex items-start gap-3 rounded-2xl px-4 py-3.5 text-sm ring-1 ring-inset sm:px-5",
        tone === "strong" ? "bg-white/[0.07] text-white ring-white/20" : "bg-white/[0.03] text-white/70 ring-line",
      )}
    >
      <span className="mt-0.5 shrink-0 text-white/70" aria-hidden>
        {icon}
      </span>
      <div className="min-w-0 space-y-0.5">{children}</div>
    </div>
  );
}

function RefreshButton({ label = "Aggiorna" }: { label?: string }) {
  const revalidator = useRevalidator();
  const busy = revalidator.state !== "idle";
  return (
    <button type="button" onClick={() => revalidator.revalidate()} disabled={busy} className={clsx(secondaryButtonClass, "h-11 px-4 text-sm sm:h-11 sm:px-5")}>
      <RefreshCw className={clsx("h-4 w-4", busy && "animate-spin motion-reduce:animate-none")} aria-hidden />
      {busy ? "Aggiorno…" : label}
    </button>
  );
}

function StatusPill({ status, label }: { status: SubscriptionView["status"]; label: string }) {
  const active = status === "ACTIVE";
  const ended = status === "CANCELLED" || status === "EXPIRED";
  return (
    <span
      className={clsx(
        "inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold",
        active ? "bg-white text-ink" : ended ? "bg-white/[0.05] text-white/50 ring-1 ring-inset ring-line" : "bg-white/[0.1] text-white ring-1 ring-inset ring-white/20",
      )}
    >
      {active && <Check className="h-3.5 w-3.5" strokeWidth={3} aria-hidden />}
      {label}
    </span>
  );
}

const CONFIRM_COPY: Record<SubscriptionAction, { question: string; detail: (paidUntil: string | null) => string; confirm: string; button: string }> = {
  sospendi: {
    button: "Sospendi",
    question: "Sospendere l'abbonamento?",
    detail: (paidUntil) =>
      `I rinnovi si fermano finché non lo riattivi.${paidUntil ? ` Il periodo già pagato resta valido fino al ${paidUntil}.` : ""}`,
    confirm: "Sì, sospendi",
  },
  riattiva: {
    button: "Riattiva",
    question: "Riattivare l'abbonamento?",
    detail: () => "I rinnovi ripartono con il prossimo ciclo. Siamo in PayPal Sandbox: nessun addebito reale.",
    confirm: "Sì, riattiva",
  },
  annulla: {
    button: "Annulla abbonamento",
    question: "Annullare l'abbonamento?",
    detail: (paidUntil) =>
      `Non si può riattivare: per tornare Premium servirà un nuovo abbonamento.${paidUntil ? ` Il periodo già pagato resta valido fino al ${paidUntil}.` : ""}`,
    confirm: "Sì, annulla l'abbonamento",
  },
};

/** Sospendi, riattiva e annulla, ognuno con un passaggio di conferma. */
function SubscriptionActions({ subscription }: { subscription: SubscriptionView }) {
  const fetcher = useFetcher<PremiumActionData>();
  const [confirming, setConfirming] = useState<SubscriptionAction | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const busy = fetcher.state !== "idle";
  const done = fetcher.state === "idle" ? fetcher.data : undefined;

  useEffect(() => {
    if (fetcher.state === "idle" && fetcher.data) setConfirming(null);
  }, [fetcher.state, fetcher.data]);
  // Il pulsante appena premuto sparisce: il focus passa alla domanda di conferma
  useEffect(() => {
    if (confirming) dialogRef.current?.focus();
  }, [confirming]);

  const actions: SubscriptionAction[] =
    subscription.status === "ACTIVE" ? ["sospendi", "annulla"] : subscription.status === "SUSPENDED" ? ["riattiva", "annulla"] : [];
  // Dopo "annulla" non restano azioni, ma l'esito si mostra lo stesso
  if (actions.length === 0 && !done) return null;

  const copy = confirming ? CONFIRM_COPY[confirming] : null;

  return (
    <div className="mt-7 border-t border-line pt-6">
      {done?.notice && (
        <p role="status" className={clsx("inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-300", actions.length > 0 && "mb-4")}>
          <Check className="h-4 w-4" aria-hidden />
          {done.notice}
        </p>
      )}
      {done?.message && (
        <div className="mb-4">
          <FormError message={done.message} />
        </div>
      )}

      {confirming && copy ? (
        <div
          ref={dialogRef}
          tabIndex={-1}
          role="alertdialog"
          aria-labelledby="conferma-azione"
          aria-describedby="conferma-dettaglio"
          onKeyDown={(event) => event.key === "Escape" && !busy && setConfirming(null)}
          className={cn("rounded-xl bg-white/[0.04] p-4 ring-1 ring-inset ring-white/15 sm:p-5", focusRing)}
        >
          <p id="conferma-azione" className="font-semibold text-white">
            {copy.question}
          </p>
          <p id="conferma-dettaglio" className="mt-1 text-sm leading-relaxed text-white/60">
            {copy.detail(subscription.paidUntil)}
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => fetcher.submit({ intent: confirming }, { method: "post" })}
              className={cn(primaryButtonClass, "h-11 px-5 text-sm", confirming === "annulla" && "bg-red-400 hover:bg-red-300")}
            >
              {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
              {busy ? "Un attimo…" : copy.confirm}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => setConfirming(null)}
              className={clsx("inline-flex h-11 items-center rounded-xl px-4 text-sm font-semibold text-white/70 transition-colors hover:bg-white/[0.06] hover:text-white disabled:opacity-50", focusRing)}
            >
              No, torna indietro
            </button>
          </div>
        </div>
      ) : (
        actions.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {actions.map((action) =>
            action === "annulla" ? (
              <button
                key={action}
                type="button"
                onClick={() => setConfirming(action)}
                className={clsx("inline-flex h-11 items-center rounded-xl px-4 text-sm font-semibold text-red-300 transition-colors hover:bg-red-500/10 hover:text-red-200", focusRing)}
              >
                {CONFIRM_COPY[action].button}
              </button>
            ) : (
              <button key={action} type="button" onClick={() => setConfirming(action)} className={clsx(secondaryButtonClass, "h-11 px-5 text-sm sm:h-11")}>
                {CONFIRM_COPY[action].button}
              </button>
            ),
          )}
        </div>
        )
      )}
    </div>
  );
}

function Detail({ label, value }: { label: string; value: string | null }) {
  return (
    <div>
      <dt className={eyebrow}>{label}</dt>
      <dd className="mt-1 text-[15px] font-medium tabular-nums text-white/90">{value ?? "—"}</dd>
    </div>
  );
}

function SubscriptionPanel({ subscription, premium, available }: { subscription: SubscriptionView; premium: boolean; available: boolean }) {
  const pending = PENDING_STATUSES.includes(subscription.status);
  const ended = subscription.status === "CANCELLED" || subscription.status === "EXPIRED";

  return (
    <section aria-labelledby="abbonamento-title" className="rounded-2xl border border-line bg-ink-2 p-5 sm:p-7">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className={eyebrow}>Il tuo abbonamento</p>
          <h2 id="abbonamento-title" className="mt-1.5 font-display text-2xl font-semibold tracking-[-0.02em] text-white">
            {subscription.plan ?? "Premium"}
          </h2>
        </div>
        <StatusPill status={subscription.status} label={subscription.statusLabel} />
      </div>

      {premium && subscription.status !== "ACTIVE" && subscription.paidUntil && (
        <p className="mt-3 text-sm text-white/65">Premium resta attivo sul tuo profilo fino al {subscription.paidUntil}.</p>
      )}
      {premium && subscription.status === "ACTIVE" && <p className="mt-3 text-sm text-white/65">Premium è attivo sul tuo profilo.</p>}
      {!premium && ended && <p className="mt-3 text-sm text-white/55">Premium non è più attivo: puoi abbonarti di nuovo quando vuoi.</p>}

      {!pending && (
        <dl className="mt-6 grid gap-5 sm:grid-cols-3">
          {subscription.status === "ACTIVE" && <Detail label="Prossimo rinnovo" value={subscription.nextRenewal} />}
          <Detail label="Pagato fino al" value={subscription.paidUntil} />
          <Detail label="Attivato il" value={subscription.createdAt} />
        </dl>
      )}

      {pending && (
        <div className="mt-5 space-y-4">
          <p className="max-w-[60ch] text-sm leading-relaxed text-white/65">
            {subscription.status === "APPROVED"
              ? "Hai approvato l'abbonamento: siamo in attesa di conferma da PayPal. Lo stato si aggiorna da solo entro qualche minuto."
              : "L'abbonamento non è stato ancora approvato su PayPal. Se hai lasciato a metà, puoi ricominciare scegliendo un piano qui sotto."}
          </p>
          <RefreshButton />
        </div>
      )}

      {available && <SubscriptionActions subscription={subscription} />}
    </section>
  );
}

function PlanCard({ plan, isLogged, featured }: { plan: PlanView; isLogged: boolean; featured: boolean }) {
  const navigation = useNavigation();
  const submitting = navigation.state !== "idle" && navigation.formData?.get("intent") === "abbonati";
  const mine = submitting && navigation.formData?.get("piano") === plan.id;
  const buttonClass = clsx(featured ? primaryButtonClass : secondaryButtonClass, "h-12 w-full px-6 text-[15px] sm:h-12");

  return (
    <li
      className={clsx(
        "relative flex flex-col rounded-2xl p-6 ring-1 ring-inset sm:p-7",
        featured ? "bg-white/[0.06] ring-white/25" : "bg-ink-2 ring-line",
      )}
    >
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-[15px] font-semibold text-white/85">{plan.name}</h3>
        {plan.saving && <span className="rounded-full bg-white/[0.1] px-2.5 py-0.5 text-[11px] font-semibold text-white ring-1 ring-inset ring-white/20">{plan.saving}</span>}
      </div>
      <p className="mt-4 flex items-baseline gap-2">
        <span className="font-display text-[2.6rem] font-semibold leading-none tracking-[-0.035em] tabular-nums text-white">{plan.price}</span>
        <span className="text-sm text-white/50">{plan.period}</span>
      </p>
      <p className="mt-2 text-xs text-white/40">Rinnovo automatico, sospendi o annulla quando vuoi.</p>
      <div className="mt-6 pt-1">
        {isLogged ? (
          <Form method="post">
            <input type="hidden" name="intent" value="abbonati" />
            <input type="hidden" name="piano" value={plan.id} />
            <button type="submit" disabled={submitting} className={buttonClass}>
              {mine ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Crown className="h-4 w-4" aria-hidden />}
              {mine ? "Ti porto su PayPal…" : "Abbonati con PayPal"}
            </button>
          </Form>
        ) : (
          <Link to={LOGIN_URL} className={buttonClass}>
            Accedi per abbonarti
          </Link>
        )}
      </div>
    </li>
  );
}

export default function PremiumPage() {
  const { isLogged, cancelled, available, perks, plans, premium, subscription } = useLoaderData<typeof loader>();
  const actionData = useActionData<PremiumActionData>();
  const canSubscribe = available && plans.length > 0 && !(subscription && OPEN_STATUSES.includes(subscription.status));

  return (
    <main className="relative isolate min-h-[100svh] overflow-x-clip bg-ink text-white">
      {/* Bagliore del marchio dietro l'intestazione, come nella card di Premium */}
      <div aria-hidden className="pointer-events-none absolute -left-32 -top-32 -z-10 h-[28rem] w-[28rem] rounded-full bg-primary/15 blur-3xl" />

      <div className="mx-auto w-full max-w-5xl px-5 pb-24 pt-28 sm:px-8 lg:px-12">
        <header className="max-w-[46rem]">
          <p className={clsx(eyebrow, "inline-flex items-center gap-2 text-white/55")}>
            <Crown className="h-3.5 w-3.5" aria-hidden />
            Filasette Premium
          </p>
          <h1 className="mt-4 font-display text-[clamp(2.2rem,5vw,3.6rem)] font-semibold leading-[1.02] tracking-[-0.035em] text-white [text-wrap:balance]">
            Più carattere al tuo profilo
          </h1>
          <p className="mt-4 max-w-[38rem] text-[15px] leading-relaxed text-white/65 sm:text-base">
            Premium aggiunge vantaggi al profilo. Film, serie TV e anime restano per tutti, senza abbonamento.
          </p>
        </header>

        <div className="mt-8 max-w-[46rem] space-y-3">
          <Callout icon={<ShieldCheck className="h-[18px] w-[18px]" />} tone="strong">
            <p className="font-semibold">{SANDBOX_NOTICE}</p>
            <p className="text-white/60">Per provarlo serve un account personale di prova della PayPal Sandbox.</p>
          </Callout>
          {cancelled && (
            <Callout icon={<Info className="h-[18px] w-[18px]" />}>
              <p>Abbonamento annullato prima della conferma.</p>
            </Callout>
          )}
          {/* Errore dell'abbonamento: vicino ai piani se sono in pagina, altrimenti qui */}
          {!canSubscribe && <FormError message={actionData?.message} />}
        </div>

        {subscription && (
          <div className="mt-10">
            <SubscriptionPanel subscription={subscription} premium={premium} available={available} />
          </div>
        )}

        {perks.length > 0 && (
          <section aria-labelledby="vantaggi-title" className="mt-14">
            <h2 id="vantaggi-title" className="font-display text-[1.6rem] font-semibold leading-tight tracking-[-0.02em] text-white sm:text-[2rem]">
              Cosa include
            </h2>
            <ul className="mt-6 grid gap-3 sm:grid-cols-3">
              {perks.map((perk) => {
                const Icon = perkIcon(perk);
                return (
                  <li key={perk} className="flex items-center gap-3 rounded-2xl bg-ink-2 p-4 ring-1 ring-inset ring-line sm:flex-col sm:items-start sm:gap-4 sm:p-5">
                    <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/[0.07] text-white ring-1 ring-inset ring-white/10" aria-hidden>
                      <Icon className="h-5 w-5" />
                    </span>
                    <span className="text-[15px] font-medium text-white/85">{perk}</span>
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        {!available ? (
          <section aria-labelledby="non-disponibile" className="mt-14 rounded-2xl border border-line bg-ink-2 p-6 sm:p-8">
            <div className="flex items-start gap-3">
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-white/60" aria-hidden />
              <div>
                <h2 id="non-disponibile" className="font-display text-xl font-semibold tracking-[-0.02em] text-white">
                  {PREMIUM_UNAVAILABLE}
                </h2>
                <p className="mt-1 text-sm text-white/55">Gli abbonamenti non si possono gestire in questo momento: riprova più tardi.</p>
              </div>
            </div>
            <div className="mt-5">
              <RefreshButton label="Riprova" />
            </div>
          </section>
        ) : (
          canSubscribe && (
            <section aria-labelledby="piani-title" className="mt-14">
              <h2 id="piani-title" className="font-display text-[1.6rem] font-semibold leading-tight tracking-[-0.02em] text-white sm:text-[2rem]">
                {subscription ? "Abbonati di nuovo" : "Scegli il piano"}
              </h2>
              <p className="mt-1 text-sm text-white/50">Approvi l&apos;abbonamento su PayPal Sandbox e torni qui per la conferma.</p>
              {actionData?.message && (
                <div className="mt-5">
                  <FormError message={actionData.message} />
                </div>
              )}
              <ul className="mt-6 grid gap-4 sm:grid-cols-2">
                {plans.map((plan) => (
                  <PlanCard key={plan.id} plan={plan} isLogged={isLogged} featured={plan.saving !== null} />
                ))}
              </ul>
            </section>
          )
        )}
      </div>
    </main>
  );
}
