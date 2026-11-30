//! Salvataggio dei file caricati: cartella locale (sviluppo) o Bunny Storage (produzione).
//! Nel database finisce solo il percorso relativo (es. `poster/2026/10/titolo-ab12cd.webp`),
//! come nei campi ImageField di Django.

use anyhow::{bail, Context, Result};

use crate::{config::StorageConfig, state::AppState};

pub async fn put(state: &AppState, path: &str, bytes: Vec<u8>, content_type: &str) -> Result<()> {
    match &state.cfg.storage {
        StorageConfig::Local { root } => {
            let full = root.join(path);
            if let Some(dir) = full.parent() {
                tokio::fs::create_dir_all(dir).await.with_context(|| format!("cartella non creata: {}", dir.display()))?;
            }
            tokio::fs::write(&full, bytes).await.with_context(|| format!("file non scritto: {}", full.display()))?;
        }
        StorageConfig::Bunny { zone, host, password } => {
            let response = state
                .http
                .put(format!("https://{host}/{zone}/{path}"))
                .header("AccessKey", password)
                .header("Content-Type", content_type)
                .body(bytes)
                .send()
                .await
                .context("Bunny Storage non raggiungibile")?;
            if !response.status().is_success() {
                bail!("Bunny Storage ha risposto {} per {path}", response.status());
            }
        }
    }
    Ok(())
}

/// Cancellazione "best effort" (pulizia dopo un errore): gli errori vengono solo registrati.
/// Con l'originale se ne vanno anche le sue versioni ridotte (`/api/img/`).
pub async fn delete(state: &AppState, path: &str) {
    crate::thumbs::forget(state, path).await;
    let result: Result<()> = async {
        match &state.cfg.storage {
            StorageConfig::Local { root } => Ok(tokio::fs::remove_file(root.join(path)).await?),
            StorageConfig::Bunny { zone, host, password } => {
                state
                    .http
                    .delete(format!("https://{host}/{zone}/{path}"))
                    .header("AccessKey", password)
                    .send()
                    .await?;
                Ok(())
            }
        }
    }
    .await;
    if let Err(err) = result {
        tracing::warn!(error = %err, path, "file non cancellato");
    }
}
