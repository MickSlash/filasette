# Premium billing — HTTP contract

PayPal Subscriptions in **Sandbox mode only**. No real money moves: the API refuses to enable billing unless
`PAYPAL_MODE=sandbox`, and it only ever talks to `https://api-m.sandbox.paypal.com`.
Why sandbox only: TMDB's API terms treat charging users for an app that uses TMDB data as commercial use, which
needs a separate written agreement with TMDB.

All paths are under `/api`. "Auth" means the usual `Authorization: Token <key>` header. Errors use the existing
DRF-style body `{"detail": "..."}` (validation errors: `{"field": ["message"]}`). User-facing text is Italian.

## Configuration (API environment)

| Variable | Meaning |
|---|---|
| `PAYPAL_MODE` | must be `sandbox`; any other value disables billing and logs an error |
| `PAYPAL_CLIENT_ID`, `PAYPAL_CLIENT_SECRET` | credentials of a PayPal **Sandbox** REST app; never logged |
| `PAYPAL_WEBHOOK_ID` | optional; without it `POST /premium/webhook/` answers 503 |
| `PAYPAL_PLAN_MONTHLY_ID`, `PAYPAL_PLAN_YEARLY_ID` | optional overrides; normally the plan ids saved by `filasette paypal-setup` are used |
| `SITE_URL` | public web origin used to build the web return/cancel URLs (default `http://localhost:3000`) |
| `PAYPAL_API_BASE` | tests only: accepted only if it points to `localhost`/`127.0.0.1` (mock server); otherwise ignored |

`filasette paypal-setup` (CLI): creates, once, a PayPal catalog product and two billing plans in the sandbox
(monthly 1.70 EUR, yearly 15.00 EUR) and stores their ids in the database. Running it again changes nothing.

## Plan and state vocabulary

- Plan ids: `mensile`, `annuale`.
- `stato` mirrors PayPal subscription status: `APPROVAL_PENDING`, `APPROVED`, `ACTIVE`, `SUSPENDED`, `CANCELLED`,
  `EXPIRED`.
- A user is Premium while `stato == ACTIVE`, or while the already-paid period has not ended
  (`attivo_fino_al` in the future) after a cancel or suspend.

## Endpoints

### `GET /premium/piani/` (public)
```json
{
  "disponibile": true,
  "modalita": "sandbox",
  "piani": [
    { "id": "mensile", "nome": "Premium mensile", "prezzo": "1.70", "valuta": "EUR", "intervallo": "MONTH" },
    { "id": "annuale", "nome": "Premium annuale", "prezzo": "15.00", "valuta": "EUR", "intervallo": "YEAR" }
  ],
  "vantaggi": ["Sfondo video animato del profilo", "Temi del profilo", "Badge Premium sul profilo"]
}
```
`disponibile` is false when billing is not configured (missing keys, mode not sandbox, plans not created).

### `GET /premium/abbonamento/` (auth)
```json
{
  "premium": true,
  "abbonamento": {
    "subscription_id": "I-XXXXXXXXXXXX",
    "piano": "mensile",
    "stato": "ACTIVE",
    "prossimo_rinnovo": "2026-12-27T10:00:00Z",
    "attivo_fino_al": "2026-12-27T10:00:00Z",
    "creato_il": "2026-11-27T10:00:00Z",
    "aggiornato_il": "2026-11-27T10:05:00Z"
  }
}
```
`abbonamento` is `null` when the user never subscribed. Optional fields may be `null`.

### `POST /premium/abbonamento/` (auth)
Body: `{ "piano": "mensile" | "annuale", "ritorno": "web" | "app" }`.
Creates a PayPal subscription (`custom_id` = user id) and answers **201**:
```json
{ "subscription_id": "I-XXXXXXXXXXXX", "approva_url": "https://www.sandbox.paypal.com/webapps/billing/subscriptions?ba_token=..." }
```
Return URLs: `ritorno=web` → `{SITE_URL}/premium/conferma` (cancel: `{SITE_URL}/premium?annullato=1`);
`ritorno=app` → `filasette://premium/conferma` (cancel: `filasette://premium?annullato=1`).
PayPal appends `subscription_id`, `ba_token` and `token` to the return URL.
409 if the user already has an `ACTIVE` subscription; 503 if billing is not available.

### `POST /premium/abbonamento/conferma/` (auth)
Body: `{ "subscription_id": "I-..." }`. Reads the subscription from PayPal, checks that its `custom_id` is the
caller, stores status and dates, updates the Premium flag. Answers 200 with the same body as
`GET /premium/abbonamento/`. 404 if the subscription is unknown or belongs to someone else.

### `POST /premium/abbonamento/sospendi/` · `/riattiva/` · `/annulla/` (auth)
Suspend, reactivate or cancel the caller's subscription on PayPal, then answer 200 with the same body as
`GET /premium/abbonamento/`. 409 when the action does not fit the current state.

### `POST /premium/webhook/` (PayPal → API, no auth)
Verifies the signature with PayPal's `verify-webhook-signature` using `PAYPAL_WEBHOOK_ID`, ignores events it has
already processed (idempotent by event id), then updates the subscription for
`BILLING.SUBSCRIPTION.ACTIVATED|UPDATED|SUSPENDED|CANCELLED|EXPIRED|PAYMENT.FAILED` and `PAYMENT.SALE.COMPLETED`.
Answers 200 for processed or duplicate events, 400 for an invalid signature, 503 without `PAYPAL_WEBHOOK_ID`.
Webhooks need a public HTTPS URL; in a local demo the status is kept current by `conferma` and by a background
job that re-reads open subscriptions from PayPal every 15 minutes.

### Existing endpoint changed
`GET /my_profile/` adds `"premium": bool`.

### Premium-only features
`POST /my_profile/sfondo-video/` (animated profile background) and choosing a `colore_tema` other than the
default one in `POST /my_profile/modifica/` answer **403** `{"detail": "Funzione riservata agli abbonati Premium."}` for
non-Premium users. Public profile payloads add `"premium": bool` so clients can show the badge.
