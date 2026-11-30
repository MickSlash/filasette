use axum::{
    extract::{FromRequest, Request},
    http::header::CONTENT_TYPE,
    Form, Json,
};
use rand::{distributions::Alphanumeric, Rng, RngCore};
use serde::de::DeserializeOwned;
use unicode_normalization::UnicodeNormalization;

use crate::error::AppError;

/// Stringa casuale di lettere e cifre (come `generateaRandomString` di Django, che ne usa 56).
pub fn random_alnum(len: usize) -> String {
    rand::thread_rng().sample_iter(&Alphanumeric).take(len).map(char::from).collect()
}

/// Chiave di un token DRF: 20 byte casuali in esadecimale (40 caratteri).
pub fn new_token_key() -> String {
    let mut bytes = [0u8; 20];
    rand::thread_rng().fill_bytes(&mut bytes);
    hex::encode(bytes)
}

/// UUID versione 4 in formato testo.
pub fn uuid_v4() -> String {
    let mut b = [0u8; 16];
    rand::thread_rng().fill_bytes(&mut b);
    b[6] = (b[6] & 0x0f) | 0x40;
    b[8] = (b[8] & 0x3f) | 0x80;
    let h = hex::encode(b);
    format!("{}-{}-{}-{}-{}", &h[0..8], &h[8..12], &h[12..16], &h[16..20], &h[20..32])
}

/// Come `django.utils.text.slugify`: niente accenti, minuscole, solo lettere/cifre/trattini.
pub fn slugify(value: &str) -> String {
    let ascii: String = value.nfkd().filter(char::is_ascii).collect::<String>().to_lowercase();
    let cleaned: String = ascii
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '_' || *c == '-' || c.is_whitespace())
        .collect();
    let mut slug = String::with_capacity(cleaned.len());
    let mut pending_dash = false;
    for c in cleaned.trim().chars() {
        if c.is_whitespace() || c == '-' {
            pending_dash = true;
        } else {
            if pending_dash && !slug.is_empty() {
                slug.push('-');
            }
            pending_dash = false;
            slug.push(c);
        }
    }
    slug.trim_matches(|c| c == '-' || c == '_').to_string()
}

/// Corpo della richiesta in JSON oppure come form (`application/x-www-form-urlencoded`),
/// come accetta Django REST Framework.
pub struct JsonOrForm<T>(pub T);

impl<S, T> FromRequest<S> for JsonOrForm<T>
where
    S: Send + Sync,
    T: DeserializeOwned,
{
    type Rejection = AppError;

    async fn from_request(req: Request, state: &S) -> Result<Self, Self::Rejection> {
        let is_json = req
            .headers()
            .get(CONTENT_TYPE)
            .and_then(|v| v.to_str().ok())
            .is_some_and(|v| v.starts_with("application/json"));
        if is_json {
            let Json(value) = Json::<T>::from_request(req, state)
                .await
                .map_err(|e| AppError::BadRequest(format!("JSON non valido: {}", e.body_text())))?;
            Ok(JsonOrForm(value))
        } else {
            let Form(value) = Form::<T>::from_request(req, state)
                .await
                .map_err(|e| AppError::BadRequest(format!("Dati non validi: {}", e.body_text())))?;
            Ok(JsonOrForm(value))
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn slug_come_django() {
        assert_eq!(slugify("Il Giovane Hitler"), "il-giovane-hitler");
        assert_eq!(slugify("Mercoledì: Stagione 2!"), "mercoledi-stagione-2");
        assert_eq!(slugify("  L'attacco dei giganti  "), "lattacco-dei-giganti");
        assert_eq!(slugify("Spider-Man -- No Way Home"), "spider-man-no-way-home");
        assert_eq!(slugify("進撃の巨人"), "");
    }

    #[test]
    fn token_e_uuid() {
        assert_eq!(new_token_key().len(), 40);
        let id = uuid_v4();
        assert_eq!(id.len(), 36);
        assert_eq!(&id[14..15], "4");
    }
}
