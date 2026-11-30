// Ritorno dal checkout PayPal (Sandbox) verso l'app.
//
// L'API costruisce questi indirizzi con `ritorno: "app"` (docs/billing-api.md):
//   approvato  -> filasette://premium/conferma?subscription_id=I-...&ba_token=...&token=...
//   annullato  -> filasette://premium?annullato=1
//
// La schermata Abbonamento apre PayPal con WebBrowser.openAuthSessionAsync e legge da sola il
// risultato. Su Android, però, il ritorno arriva all'app anche come deep link: mentre il checkout
// è in corso (e per qualche secondo dopo) app/+native-intent.tsx lo scarta e lo lascia qui, così
// la conferma avviene una volta sola. Se invece il sistema apre l'app direttamente con il link
// (checkout interrotto, app chiusa nel frattempo), app/+native-intent.tsx lo trasforma in
// /abbonamento?subscription_id=... (o ?annullato=1) e la schermata Abbonamento lo conferma.

export const PREMIUM_RETURN_URL = "filasette://premium/conferma";

const PREMIUM_LINK = /^filasette:\/\/premium(?:[/?#]|$)/i;
const CONFIRM_LINK = /^filasette:\/\/premium\/conferma\/?(?:[?#]|$)/i;
// Il deep link di Android può arrivare poco dopo la chiusura della sessione
const GRACE_MS = 5000;

let pending = false;
let endedAt = 0;
let capturedUrl: string | null = null;

export const isPremiumLink = (url: string) => PREMIUM_LINK.test(url);

export interface PremiumReturn {
  subscriptionId: string | null;
  annullato: boolean;
}

// URLSearchParams di React Native non implementa get(): si leggono i parametri a mano
const readQuery = (url: string) => {
  const params: Record<string, string> = {};
  const query = url.split("#")[0].split("?")[1] ?? "";
  for (const part of query.split("&")) {
    if (!part) continue;
    const [key, ...rest] = part.split("=");
    try {
      params[decodeURIComponent(key)] = decodeURIComponent(rest.join("=").replace(/\+/g, " "));
    } catch {
      // parametro malformato: ignorato
    }
  }
  return params;
};

export const parsePremiumReturn = (url: string): PremiumReturn => {
  const params = readQuery(url);
  const subscriptionId = CONFIRM_LINK.test(url) ? params.subscription_id?.trim() || null : null;
  return { subscriptionId, annullato: params.annullato === "1" };
};

// Pagina dell'app per un link "filasette://premium/...": la schermata Abbonamento, che con
// `subscription_id` conferma l'abbonamento e con `annullato=1` mostra l'avviso di annullamento
export const premiumLinkToRoute = (url: string) => {
  const { subscriptionId, annullato } = parsePremiumReturn(url);
  if (subscriptionId) return `/abbonamento?subscription_id=${encodeURIComponent(subscriptionId)}`;
  return annullato ? "/abbonamento?annullato=1" : "/abbonamento";
};

export const beginPremiumCheckout = () => {
  pending = true;
  capturedUrl = null;
};

export const endPremiumCheckout = () => {
  pending = false;
  endedAt = Date.now();
};

// Il checkout gestito dalla schermata Abbonamento è in corso (o appena terminato)?
export const isPremiumCheckoutActive = () => pending || Date.now() - endedAt < GRACE_MS;

// Usata da app/+native-intent.tsx: conserva il link arrivato durante il checkout
export const capturePremiumLink = (url: string) => {
  capturedUrl = url;
};

// Restituisce (una volta sola) il link arrivato durante il checkout
export const takeCapturedPremiumLink = () => {
  const url = capturedUrl;
  capturedUrl = null;
  return url;
};
