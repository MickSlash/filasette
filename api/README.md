# Filasette API

Rust API (axum 0.8, sqlx 0.8, PostgreSQL, Redis) behind the Filasette web and mobile apps. Overview, setup and
credits are in the [main README](../README.md).

## Layout

| Path | What |
|---|---|
| `src/accounts/` | registration, token login (Django/DRF-compatible hashes and tokens), lockout, rate limits |
| `src/catalog/` | films, TV series and anime: lists, filters, search, detail pages, video links |
| `src/community/` | comments, favourites, lists, friends, badges, progress and "continue watching", recap, profiles |
| `src/admin/` | TMDB import, titles, seasons and episodes, ffmpeg thumbnails, users, statistics |
| `src/billing/` | Premium on PayPal Subscriptions (sandbox only): client, webhooks, sync job, `paypal-setup` |
| `migrations/` | versioned SQL migrations, applied at startup |
| `tests/` | end-to-end Python checks run against the running stack |

## Commands

```bash
cargo test                      # 64 unit and mock-PayPal tests
cargo clippy --all-targets
cargo run                       # needs DATABASE_URL and REDIS_URL (see ../.env.example)
cargo run -- create-staff <username> <email>   # password in STAFF_PASSWORD
cargo run -- paypal-setup                      # sandbox product and plans, once
cargo run -- pulisci-media [--elimina]         # report (or delete) media files no row points to
```

The PayPal billing HTTP contract is in [../docs/billing-api.md](../docs/billing-api.md).
