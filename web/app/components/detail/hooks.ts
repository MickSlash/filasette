import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { useRouteLoaderData } from "@remix-run/react";
import type { User } from "~/types/types";

type RootUser = Partial<User> & { token?: string };

/**
 * Utente dal loader di root: disponibile già in SSR, quindi lo stato non cambia
 * dopo l'hydration (a differenza dello store Zustand).
 */
export function useRootUser() {
  const data = useRouteLoaderData("root") as { user?: RootUser & { is_staff?: boolean } } | undefined;
  const user = data?.user;
  return {
    user,
    isLogged: Boolean(user?.user),
    isStaff: Boolean(user?.is_staff),
    // Premium sblocca solo vantaggi del profilo (sfondo video, temi, badge): i video li guardano tutti
    isPremium: Boolean(user?.premium),
  };
}

export type EpisodeView = "auto" | "list" | "grid";

interface DetailPrefs {
  spoilerGuard: boolean;
  view: EpisodeView;
}

const PREFS_KEY = "lc-detail-prefs";
const DEFAULT_PREFS: DetailPrefs = { spoilerGuard: true, view: "auto" };

/**
 * Preferenze locali della pagina di dettaglio. Il primo render usa sempre i default
 * (uguali in SSR e client), le preferenze salvate vengono applicate dopo il mount.
 */
export function useDetailPrefs() {
  const [prefs, setPrefs] = useState<DetailPrefs>(DEFAULT_PREFS);

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(PREFS_KEY) || "null");
      if (saved && typeof saved === "object") {
        setPrefs({
          spoilerGuard: typeof saved.spoilerGuard === "boolean" ? saved.spoilerGuard : DEFAULT_PREFS.spoilerGuard,
          view: ["auto", "list", "grid"].includes(saved.view) ? saved.view : DEFAULT_PREFS.view,
        });
      }
    } catch {
      // localStorage non disponibile: restano i default
    }
  }, []);

  const update = useCallback((patch: Partial<DetailPrefs>) => {
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      try {
        localStorage.setItem(PREFS_KEY, JSON.stringify(next));
      } catch {
        // ignorato
      }
      return next;
    });
  }, []);

  return [prefs, update] as const;
}

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])';

/**
 * Comportamento standard di una finestra modale: Esc per chiudere, scroll della pagina
 * bloccato, focus intrappolato nel dialogo e restituito all'elemento che l'ha aperto.
 */
export function useModal(open: boolean, onClose: () => void, containerRef: RefObject<HTMLElement>) {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const { overflow } = document.body.style;
    document.body.style.overflow = "hidden";

    const focusFirst = () => {
      const first = containerRef.current?.querySelector<HTMLElement>("[data-autofocus]") ??
        containerRef.current?.querySelector<HTMLElement>(FOCUSABLE);
      first?.focus();
    };
    const focusTimer = window.setTimeout(focusFirst, 0);

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onCloseRef.current();
        return;
      }
      if (event.key !== "Tab" || !containerRef.current) return;
      const items = Array.from(containerRef.current.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
        (el) => el.offsetParent !== null,
      );
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", onKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = overflow;
      previouslyFocused?.focus?.();
    };
  }, [open, containerRef]);
}
