import {
  capturePremiumLink,
  isPremiumCheckoutActive,
  isPremiumLink,
  premiumLinkToRoute,
} from "../services/premium-checkout";

// Link di sistema in arrivo (deep link "filasette://...") prima che Expo Router li apra.
// I ritorni di PayPal ("filasette://premium/conferma?subscription_id=..." e
// "filasette://premium?annullato=1") non hanno una pagina propria:
// - durante il checkout avviato dalla schermata Abbonamento (Android li consegna anche qui, oltre
//   che alla sessione di WebBrowser) si scartano, perché la schermata li ha già gestiti;
// - altrimenti (app aperta dal sistema con il link) diventano /abbonamento?subscription_id=...
//   o /abbonamento?annullato=1, e la schermata Abbonamento conferma o avvisa.
export function redirectSystemPath({ path, initial }: { path: string; initial: boolean }): string {
  try {
    if (isPremiumLink(path)) {
      if (!initial && isPremiumCheckoutActive()) {
        capturePremiumLink(path);
        // stringa vuota: nessuna navigazione
        return "";
      }
      return premiumLinkToRoute(path);
    }
  } catch {
    // un errore qui bloccherebbe l'apertura del link: si lascia proseguire
  }
  return path;
}
