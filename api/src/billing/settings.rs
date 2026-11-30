//! Configurazione del Premium: solo PayPal **Sandbox**, e gli URL di ritorno dopo l'approvazione.

use reqwest::Url;

use crate::config::PayPalEnv;

/// L'unico PayPal con cui l'API parla.
pub const SANDBOX_API: &str = "https://api-m.sandbox.paypal.com";

/// Configurazione valida: billing attivo.
#[derive(Clone, PartialEq)]
pub struct Resolved {
    pub api_base: String,
    pub client_id: String,
    pub client_secret: String,
    pub webhook_id: Option<String>,
    pub plan_monthly_id: Option<String>,
    pub plan_yearly_id: Option<String>,
    /// `PAYPAL_API_BASE` impostato ma non accettato (non punta a localhost)
    pub ignored_api_base: Option<String>,
}

impl std::fmt::Debug for Resolved {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("Resolved").field("api_base", &self.api_base).finish_non_exhaustive()
    }
}

/// Perché il billing è spento.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Disabled {
    /// Mancano le credenziali (normale in una installazione senza PayPal)
    NotConfigured,
    /// `PAYPAL_MODE` diverso da `sandbox` (o assente con le credenziali impostate): è un errore
    NotSandbox(String),
}

/// Controlla le variabili `PAYPAL_*`. Il billing si accende solo con `PAYPAL_MODE=sandbox` e le
/// credenziali; l'URL di PayPal è sempre quello della sandbox, salvo un `PAYPAL_API_BASE` locale
/// (server finto dei test).
pub fn resolve(env: &PayPalEnv) -> Result<Resolved, Disabled> {
    let has_keys = env.client_id.is_some() && env.client_secret.is_some();
    match env.mode.as_deref().map(str::to_ascii_lowercase) {
        Some(mode) if mode == "sandbox" => {}
        Some(_) => return Err(Disabled::NotSandbox(env.mode.clone().unwrap_or_default())),
        None if has_keys => return Err(Disabled::NotSandbox(String::new())),
        None => return Err(Disabled::NotConfigured),
    }
    let (Some(client_id), Some(client_secret)) = (env.client_id.clone(), env.client_secret.clone()) else {
        return Err(Disabled::NotConfigured);
    };
    let (api_base, ignored_api_base) = match env.api_base.as_deref() {
        None => (SANDBOX_API.to_string(), None),
        Some(raw) => match local_api_base(raw) {
            Some(base) => (base, None),
            None => (SANDBOX_API.to_string(), Some(raw.to_string())),
        },
    };
    Ok(Resolved {
        api_base,
        client_id,
        client_secret,
        webhook_id: env.webhook_id.clone(),
        plan_monthly_id: env.plan_monthly_id.clone(),
        plan_yearly_id: env.plan_yearly_id.clone(),
        ignored_api_base,
    })
}

/// `PAYPAL_API_BASE` si accetta solo se punta a questa macchina (`localhost` o `127.0.0.1`).
fn local_api_base(raw: &str) -> Option<String> {
    let url = Url::parse(raw.trim()).ok()?;
    let local = matches!(url.host_str(), Some("localhost" | "127.0.0.1"));
    let plain = url.username().is_empty() && url.password().is_none() && url.query().is_none() && url.fragment().is_none();
    (local && plain && matches!(url.scheme(), "http" | "https")).then(|| url.as_str().trim_end_matches('/').to_string())
}

/// Dove PayPal rimanda l'utente dopo l'approvazione (o l'annullamento).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Return {
    Web,
    App,
}

impl Return {
    pub fn parse(value: Option<&str>) -> Option<Self> {
        match value.map(str::trim) {
            None | Some("") | Some("web") => Some(Return::Web),
            Some("app") => Some(Return::App),
            Some(_) => None,
        }
    }
}

/// `(return_url, cancel_url)`. PayPal aggiunge `subscription_id`, `ba_token` e `token` al primo.
pub fn return_urls(target: Return, site_url: &str) -> (String, String) {
    match target {
        Return::Web => {
            let site = site_url.trim().trim_end_matches('/');
            (format!("{site}/premium/conferma"), format!("{site}/premium?annullato=1"))
        }
        Return::App => ("filasette://premium/conferma".into(), "filasette://premium?annullato=1".into()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn env(mode: Option<&str>) -> PayPalEnv {
        PayPalEnv {
            mode: mode.map(Into::into),
            client_id: Some("client".into()),
            client_secret: Some("secret".into()),
            ..Default::default()
        }
    }

    #[test]
    fn solo_sandbox() {
        let ok = resolve(&env(Some("sandbox"))).unwrap();
        assert_eq!(ok.api_base, SANDBOX_API);
        assert!(resolve(&env(Some("SandBox"))).is_ok());
        assert_eq!(resolve(&env(Some("live"))), Err(Disabled::NotSandbox("live".into())));
        assert_eq!(resolve(&env(Some("production"))), Err(Disabled::NotSandbox("production".into())));
        // Credenziali senza modalità: errore, non si presume niente
        assert_eq!(resolve(&env(None)), Err(Disabled::NotSandbox(String::new())));
        // Niente credenziali
        let empty = PayPalEnv { mode: Some("sandbox".into()), ..Default::default() };
        assert_eq!(resolve(&empty), Err(Disabled::NotConfigured));
        assert_eq!(resolve(&PayPalEnv::default()), Err(Disabled::NotConfigured));
        let no_secret = PayPalEnv { client_secret: None, ..env(Some("sandbox")) };
        assert_eq!(resolve(&no_secret), Err(Disabled::NotConfigured));
    }

    #[test]
    fn url_di_paypal_solo_sandbox_o_locale() {
        let with_base = |base: &str| resolve(&PayPalEnv { api_base: Some(base.into()), ..env(Some("sandbox")) }).unwrap();
        assert_eq!(with_base("http://127.0.0.1:4010/").api_base, "http://127.0.0.1:4010");
        assert_eq!(with_base("http://localhost:9000").api_base, "http://localhost:9000");
        for refused in [
            "https://api-m.paypal.com",
            "https://api.paypal.com",
            "http://localhost.example.com",
            "http://127.0.0.1.example.com",
            "http://user:pw@localhost:9000",
            "ftp://localhost",
            "http://10.0.0.2:8080",
            "non è un url",
        ] {
            let resolved = with_base(refused);
            assert_eq!(resolved.api_base, SANDBOX_API, "{refused}");
            assert_eq!(resolved.ignored_api_base.as_deref(), Some(refused));
        }
    }

    #[test]
    fn segreto_non_nel_debug() {
        let resolved = resolve(&env(Some("sandbox"))).unwrap();
        assert!(!format!("{resolved:?}").contains("secret"));
        assert!(!format!("{:?}", env(Some("sandbox"))).contains("secret\""));
        assert!(!format!("{:?}", env(Some("sandbox"))).contains("\"client\""));
    }

    #[test]
    fn url_di_ritorno() {
        assert_eq!(
            return_urls(Return::Web, "http://localhost:3000/"),
            ("http://localhost:3000/premium/conferma".into(), "http://localhost:3000/premium?annullato=1".into())
        );
        assert_eq!(
            return_urls(Return::Web, "https://demo.example.com"),
            ("https://demo.example.com/premium/conferma".into(), "https://demo.example.com/premium?annullato=1".into())
        );
        assert_eq!(
            return_urls(Return::App, "http://ignored"),
            ("filasette://premium/conferma".into(), "filasette://premium?annullato=1".into())
        );
        assert_eq!(Return::parse(Some("web")), Some(Return::Web));
        assert_eq!(Return::parse(None), Some(Return::Web));
        assert_eq!(Return::parse(Some(" app ")), Some(Return::App));
        assert_eq!(Return::parse(Some("ios")), None);
    }
}
