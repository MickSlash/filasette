import BrandLogo from "~/components/BrandLogo";
import React from "react";

const columns = [
  {
    title: "Catalogo",
    links: [
      { label: "Film", href: "/film" },
      { label: "Anime", href: "/anime" },
      { label: "Serie TV", href: "/serietv" },
    ],
  },
  {
    title: "Account",
    links: [
      { label: "Accedi", href: "/accedi" },
      { label: "Registrati", href: "/registrati" },
      { label: "Premium", href: "/premium" },
      { label: "Crediti e contatti", href: "/contatti" },
    ],
  },
];

const linkClass =
  "rounded text-[14px] text-white/55 transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80";

/** Piè di pagina editoriale: marchio a sinistra, due colonne di collegamenti, attribuzione TMDB e riga legale. */
const Footer: React.FC = () => {
  const currentYear = new Date().getFullYear();
  return (
    <footer className="border-t border-line bg-ink">
      <div className="mx-auto w-full max-w-page px-5 pb-10 pt-16 sm:px-8 lg:px-12">
        <div className="grid gap-12 md:grid-cols-[minmax(0,1.4fr)_repeat(2,minmax(0,1fr))]">
          <div className="max-w-sm">
            <BrandLogo size="lg" />
            <p className="mt-5 text-[14px] leading-relaxed text-white/45">
              Anime, film e serie TV in un unico posto, con una community che li guarda e li commenta insieme.
            </p>
          </div>

          {columns.map((column) => (
            <nav key={column.title} aria-label={column.title}>
              <h2 className="text-[11px] font-semibold uppercase tracking-eyebrow text-white/35">{column.title}</h2>
              <ul className="mt-4 space-y-3">
                {column.links.map((link) => (
                  <li key={link.href}>
                    <a href={link.href} className={linkClass}>
                      {link.label}
                    </a>
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>

        <div className="mt-14 border-t border-line pt-6 text-[13px]">
          {/* Attribuzione richiesta dai termini d'uso delle API di TMDB */}
          <div className="flex items-center gap-4 text-white/45">
            {/* TODO(tmdb-logo): qui va il logo ufficiale di TMDB (da https://www.themoviedb.org/about/logos-attribution),
                meno in evidenza del logo di Filasette. Non è incluso nel progetto: va scaricato e aggiunto a mano. */}
            <p className="leading-relaxed">
              This product uses the TMDB API but is not endorsed or certified by TMDB.{" "}
              <a
                href="https://www.themoviedb.org"
                target="_blank"
                rel="noreferrer"
                className="rounded text-white/70 underline decoration-white/25 underline-offset-4 transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
              >
                themoviedb.org
              </a>
            </p>
          </div>

          <div className="mt-4 flex flex-col gap-2 text-white/35 sm:flex-row sm:items-center sm:justify-between">
            <p>© {currentYear} Filasette. Tutti i diritti riservati.</p>
            <p>Fatto con passione dalla community.</p>
          </div>
        </div>
      </div>
    </footer>
  );
};

export default Footer;
