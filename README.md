<p align="center">
  <img src="docs/brand/filasette-logo.png" alt="Filasette" width="520">
</p>

<p align="center">
  A film, TV and anime catalogue with a community, a video player and Premium subscriptions —<br>
  one Rust API serving a Remix web app and an Expo mobile app.
</p>

<p align="center">
  <a href="README.it.md">Italiano</a> ·
  <a href="#quick-start">Quick start</a> ·
  <a href="#architecture">Architecture</a> ·
  <a href="#testing">Testing</a> ·
  <a href="NOTICE.md">Data and media credits</a>
</p>

![Filasette home page](docs/media/home.jpg)

## What it is

Filasette is the public demo edition of a personal media platform I have been building since 2020. It started as
a Django site and was rewritten in 2026 as a Rust API with a server-rendered web app and a React Native app, all
three talking to the same API.

This edition runs entirely on your machine with Docker Compose. The catalogue is filled from
[TMDB](https://www.themoviedb.org) by a seed script, the only playable videos are two Blender open movies released
under CC BY, and Premium payments run in **PayPal Sandbox** mode, so no real money can move.

## Features

| Area | What works |
|---|---|
| Catalogue | Films, TV series and anime with genres, filters, sorting and search; detail pages with trailer, images, seasons and episodes |
| Player | HLS playback with resume position (hls.js on the web, react-native-video on mobile, a native Swift AirPlay module on iOS) |
| Accounts | Sign-up and login with token auth, a login lockout after repeated failures and Redis-based rate limits |
| Community | Comments with images, favourites, watch later, watched, public lists, friends, badges, "continue watching", a yearly recap |
| Profiles | Avatar, cover and page background (converted to WebP by the API); Premium adds themes and an animated video background |
| Admin | TMDB search and import with server-side image download, seasons and episodes, episode thumbnails cut from the video with ffmpeg, users, live statistics |
| Premium | PayPal Subscriptions (monthly and yearly) with approval flow on web and mobile, suspend / reactivate / cancel, verified webhooks, a background sync job |

| | |
|---|---|
| ![Title page](docs/media/detail.jpg) | ![Player](docs/media/watch.jpg) |
| ![Public profile](docs/media/profile.jpg) | ![Premium page](docs/media/premium.jpg) |

## Tech stack

| Part | Technologies |
|---|---|
| API (`api/`) | Rust 1.86, axum 0.8, tokio, sqlx 0.8 (PostgreSQL), Redis, reqwest (rustls), image/WebP, ffmpeg |
| Web (`web/`) | Remix 2 (SSR / backend-for-frontend), React 18, TypeScript, Tailwind CSS, hls.js |
| Mobile (`mobile/`) | Expo SDK 53, React Native 0.79, Expo Router, TanStack Query, react-native-video, a Swift AirPlay module |
| Data | PostgreSQL 16 with versioned migrations (a few community tables are still created at startup), Redis 7, a media volume for images |
| Tooling | Docker Compose, GitHub Actions (build, tests, clippy, typecheck, secret scan), Python seed and integration scripts |

## Architecture

```mermaid
flowchart LR
  W["Web app<br/>Remix SSR · React"] -- REST /api --> A
  M["Mobile app<br/>Expo · React Native"] -- REST /api --> A
  A["API<br/>Rust · axum · sqlx"] --> P[("PostgreSQL 16")]
  A --> R[("Redis 7<br/>tokens · cache · rate limits")]
  A --> F[("Media volume<br/>WebP images")]
  A -. "admin import" .-> T["TMDB API"]
  A -. "subscriptions · webhooks" .-> PP["PayPal Sandbox"]
  W -. "HLS player" .-> S["Public test streams<br/>CC BY open movies"]
  M -. "HLS player" .-> S
```

- **One API, two clients.** The web app renders on the server and calls the API from its loaders and actions; the
  mobile app calls the same endpoints directly. The HTTP contract of the billing module is written down in
  [docs/billing-api.md](docs/billing-api.md).
- **API structure.** Modules for `accounts`, `catalog`, `community`, `admin`, `billing`, `metrics` and image
  thumbnails. Typed errors are returned as JSON, mostly `{"detail": ...}` (validation errors list the fields); handlers
  ask for a user or a staff member through axum extractors.
- **Performance.** Catalogue pages use a fixed number of queries (`= ANY($1)` instead of N+1), serialised JSON is
  cached in Redis for anonymous visitors, card images are resized to WebP on demand and cached on disk.
- **Payments.** OAuth2 client-credentials token cached until expiry, webhook signatures verified with PayPal, each
  event recorded by id and the subscription state always read back from PayPal (so a repeated delivery has no
  double effect), retries only on safe calls, and a hard guard that keeps billing off unless the
  mode is `sandbox`.

## Quick start

Requirements: Docker with Compose, a free [TMDB API read access token](https://www.themoviedb.org/settings/api),
Python 3 for the seed. PayPal Sandbox credentials are optional.

```bash
git clone https://github.com/MickSlash/filasette.git
cd filasette
cp .env.example .env          # paste your TMDB token; PayPal sandbox keys are optional
docker compose up -d --build  # web on http://localhost:3000, API on http://localhost:8080/api

# staff user, then the demo catalogue (about 2 minutes)
docker compose exec -e STAFF_PASSWORD=filasette-demo api filasette create-staff demo-admin demo-admin@example.com
python scripts/seed_demo.py

# optional: create the Premium product and plans in your PayPal sandbox
docker compose exec api filasette paypal-setup
```

The seed imports 20 films (8 of them Blender open movies), 6 TV series and 6 anime with their first season, then
creates two demo users with comments, lists, friends and profile images. Running it again changes nothing.

Demo logins (local only): `demo-admin`, `giulia`, `marco`, password `filasette-demo`.

Stop with `docker compose stop`; wipe the data with `docker compose down -v`.

## Configuration

Everything is read from `.env` next to `docker-compose.yml` (see [.env.example](.env.example)).

| Variable | Needed for |
|---|---|
| `TMDB_API_TOKEN` | importing titles (admin and seed) |
| `STAFF_PASSWORD` | `create-staff` and the seed script (local demo value: `filasette-demo`) |
| `PAYPAL_MODE`, `PAYPAL_CLIENT_ID`, `PAYPAL_CLIENT_SECRET` | Premium; the mode must be `sandbox` |
| `PAYPAL_WEBHOOK_ID` | webhooks (they need a public HTTPS URL) |
| `SESSION_SECRET` | web session cookies (a development value is used by Compose) |

Running the parts outside Docker: start only the databases with `docker compose up -d postgres redis`, then
`cargo run` in `api/` (with `DATABASE_URL` and `REDIS_URL` from `.env.example`), `npm run dev` in `web/`
(see `web/.env.example`) and `npx expo start` in `mobile/` (see `mobile/.env.example`).

## Using the demo

- Browse `/film`, `/serietv`, `/anime`; Big Buck Bunny and Tears of Steel can be played.
- Log in as `giulia` or `marco` to comment, add favourites, build lists and edit the profile.
- `/admin` (as `demo-admin`) imports more titles from TMDB.
- `/premium` starts a sandbox subscription: PayPal asks you to log in with a **sandbox personal account**
  (developer.paypal.com → Testing Tools → Sandbox Accounts) and sends you back to the site.

## Testing

| Check | Command | Result on 30/11/2026 |
|---|---|---|
| API unit and PayPal-mock tests | `cd api && cargo test` | 64 passed |
| API lint | `cd api && cargo clippy --all-targets` | 13 warnings, all in code carried over from the private Rust API this edition comes from |
| End-to-end API checks | `python api/tests/integration_check.py` | all passed |
| Community checks | `python api/tests/community_check.py` | 52 passed |
| Web | `cd web && npm run typecheck && npm run build` | pass |
| Mobile | `cd mobile && npx tsc --noEmit` | 0 errors |

The two Python scripts run against the stack and the demo catalogue, create their own test data and delete it at
the end. They read `STAFF_PASSWORD` and `DATABASE_URL` from `.env`
(`DATABASE_URL=postgres://filasette:filasette@localhost:5432/filasette`).

The PayPal flow was also checked by hand: a subscription created from `/premium` was approved with a sandbox buyer
account and became `ACTIVE` in the API.

## Project status

Working demo that runs locally. It is not deployed, payments are sandbox only, and the mobile app has been
type-checked and bundled but not yet run on a device in this edition.

## Known limitations

- Webhooks need a public HTTPS address; locally, subscription status is kept current by the confirmation step and a
  sync job every 15 minutes.
- The web app has no automated UI tests yet; CI covers typecheck, build and a dependency audit.
- Remix 2 still pulls react-router 6 advisories that only a React Router 7 migration removes.
- The web session cookie is `Secure`, so logging in over plain HTTP only works on `localhost`.
- The TMDB logo is not included yet; the attribution sentence is on the credits page and in the footer.
- Deleting a user does not cancel their PayPal subscription.
- Login tokens do not expire and are not revoked when the password changes; the login lockout counts failures per
  username, so it can be triggered by anyone, and sign-up has no rate limit.
- List pages include every comment of each title, with no limit.

## Roadmap

- Deploy a public demo with HTTPS and live sandbox webhooks.
- Run the mobile app on devices, move to a newer Expo SDK and publish a development build.
- Migrate the web app to React Router 7 and add Playwright tests.
- Small API additions requested by the mobile app (public genre list, removing items from "continue watching").

## How it was built

The original platform (2021–2024) was written by hand in Django, including the PayPal subscription integration
that the billing module ports to Rust. The 2026 rewrite — the Rust API, the Remix app updates, the mobile changes
and this public edition — was developed with AI coding agents (Claude) under my direction: I set the
requirements and the architecture, reviewed the changes and tested the result. Commits written that way carry a
`Co-Authored-By` trailer.

## Licence and credits

Code: [MIT](LICENSE). Film data comes from TMDB — **this product uses the TMDB API but is not endorsed or certified
by TMDB.** Videos and demo images come from Blender open movies under CC BY. Details in [NOTICE.md](NOTICE.md).
