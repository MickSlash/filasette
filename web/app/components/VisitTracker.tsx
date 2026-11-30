import { useLocation } from "@remix-run/react";
import { useEffect } from "react";

/**
 * Conta una pagina vista a ogni cambio di pagina (statistiche dell'admin). Usa `sendBeacon`:
 * non rallenta la navigazione e non aspetta risposta. L'area admin non viene contata.
 */
export default function VisitTracker() {
  const { pathname } = useLocation();
  useEffect(() => {
    if (pathname.startsWith("/admin")) return;
    const body = JSON.stringify({ percorso: pathname });
    try {
      if (!navigator.sendBeacon?.("/api/visit", new Blob([body], { type: "application/json" }))) {
        fetch("/api/visit", { method: "POST", body, headers: { "Content-Type": "application/json" }, keepalive: true }).catch(() => {});
      }
    } catch {
      // statistiche facoltative: nessun errore per l'utente
    }
  }, [pathname]);
  return null;
}
