<p align="center">
  <img src="docs/brand/filasette-logo.png" alt="Filasette" width="520">
</p>

<p align="center">
  Catalogo di film, serie TV e anime con community, player video e abbonamenti Premium:<br>
  un'unica API in Rust per un'app web Remix e un'app mobile Expo.
</p>

<p align="center">
  <a href="README.md">English</a> ·
  <a href="#avvio-rapido">Avvio rapido</a> ·
  <a href="#architettura">Architettura</a> ·
  <a href="#test">Test</a> ·
  <a href="NOTICE.md">Crediti di dati e media</a>
</p>

![Home di Filasette](docs/media/home.jpg)

## Che cos'è

Filasette è l'edizione dimostrativa pubblica di una piattaforma media personale che sviluppo dal 2020. È nata come
sito Django ed è stata riscritta nel 2026 come API in Rust, con un'app web renderizzata lato server e un'app
React Native, tutte e tre collegate alla stessa API.

Questa edizione gira interamente sul tuo computer con Docker Compose. Il catalogo viene riempito da
[TMDB](https://www.themoviedb.org) con uno script di seed, gli unici video riproducibili sono due film open source
della Blender Foundation con licenza CC BY, e i pagamenti Premium funzionano in modalità **PayPal Sandbox**: non si
muove denaro reale.

## Funzionalità

| Area | Cosa funziona |
|---|---|
| Catalogo | Film, serie TV e anime con generi, filtri, ordinamento e ricerca; schede con trailer, immagini, stagioni ed episodi |
| Player | Riproduzione HLS con ripresa dal punto lasciato (hls.js sul web, react-native-video su mobile, modulo AirPlay nativo in Swift su iOS) |
| Account | Registrazione e accesso con token, blocco dopo troppi tentativi falliti, limiti di frequenza su Redis |
| Community | Commenti con immagini, preferiti, da guardare, visti, liste pubbliche, amici, badge, "continua a guardare", riepilogo annuale |
| Profili | Avatar, copertina e sfondo (convertiti in WebP dall'API); il Premium aggiunge temi e uno sfondo video animato |
| Amministrazione | Ricerca e importazione da TMDB con download delle immagini lato server, stagioni ed episodi, miniature degli episodi estratte dal video con ffmpeg, utenti, statistiche in tempo reale |
| Premium | Abbonamenti PayPal (mensile e annuale) con approvazione da web e app, sospensione / riattivazione / annullamento, webhook verificati, sincronizzazione in background |

| | |
|---|---|
| ![Scheda di un titolo](docs/media/detail.jpg) | ![Player](docs/media/watch.jpg) |
| ![Profilo pubblico](docs/media/profile.jpg) | ![Pagina Premium](docs/media/premium.jpg) |

## Tecnologie

| Parte | Tecnologie |
|---|---|
| API (`api/`) | Rust 1.86, axum 0.8, tokio, sqlx 0.8 (PostgreSQL), Redis, reqwest (rustls), image/WebP, ffmpeg |
| Web (`web/`) | Remix 2 (SSR / backend-for-frontend), React 18, TypeScript, Tailwind CSS, hls.js |
| Mobile (`mobile/`) | Expo SDK 53, React Native 0.79, Expo Router, TanStack Query, react-native-video, modulo AirPlay in Swift |
| Dati | PostgreSQL 16 con migrazioni versionate (alcune tabelle della community sono ancora create all'avvio), Redis 7, volume per le immagini |
| Strumenti | Docker Compose, GitHub Actions (build, test, clippy, controllo dei tipi, scansione dei segreti), script Python di seed e di integrazione |

## Architettura

```mermaid
flowchart LR
  W["App web<br/>Remix SSR · React"] -- REST /api --> A
  M["App mobile<br/>Expo · React Native"] -- REST /api --> A
  A["API<br/>Rust · axum · sqlx"] --> P[("PostgreSQL 16")]
  A --> R[("Redis 7<br/>token · cache · limiti")]
  A --> F[("Volume media<br/>immagini WebP")]
  A -. "importazione admin" .-> T["API TMDB"]
  A -. "abbonamenti · webhook" .-> PP["PayPal Sandbox"]
  W -. "player HLS" .-> S["Stream di prova pubblici<br/>film open source CC BY"]
  M -. "player HLS" .-> S
```

- **Un'API, due client.** L'app web renderizza sul server e chiama l'API dai suoi loader e action; l'app mobile
  chiama direttamente gli stessi endpoint. Il contratto HTTP del modulo di pagamento è in
  [docs/billing-api.md](docs/billing-api.md).
- **Struttura dell'API.** Moduli `accounts`, `catalog`, `community`, `admin`, `billing`, `metrics` e miniature
  delle immagini. Gli errori tipizzati escono in JSON, quasi sempre come `{"detail": ...}` (quelli di validazione elencano i campi); gli handler
  chiedono un utente o un membro dello staff tramite gli extractor di axum.
- **Prestazioni.** Le pagine del catalogo usano un numero fisso di query (`= ANY($1)` invece di N+1), il JSON
  serializzato è in cache su Redis per i visitatori anonimi, le immagini delle card vengono ridimensionate in WebP su richiesta e salvate
  su disco.
- **Pagamenti.** Token OAuth2 client-credentials tenuto in cache fino alla scadenza, firme dei webhook verificate
  con PayPal, ogni evento registrato per id e stato dell'abbonamento sempre riletto da PayPal (così una consegna
  ripetuta non ha effetti doppi), nuovi tentativi solo sulle chiamate sicure, e un blocco che
  lascia i pagamenti spenti se la modalità non è `sandbox`.

## Avvio rapido

Servono Docker con Compose, un [token di lettura TMDB](https://www.themoviedb.org/settings/api) (gratuito) e
Python 3 per il seed. Le credenziali PayPal Sandbox sono facoltative.

```bash
git clone https://github.com/MickSlash/filasette.git
cd filasette
cp .env.example .env          # incolla il token TMDB; le chiavi PayPal sandbox sono facoltative
docker compose up -d --build  # sito su http://localhost:3000, API su http://localhost:8080/api

# utente staff, poi il catalogo demo (circa 2 minuti)
docker compose exec -e STAFF_PASSWORD=filasette-demo api filasette create-staff demo-admin demo-admin@example.com
python scripts/seed_demo.py

# facoltativo: crea prodotto e piani Premium nella tua sandbox PayPal
docker compose exec api filasette paypal-setup
```

Il seed importa 20 film (8 sono film open source Blender), 6 serie TV e 6 anime con la prima stagione, poi crea
due utenti demo con commenti, liste, amicizie e immagini del profilo. Rilanciarlo non cambia nulla.

Accessi demo (solo in locale): `demo-admin`, `giulia`, `marco`, password `filasette-demo`.

Per fermare: `docker compose stop`; per cancellare i dati: `docker compose down -v`.

## Configurazione

Tutto si legge da `.env`, accanto a `docker-compose.yml` (vedi [.env.example](.env.example)).

| Variabile | Serve per |
|---|---|
| `TMDB_API_TOKEN` | importare i titoli (admin e seed) |
| `STAFF_PASSWORD` | `create-staff` e lo script di seed (valore demo locale: `filasette-demo`) |
| `PAYPAL_MODE`, `PAYPAL_CLIENT_ID`, `PAYPAL_CLIENT_SECRET` | il Premium; la modalità deve essere `sandbox` |
| `PAYPAL_WEBHOOK_ID` | i webhook (serve un indirizzo HTTPS pubblico) |
| `SESSION_SECRET` | i cookie di sessione del sito (con Compose si usa un valore di sviluppo) |

Per avviare le parti fuori da Docker: avvia solo i database con `docker compose up -d postgres redis`, poi
`cargo run` in `api/` (con `DATABASE_URL` e `REDIS_URL` di `.env.example`), `npm run dev` in `web/`
(vedi `web/.env.example`) e `npx expo start` in `mobile/` (vedi `mobile/.env.example`).

## Usare la demo

- Sfoglia `/film`, `/serietv`, `/anime`; Big Buck Bunny e Tears of Steel si possono guardare.
- Accedi come `giulia` o `marco` per commentare, aggiungere preferiti, creare liste e modificare il profilo.
- `/admin` (come `demo-admin`) importa altri titoli da TMDB.
- `/premium` avvia un abbonamento sandbox: PayPal chiede di accedere con un **account personale di prova**
  (developer.paypal.com → Testing Tools → Sandbox Accounts) e ti riporta sul sito.

## Test

| Controllo | Comando | Risultato al 30/11/2026 |
|---|---|---|
| Test unitari dell'API e con PayPal simulato | `cd api && cargo test` | 64 superati |
| Lint dell'API | `cd api && cargo clippy --all-targets` | 13 avvisi, tutti nel codice ripreso dall'API Rust privata da cui nasce questa edizione |
| Verifiche end-to-end dell'API | `python api/tests/integration_check.py` | tutte superate |
| Verifiche della community | `python api/tests/community_check.py` | 52 superate |
| Web | `cd web && npm run typecheck && npm run build` | ok |
| Mobile | `cd mobile && npx tsc --noEmit` | 0 errori |

I due script Python girano contro lo stack e il catalogo demo, creano i propri dati di prova e li cancellano alla
fine. Leggono `STAFF_PASSWORD` e `DATABASE_URL` da `.env`
(`DATABASE_URL=postgres://filasette:filasette@localhost:5432/filasette`).

Il flusso PayPal è stato provato anche a mano: un abbonamento creato da `/premium` è stato approvato con un account
compratore della sandbox ed è diventato `ACTIVE` nell'API.

## Stato del progetto

Demo funzionante che gira in locale. Non è pubblicata online, i pagamenti sono solo sandbox, e in questa edizione
l'app mobile è stata verificata (tipi e bundle) ma non ancora avviata su un dispositivo.

## Limiti noti

- I webhook richiedono un indirizzo HTTPS pubblico; in locale lo stato dell'abbonamento si aggiorna con la
  conferma e con una sincronizzazione ogni 15 minuti.
- L'app web non ha ancora test automatici dell'interfaccia; la CI copre controllo dei tipi, build e audit delle
  dipendenze.
- Remix 2 porta ancora avvisi su react-router 6 che si eliminano solo passando a React Router 7.
- Il cookie di sessione del sito è `Secure`: l'accesso via HTTP semplice funziona solo su `localhost`.
- Il logo TMDB non è ancora incluso; la frase di attribuzione è nella pagina dei crediti e nel footer.
- Eliminare un utente non annulla il suo abbonamento PayPal.
- I token di accesso non scadono e non vengono revocati quando cambia la password; il blocco del login conta i
  tentativi per username, quindi chiunque può attivarlo, e la registrazione non ha limiti di frequenza.
- Le pagine elenco includono tutti i commenti di ogni titolo, senza limite.

## Prossimi passi

- Pubblicare una demo online con HTTPS e webhook sandbox attivi.
- Avviare l'app mobile su dispositivi, passare a un SDK Expo più recente e pubblicare una build di sviluppo.
- Migrare l'app web a React Router 7 e aggiungere test Playwright.
- Piccole aggiunte all'API richieste dall'app mobile (elenco pubblico dei generi, rimozione da "continua a guardare").

## Come è stato sviluppato

La piattaforma originale (2021–2024) è stata scritta a mano in Django, compresa l'integrazione degli abbonamenti
PayPal che il modulo di pagamento porta in Rust. La riscrittura del 2026 — l'API Rust, gli aggiornamenti dell'app
Remix, le modifiche all'app mobile e questa edizione pubblica — è stata sviluppata con agenti di programmazione IA
(Claude) sotto la mia direzione: ho definito requisiti e architettura, rivisto le modifiche e provato il
risultato. I commit nati così hanno il trailer `Co-Authored-By`.

## Licenza e crediti

Codice: [MIT](LICENSE). I dati dei film vengono da TMDB — **this product uses the TMDB API but is not endorsed or
certified by TMDB.** Video e immagini demo vengono da film open source Blender con licenza CC BY. Dettagli in
[NOTICE.md](NOTICE.md).
