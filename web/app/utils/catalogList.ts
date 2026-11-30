import type { ShouldRevalidateFunction } from "@remix-run/react";

/**
 * Liste del catalogo (film, anime, serie TV): dopo un'azione (preferiti, «da guardare», visti,
 * commenti…) non si ricaricano. I loro dati non dipendono dall'utente, e ricaricarle riporterebbe
 * lo scroll infinito alla prima pagina (da 100 titoli a 20). Cambi di indirizzo e link ricaricano
 * come sempre.
 */
export const keepCatalogList: ShouldRevalidateFunction = ({ formMethod, defaultShouldRevalidate }) => {
  if (formMethod && formMethod.toUpperCase() !== "GET") return false;
  return defaultShouldRevalidate;
};
