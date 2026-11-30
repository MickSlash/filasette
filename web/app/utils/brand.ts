/** Nome del sito: è l'unico posto da toccare per cambiarlo nei testi generati dal codice. */
export const SITE_NAME = "Filasette";

/**
 * Origine pubblica del sito (es. il modulo dei contatti), senza "/" finale.
 * Si imposta con `VITE_SITE_ORIGIN` nel .env e vale dalla build successiva.
 */
export const SITE_ORIGIN = (import.meta.env.VITE_SITE_ORIGIN || "http://localhost:3000").replace(/\/+$/, "");
