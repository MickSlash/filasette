//! Password nel formato di Django: `pbkdf2_sha256$<iterazioni>$<sale>$<hash base64>`.
//! Gli hash creati qui sono leggibili da Django e viceversa.

use base64::{engine::general_purpose::STANDARD, Engine};
use rand::{distributions::Alphanumeric, Rng};
use sha2::Sha256;

/// Iterazioni usate da Django 5.2 per i nuovi hash.
pub const ITERATIONS: u32 = 1_000_000;

fn derive(password: &str, salt: &str, iterations: u32, len: usize) -> Vec<u8> {
    let mut out = vec![0u8; len];
    pbkdf2::pbkdf2_hmac::<Sha256>(password.as_bytes(), salt.as_bytes(), iterations, &mut out);
    out
}

/// Confronto a tempo costante (non rivela quanti byte coincidono).
fn same(a: &[u8], b: &[u8]) -> bool {
    a.len() == b.len() && a.iter().zip(b).fold(0u8, |acc, (x, y)| acc | (x ^ y)) == 0
}

/// Verifica una password contro un hash di Django. Operazione lenta di proposito
/// (va eseguita con `spawn_blocking`).
pub fn verify(password: &str, encoded: &str) -> bool {
    let mut parts = encoded.splitn(4, '$');
    let (Some(algorithm), Some(iterations), Some(salt), Some(hash)) = (parts.next(), parts.next(), parts.next(), parts.next()) else {
        return false;
    };
    if algorithm != "pbkdf2_sha256" {
        return false;
    }
    let (Ok(iterations), Ok(expected)) = (iterations.parse::<u32>(), STANDARD.decode(hash)) else {
        return false;
    };
    if expected.is_empty() || iterations == 0 {
        return false;
    }
    same(&derive(password, salt, iterations, expected.len()), &expected)
}

/// Nuovo hash con sale casuale (22 caratteri come Django).
pub fn make(password: &str) -> String {
    let salt: String = rand::thread_rng().sample_iter(&Alphanumeric).take(22).map(char::from).collect();
    let hash = STANDARD.encode(derive(password, &salt, ITERATIONS, 32));
    format!("pbkdf2_sha256${ITERATIONS}${salt}${hash}")
}

/// Hash di riferimento per gli utenti inesistenti: si calcola comunque, così il tempo di risposta
/// non rivela se uno username esiste (come fa Django).
pub const DUMMY_HASH: &str = "pbkdf2_sha256$1000000$salesalesalesalesale00$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=";

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn verifica_hash_generato_da_django() {
        // hashlib.pbkdf2_hmac('sha256', b'segreto123', b'salepersalare', 1000), come fa Django
        let encoded = "pbkdf2_sha256$1000$salepersalare$/0o1DsPZH+bTmLN83szeAUS8pNxtM5bBt0hCPQYKdkA=";
        assert!(verify("segreto123", encoded));
        assert!(!verify("segreto124", encoded));
        assert!(!verify("segreto123", "md5$abc$def"));
        assert!(!verify("segreto123", "spazzatura"));
    }

    #[test]
    fn hash_nuovi_verificabili() {
        // Iterazioni ridotte per il test: la logica è la stessa di `make`
        let salt = "abc";
        let encoded = format!("pbkdf2_sha256$100${salt}${}", STANDARD.encode(derive("ciao", salt, 100, 32)));
        assert!(verify("ciao", &encoded));
        assert!(!verify("Ciao", &encoded));
    }
}
