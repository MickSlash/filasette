import BrandLogo from "~/components/BrandLogo";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion, useMotionValueEvent, useScroll } from "framer-motion";
import { Form, Link, useLocation } from "@remix-run/react";
import clsx from "clsx";
import { CalendarRange, ChevronDown, Crown, Film, LayoutDashboard, LogOut, Menu, Search, Sparkles, Tv, UserPen, UserRound, X } from "lucide-react";
import { useRootUser } from "~/components/detail/hooks";
import SearchOverlay from "~/components/search/SearchOverlay";
import NewEpisodesBell from "~/components/NewEpisodesBell";

// Le notifiche arriveranno con la fase 3 delle API Rust: fino ad allora la campanella non c'è.

interface NavbarProps {
  username?: string;
  profileImage?: string;
  /** Barra sempre piena (pagine senza immagine a tutto schermo sotto) */
  removeScrollEffect?: boolean;
  className?: string;
  token?: string;
}

const SECTIONS = [
  { label: "Film", url: "/film", icon: Film },
  { label: "Anime", url: "/anime", icon: Sparkles },
  { label: "Serie TV", url: "/serietv", icon: Tv },
];

const ring = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80";
const isActive = (pathname: string, url: string) => pathname === url || pathname.startsWith(`${url}/`);

/** Blocca lo scroll della pagina, chiude con Esc e tiene il focus dentro il pannello aperto. */
function useDialogFocus(open: boolean, panel: React.RefObject<HTMLElement>, onClose: () => void) {
  useEffect(() => {
    if (!open) return;
    const focusable = () => Array.from(panel.current?.querySelectorAll<HTMLElement>("a, button") ?? []);
    const timer = window.setTimeout(() => focusable()[1]?.focus(), 50);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
      if (event.key !== "Tab") return;
      const items = focusable();
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first?.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      window.clearTimeout(timer);
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", onKey);
    };
  }, [open, panel, onClose]);
}

/** Pannello laterale su telefono e tablet: sezioni del sito. */
function MobileMenu({ open, onClose, pathname }: { open: boolean; onClose: () => void; pathname: string }) {
  const panelRef = useRef<HTMLDivElement>(null);
  useDialogFocus(open, panelRef, onClose);

  const item = (active: boolean) =>
    clsx(
      "flex items-center gap-3 rounded-xl px-4 py-3 text-[15px] font-medium transition-colors",
      ring,
      active ? "bg-white/[0.08] text-white" : "text-white/65 hover:bg-white/[0.05] hover:text-white",
    );

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[200] lg:hidden">
          <motion.div
            className="absolute inset-0 bg-black/70 backdrop-blur-sm"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={onClose}
            aria-hidden
          />
          <motion.div
            ref={panelRef}
            id="mobile-menu"
            role="dialog"
            aria-modal="true"
            aria-label="Menu di navigazione"
            className="absolute inset-y-0 left-0 flex w-[min(84vw,320px)] flex-col border-r border-line bg-ink-2"
            initial={{ x: "-100%" }}
            animate={{ x: 0 }}
            exit={{ x: "-100%" }}
            transition={{ type: "tween", duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
          >
            <div className="flex h-16 items-center justify-between border-b border-line px-5">
              <BrandLogo />
              <button
                type="button"
                onClick={onClose}
                aria-label="Chiudi il menu"
                className={clsx("inline-flex h-9 w-9 items-center justify-center rounded-lg text-white/70 hover:bg-white/10 hover:text-white", ring)}
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <nav aria-label="Sezioni" className="flex-1 overflow-y-auto px-3 py-4">
              <p className="px-4 pb-2 text-[11px] font-semibold uppercase tracking-eyebrow text-white/35">Catalogo</p>
              <ul className="space-y-0.5">
                {SECTIONS.map(({ label, url, icon: Icon }) => (
                  <li key={url}>
                    <Link to={url} prefetch="intent" onClick={onClose} aria-current={isActive(pathname, url) ? "page" : undefined} className={item(isActive(pathname, url))}>
                      <Icon className="h-[18px] w-[18px] shrink-0 opacity-70" aria-hidden />
                      {label}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

/** Voce del menu dell'account. */
function MenuItem({ to, icon, children, onSelect, aside }: { to: string; icon: ReactNode; children: ReactNode; onSelect: () => void; aside?: ReactNode }) {
  return (
    <Link
      to={to}
      prefetch="intent"
      role="menuitem"
      onClick={onSelect}
      className={clsx("flex items-center gap-3 rounded-lg px-3 py-2 text-[14px] text-white/75 transition-colors hover:bg-white/[0.06] hover:text-white", ring)}
    >
      <span className="text-white/45" aria-hidden>
        {icon}
      </span>
      {children}
      {aside && <span className="ml-auto">{aside}</span>}
    </Link>
  );
}

/** Avatar con il menu dell'account: si apre al clic, si chiude con Esc o cliccando fuori. */
function AccountMenu({ username, avatar, isStaff, isPremium }: { username: string; avatar: string; isStaff: boolean; isPremium: boolean }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => setOpen(false), []);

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

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Menu di ${username}`}
        className={clsx("flex items-center gap-1.5 rounded-full p-0.5 pr-1.5 transition-colors hover:bg-white/[0.08]", ring)}
      >
        <img src={avatar} alt="" className="h-8 w-8 rounded-full object-cover ring-1 ring-white/15" />
        <ChevronDown className={clsx("h-3.5 w-3.5 text-white/50 transition-transform", open && "rotate-180")} aria-hidden />
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            role="menu"
            aria-label="Account"
            initial={{ opacity: 0, y: -6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.98 }}
            transition={{ duration: 0.16, ease: "easeOut" }}
            className="absolute right-0 top-[calc(100%+10px)] w-64 origin-top-right rounded-2xl border border-line bg-ink-2/95 p-1.5 shadow-[0_24px_60px_-20px_rgba(0,0,0,0.9)] backdrop-blur-xl"
          >
            <div className="flex items-center gap-3 px-3 pb-3 pt-2">
              <img src={avatar} alt="" className="h-10 w-10 rounded-full object-cover ring-1 ring-white/10" />
              <div className="min-w-0">
                <p className="truncate text-[14px] font-semibold text-white">{username}</p>
                <p className="text-[12px] text-white/40">{[isStaff ? "Staff" : "Account", isPremium && "Premium"].filter(Boolean).join(" · ")}</p>
              </div>
            </div>
            <div className="my-1 h-px bg-line" />
            <MenuItem to="/profilo" icon={<UserPen className="h-4 w-4" />} onSelect={close}>
              Impostazioni del profilo
            </MenuItem>
            <MenuItem to={`/utente/${encodeURIComponent(username)}`} icon={<UserRound className="h-4 w-4" />} onSelect={close}>
              Profilo pubblico
            </MenuItem>
            <MenuItem to="/riepilogo" icon={<CalendarRange className="h-4 w-4" />} onSelect={close}>
              Il tuo anno su Filasette
            </MenuItem>
            <MenuItem
              to="/premium"
              icon={<Crown className="h-4 w-4" />}
              onSelect={close}
              aside={
                isPremium ? (
                  <span className="rounded-full bg-white/[0.1] px-2 py-0.5 text-[11px] font-semibold text-white/80 ring-1 ring-inset ring-white/15">Attivo</span>
                ) : undefined
              }
            >
              Premium
            </MenuItem>
            {isStaff && (
              <MenuItem to="/admin" icon={<LayoutDashboard className="h-4 w-4" />} onSelect={close}>
                Amministrazione
              </MenuItem>
            )}
            <div className="my-1 h-px bg-line" />
            <Form method="post" action="/esci">
              <button
                type="submit"
                role="menuitem"
                className={clsx("flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-[14px] text-white/75 transition-colors hover:bg-white/[0.06] hover:text-white", ring)}
              >
                <LogOut className="h-4 w-4 text-white/45" aria-hidden />
                Esci
              </button>
            </Form>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/** Barra di navigazione: trasparente sopra le immagini a tutto schermo, piena con lo scroll. */
export default function Navbar({ username, profileImage, removeScrollEffect }: NavbarProps) {
  const [isScrolled, setIsScrolled] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const { isStaff, isPremium } = useRootUser();
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const { scrollY } = useScroll();
  const { pathname } = useLocation();

  useMotionValueEvent(scrollY, "change", (latest) => setIsScrolled(latest > 24));
  useEffect(() => setIsScrolled(window.scrollY > 24), [pathname]);
  // Menu e ricerca si chiudono cambiando pagina (es. clic su un risultato)
  useEffect(() => {
    setMobileOpen(false);
    setSearchOpen(false);
  }, [pathname]);

  // Ctrl/⌘ + K apre la ricerca da qualsiasi pagina
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setSearchOpen(true);
      }
    };
    // Anche la barra in basso su telefono apre la ricerca (evento "lc:cerca")
    const onOpen = () => setSearchOpen(true);
    window.addEventListener("keydown", onKey);
    window.addEventListener("lc:cerca", onOpen);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("lc:cerca", onOpen);
    };
  }, []);

  const closeSearch = useCallback(() => setSearchOpen(false), []);
  const closeMobile = useCallback(() => {
    setMobileOpen(false);
    menuButtonRef.current?.focus();
  }, []);
  const solid = removeScrollEffect || isScrolled;
  const loginHref = /^\/(accedi|registrati)/.test(pathname) ? "/accedi" : `/accedi?redirectTo=${encodeURIComponent(pathname)}`;

  return (
    <>
      <header
        className={clsx(
          "fixed inset-x-0 top-0 z-[100] transition-[background-color,box-shadow] duration-300",
          solid ? "bg-ink/80 shadow-[0_1px_0_rgba(255,255,255,0.07)] backdrop-blur-xl backdrop-saturate-150" : "bg-gradient-to-b from-black/60 via-black/20 to-transparent",
        )}
      >
        <div className="mx-auto flex h-16 w-full max-w-page items-center gap-2 px-4 sm:px-8 lg:px-12">
          <button
            ref={menuButtonRef}
            type="button"
            onClick={() => setMobileOpen(true)}
            aria-label="Apri il menu"
            aria-expanded={mobileOpen}
            aria-controls="mobile-menu"
            className={clsx("-ml-2 inline-flex h-10 w-10 items-center justify-center rounded-lg text-white/80 transition-colors hover:bg-white/10 hover:text-white lg:hidden", ring)}
          >
            <Menu className="h-[22px] w-[22px]" />
          </button>

          <Link to="/" prefetch="intent" aria-label="Filasette, vai alla home" className={clsx("shrink-0 rounded-md py-2", ring)}>
            <BrandLogo />
          </Link>

          <nav aria-label="Sezioni" className="ml-8 hidden items-center gap-1 lg:flex">
            {SECTIONS.map((item) => {
              const active = isActive(pathname, item.url);
              return (
                <Link
                  key={item.url}
                  to={item.url}
                  prefetch="intent"
                  aria-current={active ? "page" : undefined}
                  className={clsx("relative rounded-lg px-3 py-2 text-[14px] font-medium transition-colors", ring, active ? "text-white" : "text-white/60 hover:text-white")}
                >
                  {item.label}
                  {/* Sezione attiva: una linea sottile sotto la voce, sul bordo della barra */}
                  {active && (
                    <motion.span layoutId="nav-active" className="absolute inset-x-3 -bottom-[13px] h-px bg-white" transition={{ type: "spring", stiffness: 500, damping: 40 }} />
                  )}
                </Link>
              );
            })}
          </nav>

          <div className="ml-auto flex items-center gap-2">
            {/* Ricerca: campo con la scorciatoia su desktop, solo icona su telefono */}
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              aria-label="Cerca"
              className={clsx(
                "inline-flex h-10 w-10 items-center justify-center gap-2.5 rounded-lg text-white/60 transition-colors hover:bg-white/10 hover:text-white",
                "md:w-56 md:justify-start md:border md:border-line md:bg-white/[0.04] md:px-3 md:hover:border-white/20 md:hover:bg-white/[0.07]",
                ring,
              )}
            >
              <Search className="h-[18px] w-[18px] shrink-0" aria-hidden />
              <span className="hidden flex-1 text-left text-[13px] md:inline">Cerca titoli…</span>
              <kbd className="hidden rounded border border-white/10 px-1.5 py-px font-sans text-[11px] text-white/40 md:inline">Ctrl K</kbd>
            </button>

            {username && profileImage && <NewEpisodesBell />}
            {username && profileImage ? (
              <AccountMenu username={username} avatar={profileImage} isStaff={isStaff} isPremium={isPremium} />
            ) : (
              <div className="flex items-center gap-1">
                <Link to={loginHref} className={clsx("hidden rounded-lg px-3 py-2 text-[14px] font-medium text-white/70 transition-colors hover:text-white sm:inline-flex", ring)}>
                  Accedi
                </Link>
                <Link
                  to={loginHref}
                  className={clsx("inline-flex h-9 items-center rounded-lg bg-white px-3.5 text-[13px] font-semibold text-ink transition-colors hover:bg-white/90 sm:hidden", ring)}
                >
                  Accedi
                </Link>
                <Link
                  to="/registrati"
                  className={clsx("hidden h-9 items-center rounded-lg bg-white px-4 text-[13px] font-semibold text-ink transition-colors hover:bg-white/90 sm:inline-flex", ring)}
                >
                  Registrati
                </Link>
              </div>
            )}
          </div>
        </div>
      </header>

      <MobileMenu open={mobileOpen} onClose={closeMobile} pathname={pathname} />
      <SearchOverlay isOpen={searchOpen} onClose={closeSearch} />
    </>
  );
}
