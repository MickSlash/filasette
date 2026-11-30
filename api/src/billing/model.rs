//! Piani, stati e regole del Premium: logica pura, senza database né rete (così si prova da sola).

use chrono::{DateTime, Months, SecondsFormat, Utc};
use serde::Serialize;

pub const CURRENCY: &str = "EUR";

/// Piani in vendita. Gli id pubblici (`mensile`, `annuale`) sono quelli del contratto HTTP.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum Plan {
    Monthly,
    Yearly,
}

impl Plan {
    pub const ALL: [Plan; 2] = [Plan::Monthly, Plan::Yearly];

    pub fn key(self) -> &'static str {
        match self {
            Plan::Monthly => "mensile",
            Plan::Yearly => "annuale",
        }
    }

    pub fn from_key(key: &str) -> Option<Self> {
        Self::ALL.into_iter().find(|p| p.key() == key)
    }

    pub fn name(self) -> &'static str {
        match self {
            Plan::Monthly => "Premium mensile",
            Plan::Yearly => "Premium annuale",
        }
    }

    /// Prezzo per ciclo, nel formato che vuole PayPal.
    pub fn price(self) -> &'static str {
        match self {
            Plan::Monthly => "1.70",
            Plan::Yearly => "15.00",
        }
    }

    /// `interval_unit` del ciclo di fatturazione PayPal.
    pub fn interval(self) -> &'static str {
        match self {
            Plan::Monthly => "MONTH",
            Plan::Yearly => "YEAR",
        }
    }

    /// Durata di un ciclo pagato.
    pub fn months(self) -> u32 {
        match self {
            Plan::Monthly => 1,
            Plan::Yearly => 12,
        }
    }
}

/// Stato di un abbonamento, uguale a quello di PayPal.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Status {
    ApprovalPending,
    Approved,
    Active,
    Suspended,
    Cancelled,
    Expired,
}

impl Status {
    pub const ALL: [Status; 6] =
        [Status::ApprovalPending, Status::Approved, Status::Active, Status::Suspended, Status::Cancelled, Status::Expired];

    pub fn as_str(self) -> &'static str {
        match self {
            Status::ApprovalPending => "APPROVAL_PENDING",
            Status::Approved => "APPROVED",
            Status::Active => "ACTIVE",
            Status::Suspended => "SUSPENDED",
            Status::Cancelled => "CANCELLED",
            Status::Expired => "EXPIRED",
        }
    }

    pub fn parse(value: &str) -> Option<Self> {
        Self::ALL.into_iter().find(|s| s.as_str() == value)
    }

    /// Stato definitivo su PayPal (non cambia più).
    pub fn is_final(self) -> bool {
        matches!(self, Status::Cancelled | Status::Expired)
    }
}

/// La regola del Premium: abbonamento `ACTIVE`, oppure periodo già pagato non ancora finito
/// (dopo una sospensione o un annullamento si resta Premium fino a `attivo_fino_al`).
pub fn grants_premium(status: Status, paid_until: Option<DateTime<Utc>>, now: DateTime<Utc>) -> bool {
    status == Status::Active || paid_until.is_some_and(|until| until > now)
}

/// Quello che conta di un abbonamento letto da PayPal.
#[derive(Debug, Clone, PartialEq)]
pub struct Snapshot {
    pub status: Status,
    pub next_billing: Option<DateTime<Utc>>,
    pub last_payment: Option<DateTime<Utc>>,
    pub failed_payments: i64,
}

/// Date da salvare dopo una lettura da PayPal.
#[derive(Debug, Clone, PartialEq)]
pub struct Dates {
    pub next_billing: Option<DateTime<Utc>>,
    pub paid_until: Option<DateTime<Utc>>,
}

/// Prossimo rinnovo e fine del periodo pagato.
///
/// - il prossimo rinnovo esiste solo mentre l'abbonamento è `ACTIVE`;
/// - il periodo pagato finisce un ciclo dopo l'ultimo pagamento, oppure al prossimo addebito se
///   l'abbonamento è attivo, è già stato pagato almeno una volta e non ha pagamenti falliti (dopo un
///   pagamento fallito PayPal sposta `next_billing_time` al tentativo successivo, che non è pagato);
/// - non torna mai indietro: PayPal toglie `next_billing_time` quando l'abbonamento viene annullato
///   o sospeso, ma il periodo già pagato resta.
pub fn merge_dates(plan: Plan, snapshot: &Snapshot, stored_paid_until: Option<DateTime<Utc>>) -> Dates {
    let active = snapshot.status == Status::Active;
    let from_payment = snapshot.last_payment.and_then(|paid| paid.checked_add_months(Months::new(plan.months())));
    let from_next_billing = (active && snapshot.last_payment.is_some() && snapshot.failed_payments == 0)
        .then_some(snapshot.next_billing)
        .flatten();
    let paid_until = [stored_paid_until, from_payment, from_next_billing].into_iter().flatten().max();
    Dates { next_billing: if active { snapshot.next_billing } else { None }, paid_until }
}

/// Un abbonamento come è salvato nel database.
#[derive(Debug, Clone)]
pub struct Stored {
    pub user_id: i32,
    pub paypal_id: String,
    pub plan: Plan,
    pub status: Status,
    pub next_billing: Option<DateTime<Utc>>,
    pub paid_until: Option<DateTime<Utc>>,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

impl Stored {
    pub fn grants_premium(&self, now: DateTime<Utc>) -> bool {
        grants_premium(self.status, self.paid_until, now)
    }

    /// Priorità per scegliere l'abbonamento "attuale" (più bassa = più importante).
    fn rank(&self, now: DateTime<Utc>) -> u8 {
        match self.status {
            Status::Active => 0,
            Status::Suspended => 1,
            Status::Approved => 2,
            _ if self.paid_until.is_some_and(|t| t > now) => 3,
            _ => 4,
        }
    }
}

/// L'abbonamento da mostrare e su cui agire: quello attivo, poi sospeso, poi approvato, poi uno
/// annullato con il periodo pagato ancora in corso; altrimenti il più recente. Un tentativo lasciato
/// a metà (`APPROVAL_PENDING`) non nasconde mai un abbonamento che conta.
pub fn current(rows: &[Stored], now: DateTime<Utc>) -> Option<&Stored> {
    rows.iter().min_by_key(|s| (s.rank(now), std::cmp::Reverse(s.created_at)))
}

/// Premium secondo tutti gli abbonamenti dell'utente.
pub fn any_premium(rows: &[Stored], now: DateTime<Utc>) -> bool {
    rows.iter().any(|s| s.grants_premium(now))
}

/// Un nuovo abbonamento non si crea se ce n'è già uno che lo rende inutile (409).
pub fn blocks_new_subscription(status: Status) -> Option<&'static str> {
    match status {
        Status::Active => Some("Hai già un abbonamento Premium attivo."),
        Status::Approved => Some("Hai già un abbonamento Premium in attivazione: attendi qualche minuto."),
        Status::Suspended => Some("Hai un abbonamento Premium sospeso: riattivalo invece di crearne uno nuovo."),
        _ => None,
    }
}

/// Azioni dell'utente sul proprio abbonamento.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Action {
    Suspend,
    Reactivate,
    Cancel,
}

impl Action {
    /// Ultimo segmento dell'URL PayPal (`/v1/billing/subscriptions/{id}/{path}`).
    pub fn paypal_path(self) -> &'static str {
        match self {
            Action::Suspend => "suspend",
            Action::Reactivate => "activate",
            Action::Cancel => "cancel",
        }
    }

    /// Motivo mandato a PayPal (lo vede anche l'abbonato).
    pub fn reason(self) -> &'static str {
        match self {
            Action::Suspend => "Sospeso dall'utente su Filasette",
            Action::Reactivate => "Riattivato dall'utente su Filasette",
            Action::Cancel => "Annullato dall'utente su Filasette",
        }
    }

    pub fn allowed_from(self, status: Status) -> bool {
        match self {
            Action::Suspend => status == Status::Active,
            Action::Reactivate => status == Status::Suspended,
            Action::Cancel => matches!(status, Status::Active | Status::Suspended | Status::Approved),
        }
    }

    /// Stato atteso subito dopo l'azione riuscita.
    pub fn expected(self) -> Status {
        match self {
            Action::Suspend => Status::Suspended,
            Action::Reactivate => Status::Active,
            Action::Cancel => Status::Cancelled,
        }
    }

    pub fn conflict_message(self) -> &'static str {
        match self {
            Action::Suspend => "Si può sospendere solo un abbonamento attivo.",
            Action::Reactivate => "Si può riattivare solo un abbonamento sospeso.",
            Action::Cancel => "Non c'è un abbonamento attivo o sospeso da annullare.",
        }
    }
}

/// Data e ora in UTC come nel contratto (`2026-12-27T10:00:00Z`).
pub fn iso(value: DateTime<Utc>) -> String {
    value.to_rfc3339_opts(SecondsFormat::Secs, true)
}

#[derive(Debug, Serialize, PartialEq)]
pub struct SubscriptionOut {
    /// Id PayPal dell'abbonamento mostrato (serve ai client per ripetere la conferma)
    pub subscription_id: String,
    pub piano: &'static str,
    pub stato: &'static str,
    pub prossimo_rinnovo: Option<String>,
    pub attivo_fino_al: Option<String>,
    pub creato_il: String,
    pub aggiornato_il: String,
}

impl From<&Stored> for SubscriptionOut {
    fn from(s: &Stored) -> Self {
        Self {
            subscription_id: s.paypal_id.clone(),
            piano: s.plan.key(),
            stato: s.status.as_str(),
            prossimo_rinnovo: s.next_billing.map(iso),
            attivo_fino_al: s.paid_until.map(iso),
            creato_il: iso(s.created_at),
            aggiornato_il: iso(s.updated_at),
        }
    }
}

/// Corpo di `GET /api/premium/abbonamento/` (e delle azioni sull'abbonamento).
#[derive(Debug, Serialize, PartialEq)]
pub struct StatusOut {
    pub premium: bool,
    pub abbonamento: Option<SubscriptionOut>,
}

impl StatusOut {
    /// `focus`: abbonamento da mostrare al posto di quello attuale (la conferma mostra quello confermato).
    pub fn build(rows: &[Stored], focus: Option<&str>, now: DateTime<Utc>) -> Self {
        let shown = focus.and_then(|id| rows.iter().find(|s| s.paypal_id == id)).or_else(|| current(rows, now));
        Self { premium: any_premium(rows, now), abbonamento: shown.map(SubscriptionOut::from) }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::{Duration, TimeZone};

    fn t(day: u32) -> DateTime<Utc> {
        Utc.with_ymd_and_hms(2026, 11, day, 10, 0, 0).unwrap()
    }

    fn stored(id: &str, status: Status, paid_until: Option<DateTime<Utc>>, created: DateTime<Utc>) -> Stored {
        Stored {
            user_id: 7,
            paypal_id: id.into(),
            plan: Plan::Monthly,
            status,
            next_billing: None,
            paid_until,
            created_at: created,
            updated_at: created,
        }
    }

    #[test]
    fn piani_e_stati() {
        assert_eq!(Plan::from_key("mensile"), Some(Plan::Monthly));
        assert_eq!(Plan::from_key("annuale"), Some(Plan::Yearly));
        assert_eq!(Plan::from_key("trimestrale"), None);
        assert_eq!((Plan::Monthly.price(), Plan::Monthly.interval()), ("1.70", "MONTH"));
        assert_eq!((Plan::Yearly.price(), Plan::Yearly.interval()), ("15.00", "YEAR"));
        for s in Status::ALL {
            assert_eq!(Status::parse(s.as_str()), Some(s));
        }
        assert_eq!(Status::parse("active"), None);
        assert!(Status::Cancelled.is_final() && Status::Expired.is_final());
        assert!(!Status::Suspended.is_final() && !Status::ApprovalPending.is_final());
    }

    #[test]
    fn regola_premium() {
        let now = t(15);
        assert!(grants_premium(Status::Active, None, now));
        assert!(grants_premium(Status::Cancelled, Some(t(20)), now));
        assert!(grants_premium(Status::Suspended, Some(t(20)), now));
        assert!(!grants_premium(Status::Cancelled, Some(t(10)), now));
        assert!(!grants_premium(Status::Expired, None, now));
        assert!(!grants_premium(Status::ApprovalPending, None, now));
        assert!(!grants_premium(Status::Approved, None, now));
        // Il periodo finisce esattamente adesso: non più Premium
        assert!(!grants_premium(Status::Cancelled, Some(now), now));
    }

    #[test]
    fn date_dopo_attivazione_e_annullamento() {
        let paid = t(1);
        let next = Utc.with_ymd_and_hms(2026, 12, 1, 10, 0, 0).unwrap();
        let active = Snapshot { status: Status::Active, next_billing: Some(next), last_payment: Some(paid), failed_payments: 0 };
        let dates = merge_dates(Plan::Monthly, &active, None);
        assert_eq!(dates, Dates { next_billing: Some(next), paid_until: Some(next) });

        // Annullato: PayPal non manda più next_billing_time, il periodo pagato resta
        let cancelled = Snapshot { status: Status::Cancelled, next_billing: None, last_payment: Some(paid), failed_payments: 0 };
        let dates = merge_dates(Plan::Monthly, &cancelled, Some(next));
        assert_eq!(dates, Dates { next_billing: None, paid_until: Some(next) });

        // Anche senza date salvate, l'ultimo pagamento basta
        let dates = merge_dates(Plan::Yearly, &cancelled, None);
        assert_eq!(dates.paid_until, Some(Utc.with_ymd_and_hms(2027, 11, 1, 10, 0, 0).unwrap()));
    }

    #[test]
    fn date_senza_pagamenti_o_con_pagamento_fallito() {
        // Attivo ma non ancora pagato: Premium per lo stato, nessun periodo pagato
        let next = t(28);
        let unpaid = Snapshot { status: Status::Active, next_billing: Some(next), last_payment: None, failed_payments: 0 };
        assert_eq!(merge_dates(Plan::Monthly, &unpaid, None), Dates { next_billing: Some(next), paid_until: None });

        // Pagamento fallito: il nuovo tentativo non allunga il periodo pagato
        let paid = Utc.with_ymd_and_hms(2026, 10, 1, 10, 0, 0).unwrap();
        let retry = t(6);
        let failed = Snapshot { status: Status::Active, next_billing: Some(retry), last_payment: Some(paid), failed_payments: 1 };
        let dates = merge_dates(Plan::Monthly, &failed, Some(t(1)));
        assert_eq!(dates, Dates { next_billing: Some(retry), paid_until: Some(t(1)) });

        // Mai indietro
        let dates = merge_dates(Plan::Monthly, &failed, Some(t(20)));
        assert_eq!(dates.paid_until, Some(t(20)));
    }

    #[test]
    fn abbonamento_attuale() {
        let now = t(15);
        assert!(current(&[], now).is_none());

        // Il più recente, se nessuno conta
        let rows = vec![stored("I-OLD", Status::Expired, None, t(1)), stored("I-NEW", Status::ApprovalPending, None, t(10))];
        assert_eq!(current(&rows, now).unwrap().paypal_id, "I-NEW");

        // Un tentativo lasciato a metà non nasconde un annullato ancora pagato
        let rows = vec![stored("I-PAID", Status::Cancelled, Some(t(20)), t(1)), stored("I-PENDING", Status::ApprovalPending, None, t(10))];
        assert_eq!(current(&rows, now).unwrap().paypal_id, "I-PAID");

        // Attivo prima di tutto
        let rows = vec![
            stored("I-SUSP", Status::Suspended, Some(t(20)), t(12)),
            stored("I-ACTIVE", Status::Active, None, t(2)),
            stored("I-PENDING", Status::ApprovalPending, None, t(14)),
        ];
        assert_eq!(current(&rows, now).unwrap().paypal_id, "I-ACTIVE");
        assert!(any_premium(&rows, now));
        assert!(!any_premium(&[stored("I-X", Status::Cancelled, Some(t(14)), t(1))], now));
    }

    #[test]
    fn corpo_della_risposta() {
        let now = t(15);
        let mut active = stored("I-A", Status::Active, Some(t(27)), t(1));
        active.next_billing = Some(t(27));
        active.updated_at = t(1) + Duration::minutes(5);
        let pending = stored("I-P", Status::ApprovalPending, None, t(14));
        let rows = vec![active, pending];

        let out = StatusOut::build(&rows, None, now);
        assert!(out.premium);
        let abbonamento = out.abbonamento.unwrap();
        assert_eq!(abbonamento.stato, "ACTIVE");
        assert_eq!(abbonamento.subscription_id, "I-A");
        assert_eq!(abbonamento.prossimo_rinnovo.as_deref(), Some("2026-11-27T10:00:00Z"));
        assert_eq!(abbonamento.aggiornato_il, "2026-11-01T10:05:00Z");

        // La conferma mostra l'abbonamento confermato
        let out = StatusOut::build(&rows, Some("I-P"), now);
        let abbonamento = out.abbonamento.unwrap();
        assert_eq!((abbonamento.subscription_id.as_str(), abbonamento.stato), ("I-P", "APPROVAL_PENDING"));
        let json = serde_json::to_value(StatusOut::build(&rows, None, now)).unwrap();
        let keys: Vec<&str> = json["abbonamento"].as_object().unwrap().keys().map(String::as_str).collect();
        assert_eq!(keys.len(), 7);
        for key in ["subscription_id", "piano", "stato", "prossimo_rinnovo", "attivo_fino_al", "creato_il", "aggiornato_il"] {
            assert!(keys.contains(&key), "{key}");
        }
        assert_eq!(StatusOut::build(&[], None, now), StatusOut { premium: false, abbonamento: None });
        let json = serde_json::to_value(StatusOut::build(&[], None, now)).unwrap();
        assert_eq!(json, serde_json::json!({ "premium": false, "abbonamento": null }));
    }

    #[test]
    fn azioni_permesse() {
        assert!(Action::Suspend.allowed_from(Status::Active));
        assert!(!Action::Suspend.allowed_from(Status::Suspended));
        assert!(Action::Reactivate.allowed_from(Status::Suspended));
        assert!(!Action::Reactivate.allowed_from(Status::Cancelled));
        assert!(Action::Cancel.allowed_from(Status::Suspended));
        assert!(!Action::Cancel.allowed_from(Status::Cancelled));
        assert!(!Action::Cancel.allowed_from(Status::ApprovalPending));
        assert_eq!(Action::Reactivate.paypal_path(), "activate");
        assert_eq!(Action::Cancel.expected(), Status::Cancelled);
        assert!(blocks_new_subscription(Status::Active).is_some());
        assert!(blocks_new_subscription(Status::Cancelled).is_none());
        assert!(blocks_new_subscription(Status::ApprovalPending).is_none());
    }
}
