import {
  Links,
  Meta,
  Outlet,
  Scripts,
  ScrollRestoration,
  useLoaderData,
  Link,
  isRouteErrorResponse,
  useRouteError,
  useLocation,
  useRouteLoaderData,
} from "@remix-run/react";
import type { LinksFunction } from "@remix-run/node";

import "./tailwind.css";
import favicon from "../app/assets/img/favicon.ico";
import { AuthProvider, useAuth } from "./context/AuthContext";
import { LoaderFunctionArgs, json } from "@remix-run/node";
import { checkUser, clearSessionCookie, getToken, type ApiUser } from "./utils/session.server";
import { useEffect } from "react";
import { useAuthStore } from "./stores/authStore";
import Navbar from "./components/Navbar";
import NavigationProgress from "./components/NavigationProgress";
import VisitTracker from "./components/VisitTracker";
import MobileTabBar from "./components/MobileTabBar";
import Toasts from "./components/Toasts";
import NewBadgeToasts from "./components/badges/NewBadgeToasts";
import { serverImgConfig } from "./utils/img";
import { siteOrigin } from "./utils/seo.server";

export const links: LinksFunction = () => [
  { rel: "preconnect", href: "https://fonts.googleapis.com" },
  {
    rel: "preconnect",
    href: "https://fonts.gstatic.com",
    crossOrigin: "anonymous",
  },
  {
    rel: "stylesheet",
    href: "https://fonts.googleapis.com/css2?family=Inter:opsz,wght@14..32,400..800&family=Inter+Tight:wght@500..800&display=swap",
  },
  {
    rel: "icon",
    type: "image/x-icon",
    href: favicon,
  },
  { rel: "icon", type: "image/svg+xml", href: "/brand/filasette-icon.svg" },
  // Sito installabile (schermata Home di iPhone/Android): manifest e icona per iOS
  { rel: "manifest", href: "/manifest.webmanifest" },
  { rel: "apple-touch-icon", href: "/icons/apple-touch-icon.png" },
];

/**
 * Utente loggato (sessione con il token delle API Rust). Nessun redirect qui:
 * le pagine che richiedono l'accesso lo controllano da sole (requireUser / requireStaff).
 */
// Il token delle API resta nel cookie httpOnly: al browser non arriva mai
type RootUser = ApiUser & { token?: string };

export const loader = async ({ request }: LoaderFunctionArgs) => {
  // Anonimo: oggetto vuoto (come prima), così i componenti controllano user.user
  const anonymous = {} as RootUser;
  // Dove stanno le immagini e le loro versioni ridotte (vedi utils/img.ts)
  const img = serverImgConfig();
  // Indirizzo pubblico del sito: link canonici, anteprime social e sitemap
  const siteUrl = siteOrigin(request);
  if (!(await getToken(request))) return json({ user: anonymous, img, siteUrl });
  const { result, rejected } = await checkUser(request);
  if (!result) {
    // Token scaduto o revocato: si pulisce il cookie. API ferme un attimo (es. riavvio): il cookie
    // resta, altrimenti un deploy farebbe uscire chi apre una pagina in quel momento
    return json({ user: anonymous, img, siteUrl }, rejected ? { headers: { "Set-Cookie": await clearSessionCookie(request) } } : undefined);
  }
  // `premium` arriva da /my_profile/ (abbonamento PayPal Sandbox): sempre un booleano per i componenti
  const user: RootUser = { ...result.user, premium: Boolean(result.user.premium) };
  return json({ user, img, siteUrl });
};

export function BodyLayout({
  children,
  style,
}: {
  children: React.ReactNode;
  style?: React.CSSProperties;
}) {
  return <div style={{ minHeight: "100vh", ...style }}>{children}</div>;
}

export function Layout({ children }: { children: React.ReactNode }) {
  const img = useRouteLoaderData<typeof loader>("root")?.img;
  return (
    <AuthProvider>
      <html className="scrollbar-hide" lang="it">
        <head>
          <meta charSet="utf-8" />
          {/* viewport-fit=cover: la barra in basso tiene conto della "home bar" dell'iPhone */}
          <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
          <meta name="theme-color" content="#0a0a0b" />
          {/* Aperto dalla schermata Home di iPhone: a tutto schermo, barra di stato scura sopra il sito */}
          <meta name="apple-mobile-web-app-capable" content="yes" />
          <meta name="mobile-web-app-capable" content="yes" />
          <meta name="apple-mobile-web-app-status-bar-style" content="black" />
          <meta name="apple-mobile-web-app-title" content="Filasette" />
          <Meta />
          <Links />
          {/* Configurazione delle immagini ridotte, prima del codice dell'app (niente differenze con il server) */}
          {img && <script dangerouslySetInnerHTML={{ __html: `window.__LC_IMG=${JSON.stringify(img).replace(/</g, "\\u003c")}` }} />}
          {/* Strumento di profilazione: solo in sviluppo, non va caricato dagli utenti */}
          {import.meta.env.DEV && <script src="https://unpkg.com/react-scan/dist/install-hook.global.js" />}
        </head>
        <body className="bg-ink font-sans text-white antialiased">
          {children}
          <ScrollRestoration />
          <Scripts />
        </body>
      </html>
    </AuthProvider>
  );
}

export default function App() {
  const { user } = useLoaderData<typeof loader>(); // Dati restituiti dal loader
  const { setUser, setToken, setLoading } = useAuthStore();
  const { setUser: setUserAuth } = useAuth();
  const { pathname } = useLocation();
  // Homepage e pagine di dettaglio hanno un'immagine a tutto schermo sotto la barra:
  // lì la barra parte trasparente e diventa piena con lo scroll
  const overHero = pathname === "/" || /^\/(anime|film|serietv)\/[^/]+\/?$/.test(pathname);

  useEffect(() => {
    setUser(user);
    setUserAuth(user);
    setToken("");
    setLoading(false);
  }, [user]);

  // Service worker del sito installabile (solo in produzione: in sviluppo disturberebbe il ricaricamento)
  useEffect(() => {
    if (import.meta.env.DEV || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  }, []);

  return (
    <>
      <NavigationProgress />
      <VisitTracker />
      <Navbar
        className="w-full md:px-10 lg:px-16"
        removeScrollEffect={!overHero}
        username={user.user}
        profileImage={user.immagine_profilo}
        token={user.token}
      />
      <Outlet />
      <MobileTabBar username={user.user} />
      <Toasts />
      <NewBadgeToasts badges={user.badge_nuovi} username={user.user} />
    </>
  );
}

/** Pagina d'errore generica (404 e errori imprevisti), nello stile delle pagine di dettaglio. */
export function ErrorBoundary() {
  const error = useRouteError();
  console.error(error);
  const notFound = isRouteErrorResponse(error) && error.status === 404;

  return (
    <div className="flex min-h-[100svh] items-center justify-center bg-ink px-5 text-white">
      <div className="max-w-md text-center">
        <p className="font-display text-7xl font-semibold tracking-[-0.04em] text-white/15">{notFound ? "404" : "Ops"}</p>
        <h1 className="mt-4 font-display text-2xl font-semibold tracking-[-0.02em]">
          {notFound ? "Questa pagina non esiste." : "Si è verificato un errore imprevisto."}
        </h1>
        <p className="mt-2 text-white/60">{notFound ? "Torna alla home per continuare a esplorare." : "Riprova tra qualche istante."}</p>
        <Link
          to="/"
          className="mt-8 inline-flex h-11 items-center rounded-xl bg-white px-5 text-sm font-semibold text-ink transition-colors hover:bg-white/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
        >
          Torna alla home
        </Link>
      </div>
    </div>
  );
}
