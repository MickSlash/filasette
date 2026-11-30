---
name: Filasette
description: Streaming italiano di film, serie TV e anime, in una sala buia dove si illuminano solo le locandine.
colors:
  ink: "#0a0a0b"
  ink-2: "#111113"
  ink-3: "#18181b"
  line: "rgba(255,255,255,0.08)"
  line-strong: "rgba(255,255,255,0.14)"
  screen-white: "#ffffff"
  primary: "#7b61ff"
  primary-soft: "#b3a6ff"
  rating-amber: "#fbbf24"
  watched-emerald: "#10b981"
  error-red: "#f87171"
typography:
  display:
    fontFamily: "Inter Tight, Inter, system-ui, sans-serif"
    fontSize: "clamp(2.5rem, 6vw, 4.75rem)"
    fontWeight: 600
    lineHeight: 1.02
    letterSpacing: "-0.035em"
  headline:
    fontFamily: "Inter Tight, Inter, system-ui, sans-serif"
    fontSize: "2rem"
    fontWeight: 600
    lineHeight: 1.25
    letterSpacing: "-0.02em"
  title:
    fontFamily: "Inter, system-ui, -apple-system, Segoe UI, sans-serif"
    fontSize: "15px"
    fontWeight: 500
    lineHeight: 1.375
  body:
    fontFamily: "Inter, system-ui, -apple-system, Segoe UI, sans-serif"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: 1.5
    fontFeature: "\"cv11\", \"ss01\", \"ss03\""
  label:
    fontFamily: "Inter, system-ui, -apple-system, Segoe UI, sans-serif"
    fontSize: "11px"
    fontWeight: 600
    lineHeight: 1.4
    letterSpacing: "0.16em"
rounded:
  sm: "6px"
  md: "8px"
  card: "10px"
  lg: "12px"
  xl: "16px"
  full: "9999px"
spacing:
  gutter-mobile: "20px"
  gutter-tablet: "32px"
  gutter-desktop: "48px"
  page-max: "1440px"
  bar-height: "64px"
components:
  button-primary:
    backgroundColor: "{colors.screen-white}"
    textColor: "{colors.ink}"
    rounded: "{rounded.lg}"
    height: "52px"
    padding: "0 24px"
  button-secondary:
    backgroundColor: "rgba(255,255,255,0.06)"
    textColor: "{colors.screen-white}"
    rounded: "{rounded.lg}"
    height: "52px"
    padding: "0 24px"
  input:
    backgroundColor: "rgba(255,255,255,0.03)"
    textColor: "{colors.screen-white}"
    rounded: "{rounded.lg}"
    height: "48px"
    padding: "0 16px"
  poster-card:
    backgroundColor: "{colors.ink-3}"
    rounded: "{rounded.card}"
  genre-chip:
    textColor: "rgba(255,255,255,0.7)"
    rounded: "{rounded.sm}"
    padding: "4px 10px"
  rating-badge:
    backgroundColor: "rgba(0,0,0,0.55)"
    textColor: "{colors.screen-white}"
    rounded: "{rounded.sm}"
    padding: "2px 6px"
  popover:
    backgroundColor: "{colors.ink-2}"
    rounded: "{rounded.xl}"
    padding: "6px"
  nav-bar:
    backgroundColor: "rgba(10,10,11,0.8)"
    height: "{spacing.bar-height}"
---

# Design System: Filasette

## Overview

**Creative North Star: "La sala buia"**

Filasette è una sala di cinema a luci spente. Il nero non è uno sfondo neutro: è il buio che
fa risaltare lo schermo. Tutto ciò che non è contenuto resta in penombra: linee sottili quasi
invisibili, testo in tre gradi di grigio, pannelli di vetro scuro. Si accendono solo le locandine,
i fotogrammi e il pulsante bianco per guardare, come la luce del proiettore sullo schermo.

Il sistema è cinematografico. Gli elementi sembrano sospesi sopra un fotogramma, con ombre profonde,
sfondi sfocati e velature che tengono leggibile il testo su qualsiasi immagine. La profondità viene
dalla luce: le card si sollevano nel buio, un riflesso le attraversa, le schede si aprono con lo
sfondo che emerge piano dall'oscurità. La densità è da catalogo: tante locandine, poche parole,
gerarchia affidata a dimensione e luminosità, non al colore.

Il viola del logo è una firma, non un colore d'interfaccia. Compare nel marchio, nella selezione
del testo e in rari segnali; le azioni parlano in bianco.

**Key Characteristics:**
- Neri quasi puri a tre livelli (ink, ink-2, ink-3) e linee bianche all'8%.
- Testo bianco a opacità decrescenti invece di grigi pieni.
- Azione principale bianca piena con testo nero; tutto il resto è vetro scuro.
- Immagini protagoniste: locandine 2:3, fotogrammi a tutta larghezza, loghi dei titoli al posto dei titoli scritti.
- Movimento lento e morbido in entrata (curva `0.22, 1, 0.36, 1`), sempre disattivato con riduzione del movimento.

## Colors

Una scala di neri quasi assoluti, il bianco come unica luce e un solo viola tenuto in disparte.

### Primary
- **Viola del Proiettore** (#7b61ff): il colore del marchio. Selezione del testo (al 35%),
  segnali rari, controlli dell'area admin. Mai come riempimento dell'azione principale per il pubblico.
- **Viola Soffuso** (#b3a6ff): variante chiara per testo viola su fondo nero, quando serve leggibilità.

### Neutral
- **Buio di Sala** (#0a0a0b): fondo della pagina, della barra in basso e di `html`.
- **Penombra** (#111113): pannelli, menu, finestra di ricerca, cassetto laterale.
- **Poltrona** (#18181b): fondo delle card mentre la locandina si carica.
- **Filo di Luce** (rgba(255,255,255,0.08)): bordi, separatori, contorno delle card.
- **Filo Acceso** (rgba(255,255,255,0.14)): bordi in evidenza e al passaggio del mouse.
- **Schermo** (#ffffff): testo principale e riempimento del pulsante principale. Il testo secondario
  usa lo stesso bianco a opacità ridotte: 85% titoli delle card, 65–70% testo di supporto,
  50–55% descrizioni e link secondari, 40–45% anni, occhielli e metadati, 30% segnaposto.

### Semantic
- **Ambra del Voto** (#fbbf24): solo la stella del voto.
- **Smeraldo del Visto** (#10b981): solo l'etichetta "Visto" e i segnali di completamento.
- **Rosso d'Errore** (#f87171): messaggi e bordi d'errore (sfumature 200–400 di rosso).

### Named Rules
**La Regola della Sala Buia.** Il fondo è sempre ink. Nessuna sezione usa un fondo chiaro o
colorato: la profondità si fa con ink-2 e ink-3, non con altri colori.

**La Regola della Firma.** Il viola è il marchio, non l'interfaccia. Le azioni per il pubblico sono
bianche. Se un pulsante viola compare fuori dall'admin, è un errore.

**La Regola dell'Opacità.** I grigi si ottengono come bianco a opacità ridotta sopra il nero,
mai con grigi pieni: così si fondono con fotogrammi e sfondi sfocati.

## Typography

**Display Font:** Inter Tight (con Inter, system-ui)
**Body Font:** Inter (con system-ui, -apple-system, Segoe UI), caratteri alternativi `cv11`, `ss01`, `ss03`

**Character:** Una coppia della stessa famiglia: Inter Tight, stretto e con spaziatura negativa,
dà ai titoli la compattezza di un titolo di testa; Inter tiene il resto silenzioso e leggibile.

### Hierarchy
- **Display** (600, clamp(2.5rem, 6vw, 4.75rem), 1.02): titolo del film nella scheda quando non
  c'è il logo; per titoli lunghi scende a clamp(2rem, 4.6vw, 3.4rem).
- **Headline** (600, 1.6rem su telefono / 2rem da tablet, interlinea stretta, -0.02em): titoli delle sezioni della homepage.
- **Title** (500, 14px su telefono / 15px, 1.375): nome del titolo sotto la locandina, una riga.
- **Body** (400, 15px, 1.5): trame, descrizioni, testo dei form; descrizioni lunghe entro 42rem.
- **Label** (600, 11px, 0.16em, MAIUSCOLO): occhielli sopra i titoli di sezione e intestazioni dei menu.
- **Meta** (400–600, 11–13px, cifre tabellari): voto, anno, durata, contatori.

### Named Rules
**La Regola dei Titoli di Testa.** I titoli in Inter Tight hanno sempre spaziatura negativa
(da -0.02em a -0.035em) e `text-wrap: balance`. Senza spaziatura negativa non sono titoli.

**La Regola delle Cifre.** Voti, anni e contatori usano cifre tabellari, così le colonne di card restano allineate.

## Layout

Pagine centrate fino a 1440px, con margini laterali di 20px su telefono, 32px da 640px e 48px da
1024px. Barra superiore fissa alta 64px, trasparente con sfumatura nera sopra gli sfondi e scura
sfocata dopo lo scorrimento. Su telefono c'è una barra delle schede fissa in basso (64px più l'area
sicura) e un cassetto laterale largo al massimo 320px; da 1024px la navigazione passa nella barra in alto.

Le schede dei titoli partono con il fotogramma a tutta larghezza (68–70vh su telefono, fino a 86vh
su desktop) e il contenuto che sale dal basso dentro una colonna di 46rem. Il catalogo è una griglia
di locandine 2:3 da 2 colonne su telefono fino a circa 6–7 su schermi grandi; le righe della
homepage scorrono in orizzontale senza barra di scorrimento.

Il sito è pensato prima per il telefono: aree sicure dell'iPhone rispettate in orizzontale e in basso,
bersagli tattili di almeno 40px, lungo tocco sulle card per segnare un titolo come visto.

## Elevation & Depth

La profondità è luce nel buio: le superfici a riposo sono piatte, separate da un filo di luce;
quando qualcosa si alza, l'ombra è nera, lunga e diffusa, come un oggetto sospeso davanti allo
schermo. Pannelli e barre sono vetro scuro (ink al 80–95% con sfocatura forte e saturazione al 150%).
Sopra le immagini si usano velature nere sfumate per tenere leggibili voto e testo.

### Shadow Vocabulary
- **Sollevamento della card** (`box-shadow: 0 28px 50px -28px rgba(0,0,0,1)`): locandina al passaggio del mouse, insieme a translateY(-4px).
- **Pannello sospeso** (`box-shadow: 0 24px 60px -20px rgba(0,0,0,0.9)`): menu dell'avatar e menu a comparsa.
- **Finestra in primo piano** (`box-shadow: 0 40px 120px -30px rgba(0,0,0,1)`): finestra di ricerca e finestre modali.
- **Filo superiore** (`box-shadow: 0 1px 0 rgba(255,255,255,0.04) inset`): luce sul bordo alto delle card.
- **Bagliore del Visto** (`box-shadow: 0 6px 18px -6px rgba(16,185,129,0.8)`): solo l'etichetta "Visto".

### Named Rules
**La Regola del Buio a Riposo.** A riposo niente ombre: solo il filo di luce. Le ombre arrivano
con lo stato (passaggio del mouse, apertura, primo piano).

## Shapes

Angoli morbidi ma non giocosi. Le locandine hanno 10px; pulsanti e campi 12px; pannelli, menu e
finestre 16px; etichette e generi 6px; avatar, pillole e pulsanti icona tondi. Bordi sempre da 1px
con il filo di luce, mai più spessi. Le immagini sono ritagliate dentro il proprio contenitore
(overflow nascosto), così il riflesso e l'ingrandimento restano dentro la card.

## Components

### Buttons
Cinematografici: l'azione principale è la luce dello schermo, il resto vetro scuro.
- **Shape:** angoli morbidi (12px), altezza 48px su telefono e 52px da tablet.
- **Primary:** bianco pieno (#ffffff) con testo ink, 600; icona Play piena a sinistra.
- **Hover / Focus:** il bianco scende al 90%; alla pressione si rimpicciolisce al 98%. Focus con
  anello bianco all'80% di 2px staccato di 2px dal fondo ink, uguale in tutto il sito.
- **Secondary:** vetro (bianco al 6%, sfocatura) con bordo bianco al 15%, testo bianco 600; al passaggio bordo al 25% e fondo al 12%.
- **Icon:** quadrati da 36–40px, tondi o a 8px, testo bianco al 60–80%, fondo bianco al 10% al passaggio.

### Chips
- **Generi:** bordo bianco al 15%, testo al 70%, 12–13px, angoli 6px, fondo trasparente sfocato; al passaggio bordo al 30% e testo bianco.
- **Voto:** pillola nera al 55% sfocata con anello bianco al 10%, stella ambra, cifre tabellari 11px.
- **Visto:** pillola smeraldo piena con spunta, compare con un piccolo rimbalzo a molla.

### Cards / Containers
- **Corner Style:** 10px per le locandine, 16px per i pannelli.
- **Background:** ink-3 sotto la locandina; ink-2 per i pannelli.
- **Shadow Strategy:** vedi Elevation & Depth; a riposo solo filo di luce.
- **Border:** anello di 1px con il filo di luce, che diventa bianco al 20% al passaggio.
- **Internal Padding:** le locandine non hanno padding; titolo e anno stanno sotto, fuori dall'immagine.

### Inputs / Fields
- **Style:** alti 48px, angoli 12px, bordo bianco al 10%, fondo bianco al 3%, testo 15px, segnaposto al 30%.
- **Focus:** bordo bianco al 40%, fondo al 5% e alone bianco al 6% di 4px; nessun colore.
- **Error:** bordo rosso al 60% e messaggio rosso sotto il campo.

### Navigation
- **Barra superiore:** 64px, logo (icona più scritta in SVG), sezioni in Inter 14px 500 al 60% e
  bianche se attive, con un filo bianco sotto la voce attiva che scorre con una molla. Ricerca come
  campo con scorciatoia Ctrl K da tablet, solo icona su telefono.
- **Barra in basso (telefono):** vetro ink al 90% con filo superiore, icone da 22px che si
  ispessiscono quando la scheda è attiva; il catalogo si apre in un pannello sospeso sopra la barra.
- **Cassetto laterale:** ink-2, occhielli in maiuscolo per i gruppi, voci da 14px con fondo bianco al 6% al passaggio.

### Poster Card (firma)
La card con locandina 2:3 è l'oggetto più importante del sito. Al passaggio del mouse si alza di 4px,
la locandina si ingrandisce al 103% e si schiarisce, e un **riflesso di luce** obliquo la attraversa
da sinistra a destra in 0.7s. Dopo una breve attesa compare l'anteprima con trama, generi e trailer.
In alto una velatura nera tiene leggibili voto e bandiera della lingua. Su telefono un lungo tocco
copre la card con un velo e un anello che si riempie per segnarla come vista. Le card entrano in
sequenza (35ms l'una dall'altra, al massimo 600ms).

### Commenti della community (firma)
I commenti della homepage scorrono in righe orizzontali continue, in direzioni alternate (la lista
è ripetuta tre volte e scorre di un terzo).

## Do's and Don'ts

### Do:
- **Do** usare ink (#0a0a0b) come fondo di ogni pagina e ink-2 / ink-3 per i livelli sopra.
- **Do** fare l'azione principale bianca piena con testo ink, e tutto il resto in vetro scuro con filo di luce.
- **Do** usare il bianco a opacità ridotte per la gerarchia del testo (85 / 65 / 50 / 40 / 30%).
- **Do** mettere una velatura nera sfumata sotto ogni testo o etichetta che sta sopra un'immagine.
- **Do** conservare il riflesso sulle card, i commenti che scorrono e i trailer al passaggio del mouse in ogni modifica.
- **Do** usare lo stesso anello di focus (bianco all'80%, 2px, staccato di 2px) su ogni elemento interattivo.
- **Do** disattivare ogni animazione con la preferenza di riduzione del movimento.
- **Do** progettare prima per il telefono: barra in basso, aree sicure, bersagli tattili di almeno 40px.

### Don't:
- **Don't** usare il viola per pulsanti, link o stati attivi rivolti al pubblico: è riservato al marchio e all'admin.
- **Don't** usare fondi chiari o sezioni colorate: la sala resta buia.
- **Don't** usare grigi pieni per il testo: si perdono sopra i fotogrammi.
- **Don't** mettere ombre sulle superfici a riposo o bordi più spessi di 1px.
- **Don't** scrivere titoli in Inter Tight senza spaziatura negativa.
- **Don't** usare ambra e smeraldo per altro che voto e "Visto".
