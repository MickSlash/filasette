import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "@remix-run/react";
import { AnimatePresence, motion } from "framer-motion";
import { Film, Home, LayoutGrid, Search, Sparkles, Tv, UserRound } from "lucide-react";
import clsx from "clsx";

const CATALOG = [
  { label: "Film", url: "/film", icon: Film },
  { label: "Anime", url: "/anime", icon: Sparkles },
  { label: "Serie TV", url: "/serietv", icon: Tv },
];

const item = (active: boolean) =>
  clsx(
    "flex h-full flex-1 flex-col items-center justify-center gap-1 text-[10.5px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white/80",
    active ? "text-white" : "text-white/45 active:text-white/80",
  );

/**
 * Barra fissa in basso su telefono (come un'app): Home, Cerca, Catalogo, Profilo.
 * "Catalogo" apre un piccolo pannello con le tre sezioni; "Cerca" apre la ricerca della Navbar.
 */
export default function MobileTabBar({ username }: { username?: string }) {
  const { pathname } = useLocation();
  const [catalogOpen, setCatalogOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => setCatalogOpen(false), [pathname]);
  useEffect(() => {
    if (!catalogOpen) return;
    const onPointer = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setCatalogOpen(false);
    };
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && setCatalogOpen(false);
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [catalogOpen]);

  // Nell'area admin e nella pagina di visione la barra toglierebbe solo spazio
  if (pathname.startsWith("/admin") || pathname.startsWith("/guarda/")) return null;

  const inCatalog = CATALOG.some(({ url }) => pathname === url || pathname.startsWith(`${url}/`));
  const profileHref = username ? `/utente/${encodeURIComponent(username)}` : `/accedi?redirectTo=${encodeURIComponent(pathname)}`;
  const inProfile = pathname.startsWith("/utente/") || pathname.startsWith("/profilo") || pathname.startsWith("/accedi") || pathname.startsWith("/registrati");

  return (
    <>
      {/* Spazio in fondo alla pagina: l'ultimo contenuto non finisce sotto la barra */}
      <div aria-hidden className="h-[calc(4rem+env(safe-area-inset-bottom))] md:hidden" />
      <div ref={rootRef} className="md:hidden">
        <AnimatePresence>
          {catalogOpen && (
            <motion.nav
              aria-label="Catalogo"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 8 }}
              transition={{ duration: 0.16, ease: "easeOut" }}
              className="fixed inset-x-3 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-[95] rounded-2xl border border-line bg-ink-2/95 p-1.5 shadow-[0_20px_60px_-15px_rgba(0,0,0,0.95)] backdrop-blur-xl"
            >
              {CATALOG.map(({ label, url, icon: Icon }) => {
                const active = pathname === url || pathname.startsWith(`${url}/`);
                return (
                  <Link
                    key={url}
                    to={url}
                    prefetch="intent"
                    className={clsx(
                      "flex items-center gap-3 rounded-xl px-4 py-3 text-[15px] font-medium transition-colors",
                      active ? "bg-white/[0.08] text-white" : "text-white/70 active:bg-white/[0.06]",
                    )}
                  >
                    <Icon className="h-[18px] w-[18px] opacity-70" aria-hidden />
                    {label}
                  </Link>
                );
              })}
            </motion.nav>
          )}
        </AnimatePresence>

        <nav
          aria-label="Navigazione principale"
          className="fixed inset-x-0 bottom-0 z-[90] flex h-[calc(4rem+env(safe-area-inset-bottom))] items-stretch border-t border-line bg-ink/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl backdrop-saturate-150"
        >
          <Link to="/" prefetch="intent" aria-current={pathname === "/" ? "page" : undefined} className={item(pathname === "/")}>
            <Home className="h-[22px] w-[22px]" strokeWidth={pathname === "/" ? 2.2 : 1.8} aria-hidden />
            Home
          </Link>
          <button type="button" onClick={() => window.dispatchEvent(new Event("lc:cerca"))} className={item(false)}>
            <Search className="h-[22px] w-[22px]" strokeWidth={1.8} aria-hidden />
            Cerca
          </button>
          <button type="button" onClick={() => setCatalogOpen((v) => !v)} aria-expanded={catalogOpen} className={item(inCatalog || catalogOpen)}>
            <LayoutGrid className="h-[22px] w-[22px]" strokeWidth={inCatalog ? 2.2 : 1.8} aria-hidden />
            Catalogo
          </button>
          <Link to={profileHref} prefetch="intent" aria-current={inProfile ? "page" : undefined} className={item(inProfile)}>
            <UserRound className="h-[22px] w-[22px]" strokeWidth={inProfile ? 2.2 : 1.8} aria-hidden />
            {username ? "Profilo" : "Accedi"}
          </Link>
        </nav>
      </div>
    </>
  );
}
