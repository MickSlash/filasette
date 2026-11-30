//! Link video: nel catalogo c'è solo l'URL del player (`/video/<id>/`),
//! il link `.m3u8` vero sta nella tabella `video_link`.

use std::collections::HashMap;

use sqlx::{Postgres, QueryBuilder, Row};

use crate::{error::AppResult, state::AppState};

/// Id del video dall'URL del player: quello che segue `/video/` (o il vecchio
/// `guarda_streaming/`), senza barre; se manca, il valore così com'è.
pub fn titolo_id(streaming_link: &str) -> String {
    let rest = streaming_link
        .split_once("guarda_streaming/")
        .or_else(|| streaming_link.split_once("/video/"))
        .map(|(_, rest)| rest.replace('/', ""));
    match rest {
        Some(rest) if !rest.is_empty() => rest,
        _ => streaming_link.to_string(),
    }
}

/// Link `.m3u8` per una serie di URL del player, con una sola query.
/// La chiave del risultato è l'URL del player così come sta nel catalogo.
pub async fn links_for(state: &AppState, streaming_links: &[&str]) -> AppResult<HashMap<String, Vec<String>>> {
    let mut by_id: HashMap<String, Vec<&str>> = HashMap::new();
    for link in streaming_links.iter().filter(|l| !l.is_empty()) {
        by_id.entry(titolo_id(link)).or_default().push(link);
    }
    let mut result: HashMap<String, Vec<String>> = HashMap::new();
    if by_id.is_empty() {
        return Ok(result);
    }

    let mut query: QueryBuilder<Postgres> = QueryBuilder::new("SELECT id, url AS link FROM video_link WHERE id IN (");
    let mut separated = query.separated(", ");
    for id in by_id.keys() {
        separated.push_bind(id.as_str());
    }
    separated.push_unseparated(") ORDER BY created_at, id");

    for row in query.build().fetch_all(&state.pg).await? {
        let id: Option<String> = row.try_get("id")?;
        let link: Option<String> = row.try_get("link")?;
        let (Some(id), Some(link)) = (id, link) else { continue };
        for original in by_id.get(&id).into_iter().flatten() {
            result.entry((*original).to_string()).or_default().push(link.clone());
        }
    }
    Ok(result)
}

/// Link `.m3u8` per l'admin, uno per video: chiave = URL del player.
pub async fn raw_links_for(state: &AppState, streaming_links: &[&str]) -> AppResult<HashMap<String, String>> {
    let ids: Vec<(String, &str)> = streaming_links.iter().filter(|l| !l.is_empty()).map(|l| (titolo_id(l), *l)).collect();
    let mut result = HashMap::new();
    if ids.is_empty() {
        return Ok(result);
    }
    let mut query: QueryBuilder<Postgres> = QueryBuilder::new("SELECT id, url AS link FROM video_link WHERE id IN (");
    let mut separated = query.separated(", ");
    for (id, _) in &ids {
        separated.push_bind(id.as_str());
    }
    separated.push_unseparated(")");
    let mut by_id: HashMap<String, String> = HashMap::new();
    for row in query.build().fetch_all(&state.pg).await? {
        let id: Option<String> = row.try_get("id")?;
        let link: Option<String> = row.try_get("link")?;
        if let (Some(id), Some(link)) = (id, link) {
            by_id.insert(id, link);
        }
    }
    for (id, player) in ids {
        if let Some(link) = by_id.get(&id) {
            result.insert(player.to_string(), link.clone());
        }
    }
    Ok(result)
}

/// Crea il link di un video in `video_link` e restituisce (id, URL del player da salvare nel catalogo).
pub async fn create_link(state: &AppState, titolo: &str, url: &str) -> AppResult<(String, String)> {
    let id = crate::util::random_alnum(56);
    sqlx::query("INSERT INTO video_link (id, titolo, url) VALUES ($1, $2, $3)")
        .bind(&id)
        .bind(titolo)
        .bind(url)
        .execute(&state.pg)
        .await?;
    let player = format!("/video/{id}/");
    Ok((id, player))
}

/// Aggiorna il link di un video esistente; restituisce false se la riga non esiste più.
pub async fn update_link(state: &AppState, player: &str, url: &str) -> AppResult<bool> {
    // PostgreSQL conta anche le righe rimaste uguali: basta rows_affected
    let result = sqlx::query("UPDATE video_link SET url = $1 WHERE id = $2")
        .bind(url)
        .bind(titolo_id(player))
        .execute(&state.pg)
        .await?;
    Ok(result.rows_affected() > 0)
}

/// Cancella i link dei video indicati (URL del player).
pub async fn delete_links(state: &AppState, players: &[String]) -> AppResult<()> {
    for player in players.iter().filter(|p| !p.is_empty()) {
        sqlx::query("DELETE FROM video_link WHERE id = $1").bind(titolo_id(player)).execute(&state.pg).await?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn id_dal_link_del_player() {
        assert_eq!(titolo_id("/video/AbC123/"), "AbC123");
        assert_eq!(titolo_id("https://example.com/video/AbC123"), "AbC123");
        // Formato precedente
        assert_eq!(titolo_id("https://example.com/episodelc/guarda_streaming/AbC123/"), "AbC123");
        assert_eq!(titolo_id("/episodelc/guarda_streaming/AbC123"), "AbC123");
        assert_eq!(titolo_id("AbC123"), "AbC123");
        assert_eq!(titolo_id("/video/"), "/video/");
    }
}
