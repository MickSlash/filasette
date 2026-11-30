/**
 * Indirizzo pubblico del sito (senza "/" finale): `SITE_URL` se impostato, altrimenti quello della
 * richiesta. Dietro nginx conviene impostarlo, perché la richiesta arriva in http su localhost.
 */
export function siteOrigin(request: Request): string {
  const fromEnv = process.env.SITE_URL?.trim();
  return (fromEnv || new URL(request.url).origin).replace(/\/+$/, "");
}
