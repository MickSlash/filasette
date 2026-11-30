import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Link, useFetcher, useLocation } from "@remix-run/react";
import clsx from "clsx";
import { Bell, CheckCheck } from "lucide-react";
import type { NewEpisodes } from "~/routes/api.novita";
import { fallbackToOriginal, thumb } from "~/utils/img";

/** Ogni quanto ricontrollare gli avvisi con la pagina aperta */
const REFRESH_MS = 5 * 60 * 1000;

const ring = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80";

/** Campanella nella barra in alto: nuovi episodi dei titoli nei Preferiti (solo con l'accesso). */
export default function NewEpisodesBell() {
  const load = useFetcher<NewEpisodes>();
  const mark = useFetcher<{ ok: boolean }>();
  const [open, setOpen] = useState(false);
  // Titoli già aperti o segnati come letti: spariscono subito, senza aspettare il nuovo elenco
  const [hidden, setHidden] = useState<string[]>([]);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const { pathname } = useLocation();

  const refresh = useCallback(() => {
    if (document.visibilityState === "visible") load.load("/api/novita");
    // load cambia a ogni render: basta la prima
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    refresh();
    const timer = window.setInterval(refresh, REFRESH_MS);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [refresh]);

  // Un nuovo elenco sostituisce quelli nascosti a mano
  useEffect(() => {
    if (load.state === "idle" && load.data) setHidden([]);
  }, [load.state, load.data]);

  useEffect(() => setOpen(false), [pathname]);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const items = (load.data?.elementi ?? []).filter((item) => !hidden.includes(`${item.tipo}:${item.id}`));
  const count = items.length;

  const markRead = (item?: { tipo: string; id: number }) => {
    setHidden((list) => (item ? [...list, `${item.tipo}:${item.id}`] : (load.data?.elementi ?? []).map((i) => `${i.tipo}:${i.id}`)));
    mark.submit(item ? { tipo: item.tipo, id: item.id } : {}, { method: "post", action: "/api/novita", encType: "application/json" });
  };

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={count ? `Nuovi episodi: ${count} ${count === 1 ? "titolo" : "titoli"}` : "Nuovi episodi"}
        className={clsx("relative inline-flex h-10 w-10 items-center justify-center rounded-lg text-white/65 transition-colors hover:bg-white/10 hover:text-white", ring)}
      >
        <Bell className="h-[19px] w-[19px]" aria-hidden />
        {count > 0 && (
          <span className="absolute right-1 top-1 inline-flex h-[17px] min-w-[17px] items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold tabular-nums leading-none text-white ring-2 ring-ink">
            {count > 9 ? "9+" : count}
          </span>
        )}
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            role="dialog"
            aria-label="Nuovi episodi"
            initial={{ opacity: 0, y: -6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.98 }}
            transition={{ duration: 0.16, ease: "easeOut" }}
            className="fixed inset-x-3 top-[68px] origin-top-right rounded-2xl border border-line bg-ink-2/95 p-1.5 shadow-[0_24px_60px_-20px_rgba(0,0,0,0.9)] backdrop-blur-xl sm:absolute sm:inset-x-auto sm:right-0 sm:top-[calc(100%+10px)] sm:w-[22rem]"
          >
            <div className="flex items-center justify-between gap-2 px-3 pb-2 pt-2">
              <p className="text-[11px] font-semibold uppercase tracking-eyebrow text-white/45">Nuovi episodi</p>
              {count > 0 && (
                <button type="button" onClick={() => markRead()} className={clsx("inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-[12px] font-medium text-white/55 transition hover:text-white", ring)}>
                  <CheckCheck className="h-3.5 w-3.5" aria-hidden />
                  Segna tutti come visti
                </button>
              )}
            </div>
            {count === 0 ? (
              <p className="px-3 pb-4 pt-1 text-[13px] leading-relaxed text-white/50">
                Nessun episodio nuovo. Quando esce un episodio di un titolo nei tuoi Preferiti, lo trovi qui.
              </p>
            ) : (
              <ul className="max-h-[min(60svh,420px)] space-y-0.5 overflow-y-auto">
                {items.map((item) => (
                  <li key={`${item.tipo}:${item.id}`}>
                    <Link
                      to={item.href}
                      prefetch="intent"
                      onClick={() => markRead(item)}
                      className={clsx("flex items-center gap-3 rounded-xl p-2 transition-colors hover:bg-white/[0.06]", ring)}
                    >
                      <span className="h-14 w-10 shrink-0 overflow-hidden rounded-md bg-ink-3 ring-1 ring-white/10">
                        {item.poster && (
                          <img src={thumb(item.poster, 120)} onError={fallbackToOriginal(item.poster)} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" />
                        )}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[14px] font-semibold text-white">{item.titolo}</span>
                        <span className="mt-0.5 block text-[12.5px] text-white/55">
                          {item.nuovi === 1 ? "1 nuovo episodio" : `${item.nuovi} nuovi episodi`} · da {item.etichetta}
                        </span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
