//! Formati identici a quelli di Django REST Framework, così Remix e l'app mobile
//! ricevono esattamente lo stesso JSON.

use chrono::{DateTime, Timelike, Utc};
use chrono_tz::Tz;

/// Data e ora come DRF: ora locale del sito, microsecondi solo se presenti, fuso `+01:00`.
pub fn datetime(value: DateTime<Utc>, tz: Tz) -> String {
    let local = value.with_timezone(&tz);
    if local.nanosecond() / 1000 == 0 {
        local.format("%Y-%m-%dT%H:%M:%S%:z").to_string()
    } else {
        local.format("%Y-%m-%dT%H:%M:%S%.6f%:z").to_string()
    }
}

/// URL di un file caricato (ImageField/FileField): `None` se vuoto, invariato se già assoluto.
pub fn media_url(base: &str, path: Option<&str>) -> Option<String> {
    let path = path?.trim();
    if path.is_empty() {
        return None;
    }
    if path.starts_with("http://") || path.starts_with("https://") {
        return Some(path.to_string());
    }
    Some(format!("{base}{}", filepath_to_uri(path.trim_start_matches('/'))))
}

/// Come `django.utils.encoding.filepath_to_uri`: codifica tutto tranne lettere, cifre e `_.-~/!*()'`.
fn filepath_to_uri(path: &str) -> String {
    let mut out = String::with_capacity(path.len());
    for byte in path.replace('\\', "/").bytes() {
        if byte.is_ascii_alphanumeric() || b"_.-~/!*()'".contains(&byte) {
            out.push(byte as char);
        } else {
            out.push_str(&format!("%{byte:02X}"));
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::TimeZone;

    #[test]
    fn datetime_come_drf() {
        let tz: Tz = "Europe/Rome".parse().unwrap();
        let with_micros = Utc.with_ymd_and_hms(2021, 2, 22, 18, 56, 14).unwrap() + chrono::Duration::microseconds(858_000);
        assert_eq!(datetime(with_micros, tz), "2021-02-22T19:56:14.858000+01:00");
        let summer = Utc.with_ymd_and_hms(2025, 7, 1, 10, 0, 0).unwrap();
        assert_eq!(datetime(summer, tz), "2025-07-01T12:00:00+02:00");
    }

    #[test]
    fn media_url_relativi_e_assoluti() {
        let base = "https://cdn.example.com/media/";
        assert_eq!(media_url(base, Some("a/b.jpg")).as_deref(), Some("https://cdn.example.com/media/a/b.jpg"));
        assert_eq!(media_url(base, Some("https://images.example.org/x.png")).as_deref(), Some("https://images.example.org/x.png"));
        assert_eq!(
            media_url(base, Some("episodi_thumbnail/Mercoledì_S1_E1.jpg")).as_deref(),
            Some("https://cdn.example.com/media/episodi_thumbnail/Mercoled%C3%AC_S1_E1.jpg")
        );
        assert_eq!(media_url(base, Some("a b.jpg")).as_deref(), Some("https://cdn.example.com/media/a%20b.jpg"));
        assert_eq!(media_url(base, Some("")), None);
        assert_eq!(media_url(base, None), None);
    }
}
