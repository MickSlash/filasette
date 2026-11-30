//! `filasette pulisci-media [--elimina] [--elenco] [--forza]`: trova le immagini che nessun
//! record del database usa più e le versioni ridotte rimaste senza originale.
//!
//! Senza `--elimina` non tocca niente: mostra solo cosa cancellerebbe e quanto spazio libera.
//!
//! Per non cancellare per errore, un file è considerato "usato" appena il suo nome compare in un
//! qualsiasi testo del database (PostgreSQL, tutte le tabelle e tutte le colonne di testo),
//! anche dentro un URL o un commento. Nel dubbio il file resta.

use std::{
    collections::{BTreeMap, HashSet},
    path::{Path, PathBuf},
    time::{Duration, SystemTime},
};

use anyhow::{bail, Context, Result};
use percent_encoding::percent_decode_str;
use regex::Regex;

use crate::{config::StorageConfig, state::AppState, thumbs};

/// File troppo recenti per essere toccati: per esempio l'immagine di un commento appena caricata
/// e non ancora pubblicata.
const MIN_AGE: Duration = Duration::from_secs(48 * 3600);
/// Cartelle usate dal codice e non dal database (immagini predefinite dei profili).
const ALWAYS_KEEP: [&str; 1] = ["default/"];
/// Oltre questa quota di file da cancellare ci si ferma, a meno di `--forza`: di solito vuol dire
/// che il database collegato non è quello giusto.
const MAX_SHARE: f64 = 0.5;

struct Options {
    delete: bool,
    list: bool,
    force: bool,
}

struct Found {
    path: String,
    full: PathBuf,
    size: u64,
}

pub async fn run(state: AppState, args: &[String]) -> Result<()> {
    let mut opts = Options { delete: false, list: false, force: false };
    for arg in args {
        match arg.as_str() {
            "--elimina" => opts.delete = true,
            "--elenco" => opts.list = true,
            "--forza" => opts.force = true,
            other => bail!("opzione sconosciuta: {other} (opzioni: --elimina, --elenco, --forza)"),
        }
    }
    let StorageConfig::Local { root } = &state.cfg.storage else {
        bail!("pulisci-media funziona solo con STORAGE=local");
    };

    println!("Lettura del database…");
    let used = referenced_names(&state).await?;
    println!("  {} nomi di file citati nel database", used.len());

    println!("Lettura della cartella {}…", root.display());
    let now = SystemTime::now();
    let mut kept = 0usize;
    let mut originals = Vec::new();
    let mut on_disk = HashSet::new();
    for (path, full, size, modified) in walk(root)? {
        if !is_image(&path) {
            continue;
        }
        on_disk.insert(path.clone());
        let recent = modified.and_then(|m| now.duration_since(m).ok()).is_none_or(|age| age < MIN_AGE);
        if recent || ALWAYS_KEEP.iter().any(|p| path.starts_with(p)) || used.contains(&base_name(&path)) {
            kept += 1;
        } else {
            originals.push(Found { path, full, size });
        }
    }
    let total = kept + originals.len();
    println!("  {total} immagini: {kept} usate, {} non usate", originals.len());

    // Versioni ridotte: vanno via se l'originale viene cancellato adesso, o se l'originale non c'è
    // più e il suo nome non compare nel database.
    let doomed: HashSet<&str> = originals.iter().map(|f| f.path.as_str()).collect();
    let mut cached = Vec::new();
    let cache_root = &state.cfg.thumb_cache_dir;
    for width in thumbs::WIDTHS {
        let dir = cache_root.join(width.to_string());
        if !dir.is_dir() {
            continue;
        }
        for (rel, full, size, _) in walk(&dir)? {
            let Some(original) = rel.strip_suffix(".webp") else { continue };
            let orphan = doomed.contains(original)
                || (!on_disk.contains(original)
                    && !ALWAYS_KEEP.iter().any(|p| original.starts_with(p))
                    && !used.contains(&base_name(original)));
            if orphan {
                cached.push(Found { path: format!("{width}/{rel}"), full, size });
            }
        }
    }

    summary("Immagini non usate", &originals, opts.list);
    summary("Versioni ridotte da togliere", &cached, opts.list);
    let bytes: u64 = originals.iter().chain(&cached).map(|f| f.size).sum();
    println!("\nSpazio liberabile: {}", human(bytes));

    if total > 0 && originals.len() as f64 / total as f64 > MAX_SHARE && !opts.force {
        bail!(
            "risulterebbe da cancellare più della metà delle immagini ({} su {total}): controlla che DATABASE_URL \
             sia quello giusto; se è tutto corretto ripeti con --forza",
            originals.len()
        );
    }
    if !opts.delete {
        println!("Non è stato cancellato niente. Per cancellare davvero ripeti con --elimina");
        return Ok(());
    }

    let mut removed = 0usize;
    let mut failed = 0usize;
    for file in originals.iter().chain(&cached) {
        match tokio::fs::remove_file(&file.full).await {
            Ok(()) => removed += 1,
            Err(err) => {
                failed += 1;
                eprintln!("  non cancellato {}: {err}", file.path);
            }
        }
    }
    remove_empty_dirs(root);
    remove_empty_dirs(cache_root);
    println!("Cancellati {removed} file ({} liberati){}", human(bytes), if failed > 0 { format!(", {failed} non riusciti") } else { String::new() });
    Ok(())
}

/// Nomi di file d'immagine (in minuscolo, senza cartella) che compaiono in un testo qualsiasi
/// del database.
async fn referenced_names(state: &AppState) -> Result<HashSet<String>> {
    let ext = extension_regex();
    let mut names = HashSet::new();

    let pg_columns: Vec<(String, String, String)> = sqlx::query_as(
        "SELECT c.table_schema::text, c.table_name::text, c.column_name::text
         FROM information_schema.columns c
         JOIN information_schema.tables t ON t.table_schema = c.table_schema AND t.table_name = c.table_name
         WHERE t.table_type = 'BASE TABLE'
           AND c.table_schema NOT IN ('pg_catalog', 'information_schema')
           AND c.data_type IN ('text', 'character varying', 'character', 'json', 'jsonb', 'ARRAY')",
    )
    .fetch_all(&state.pg)
    .await
    .context("elenco delle colonne di PostgreSQL non letto")?;
    for (schema, table, column) in pg_columns {
        let sql = format!(
            r#"SELECT "{c}"::text FROM "{s}"."{t}" WHERE "{c}"::text ~* '\.(jpe?g|png|webp|gif|jfif)'"#,
            s = quote_pg(&schema),
            t = quote_pg(&table),
            c = quote_pg(&column)
        );
        let values: Vec<Option<String>> = sqlx::query_scalar(&sql)
            .fetch_all(&state.pg)
            .await
            .with_context(|| format!("colonna {schema}.{table}.{column} non letta"))?;
        for value in values.into_iter().flatten() {
            collect_names(&value, &ext, &mut names);
        }
    }
    Ok(names)
}

fn quote_pg(name: &str) -> String {
    name.replace('"', "\"\"")
}

fn extension_regex() -> Regex {
    Regex::new(r"\.(?:jpe?g|png|webp|gif|jfif)").expect("regex valida")
}

/// Aggiunge i possibili nomi di file che finiscono con un'estensione d'immagine. Siccome non si sa
/// dove inizi il nome (può contenere spazi, parentesi, apostrofi…), si aggiungono tutte le code
/// che partono dopo un carattere che non è una lettera o una cifra: qualche nome in più non fa
/// danni, uno in meno sì.
fn collect_names(text: &str, ext: &Regex, out: &mut HashSet<String>) {
    let lower = text.to_lowercase();
    let decoded = percent_decode_str(&lower).decode_utf8_lossy().replace('+', " ");
    for text in [lower.as_str(), decoded.as_str()] {
        for m in ext.find_iter(text) {
            let head = &text[..m.start()];
            let start = head.rfind(['/', '\\', '"', '\n', '\r', '\t', '<', '>']).map_or(0, |i| i + 1);
            let name = &text[start..m.end()];
            if name.len() > 300 {
                continue;
            }
            out.insert(name.to_string());
            for (i, c) in name.char_indices() {
                if !c.is_alphanumeric() && i + c.len_utf8() < m.start() - start {
                    out.insert(name[i + c.len_utf8()..].to_string());
                }
            }
        }
    }
}

fn base_name(path: &str) -> String {
    path.rsplit('/').next().unwrap_or(path).to_lowercase()
}

fn is_image(path: &str) -> bool {
    path.rsplit_once('.').is_some_and(|(_, ext)| thumbs::EXTENSIONS.contains(&ext.to_ascii_lowercase().as_str()))
}

/// Tutti i file sotto `root`: percorso relativo con `/`, percorso completo, dimensione e data.
fn walk(root: &Path) -> Result<Vec<(String, PathBuf, u64, Option<SystemTime>)>> {
    let mut out = Vec::new();
    let mut dirs = vec![root.to_path_buf()];
    while let Some(dir) = dirs.pop() {
        let entries = std::fs::read_dir(&dir).with_context(|| format!("cartella non letta: {}", dir.display()))?;
        for entry in entries {
            let entry = entry?;
            let kind = entry.file_type()?;
            let full = entry.path();
            if kind.is_dir() {
                dirs.push(full);
            } else if kind.is_file() {
                let Ok(rel) = full.strip_prefix(root) else { continue };
                let Some(rel) = rel.to_str() else { continue };
                let meta = entry.metadata()?;
                out.push((rel.replace('\\', "/"), full.clone(), meta.len(), meta.modified().ok()));
            }
        }
    }
    Ok(out)
}

/// Toglie le cartelle rimaste vuote (non la radice).
fn remove_empty_dirs(root: &Path) {
    fn visit(dir: &Path, is_root: bool) -> bool {
        let Ok(entries) = std::fs::read_dir(dir) else { return false };
        let mut empty = true;
        for entry in entries.flatten() {
            let path = entry.path();
            if !(path.is_dir() && visit(&path, false)) {
                empty = false;
            }
        }
        empty && !is_root && std::fs::remove_dir(dir).is_ok()
    }
    visit(root, true);
}

fn summary(title: &str, files: &[Found], list: bool) {
    let bytes: u64 = files.iter().map(|f| f.size).sum();
    println!("\n{title}: {} file, {}", files.len(), human(bytes));
    let mut folders: BTreeMap<&str, (usize, u64)> = BTreeMap::new();
    for file in files {
        let folder = file.path.split_once('/').map_or("(radice)", |(f, _)| f);
        let entry = folders.entry(folder).or_default();
        entry.0 += 1;
        entry.1 += file.size;
    }
    for (folder, (count, size)) in &folders {
        println!("  {folder:<24} {count:>7} file  {:>10}", human(*size));
    }
    let shown = if list { files.len() } else { files.len().min(15) };
    for file in &files[..shown] {
        println!("    {} ({})", file.path, human(file.size));
    }
    if shown < files.len() {
        println!("    … e altri {} (elenco completo con --elenco)", files.len() - shown);
    }
}

fn human(bytes: u64) -> String {
    let b = bytes as f64;
    if b >= 1024.0 * 1024.0 * 1024.0 {
        format!("{:.2} GB", b / 1024.0 / 1024.0 / 1024.0)
    } else if b >= 1024.0 * 1024.0 {
        format!("{:.1} MB", b / 1024.0 / 1024.0)
    } else {
        format!("{:.0} KB", b / 1024.0)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn names(text: &str) -> HashSet<String> {
        let mut out = HashSet::new();
        collect_names(text, &extension_regex(), &mut out);
        out
    }

    #[test]
    fn nomi_dai_testi() {
        let n = names("poster/2026/10/titolo-ab12cd.webp");
        assert!(n.contains("titolo-ab12cd.webp"));
        // Nome con spazi e parentesi dentro un URL codificato
        let n = names("https://api.example.com/media/Image%20(1).JPG?x=1");
        assert!(n.contains("image (1).jpg"));
        // Dentro un commento: anche il nome "attaccato" al testo
        let n = names("guarda [img]https://x/media/commenti/a.gif[/img] e foto.png");
        assert!(n.contains("a.gif"));
        assert!(n.contains("foto.png"));
        // Apostrofi
        let n = names("l'ordine-della-fenice.jpg");
        assert!(n.contains("l'ordine-della-fenice.jpg"));
        assert!(n.contains("ordine-della-fenice.jpg"));
        // JSON con un elenco di screenshot
        let n = names(r#"["screenshot/2026/11/a.webp","screenshot/2026/11/b.webp"]"#);
        assert!(n.contains("a.webp") && n.contains("b.webp"));
    }

    #[test]
    fn nomi_dei_file() {
        assert_eq!(base_name("poster/2026/10/A.WEBP"), "a.webp");
        assert_eq!(base_name("x.jpg"), "x.jpg");
        assert!(is_image("a/b.JPEG"));
        assert!(!is_image("a/b.mp4"));
    }
}
