import type { MetaFunction } from "@remix-run/node";
import { Link } from "@remix-run/react";
import { Database, Film, Github, Info } from "lucide-react";
import type { ReactNode } from "react";
import { SITE_NAME } from "~/utils/brand";

// Edizione dimostrativa: niente modulo di contatto (non c'è un backend per le email).
// La pagina raccoglie le attribuzioni richieste da TMDB e dalla licenza CC BY dei video.

export const meta: MetaFunction = () => [
  { title: `Crediti e contatti — ${SITE_NAME}` },
  { name: "description", content: `Fonti dei dati, licenze dei video e contatti di ${SITE_NAME}.` },
];

const OPEN_MOVIES = [
  {
    title: "Big Buck Bunny",
    credit: "© 2008 Blender Foundation",
    url: "https://peach.blender.org",
    stream: { label: "Mux", url: "https://test-streams.mux.dev" },
  },
  {
    title: "Tears of Steel",
    credit: "© 2012 Blender Foundation (Mango Open Movie Project)",
    url: "https://mango.blender.org",
    stream: { label: "Unified Streaming", url: "https://demo.unified-streaming.com" },
  },
];

function Section({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <section className="rounded-2xl border border-white/10 bg-white/5 p-6">
      <h2 className="mb-3 flex items-center gap-2 text-lg font-semibold text-white">
        {icon}
        {title}
      </h2>
      <div className="space-y-3 text-sm leading-relaxed text-gray-300">{children}</div>
    </section>
  );
}

const linkClass = "text-sky-400 underline-offset-2 hover:underline";

export default function Crediti() {
  return (
    <main className="min-h-screen bg-gradient-to-br from-[#181c24] to-[#23272f] px-4 py-24">
      <div className="mx-auto max-w-3xl space-y-6">
        <h1 className="text-3xl font-bold text-white">Crediti e contatti</h1>

        <Section icon={<Info className="h-5 w-5 text-sky-400" />} title="Edizione dimostrativa">
          <p>
            {SITE_NAME} è un progetto personale pubblicato come edizione dimostrativa. Schede, immagini e trailer di
            film, serie TV e anime arrivano da TMDB. Gli unici video riproducibili sono film open source della Blender
            Foundation, distribuiti con licenza libera.
          </p>
        </Section>

        <Section icon={<Database className="h-5 w-5 text-sky-400" />} title="Dati">
          {/* TODO(tmdb-logo): logo ufficiale TMDB, come chiedono i termini d'uso delle API */}
          <p>
            This product uses the TMDB API but is not endorsed or certified by TMDB.{" "}
            <a href="https://www.themoviedb.org" target="_blank" rel="noopener noreferrer" className={linkClass}>
              themoviedb.org
            </a>
          </p>
        </Section>

        <Section icon={<Film className="h-5 w-5 text-sky-400" />} title="Video">
          <ul className="space-y-2">
            {OPEN_MOVIES.map((movie) => (
              <li key={movie.title}>
                <span className="font-medium text-white">{movie.title}</span> — {movie.credit},{" "}
                <a href={movie.url} target="_blank" rel="noopener noreferrer" className={linkClass}>
                  {movie.url.replace("https://", "")}
                </a>
                . Licenza{" "}
                <a
                  href="https://creativecommons.org/licenses/by/3.0/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className={linkClass}
                >
                  CC BY 3.0
                </a>
                . Stream di prova pubblico di{" "}
                <a href={movie.stream.url} target="_blank" rel="noopener noreferrer" className={linkClass}>
                  {movie.stream.label}
                </a>
                .
              </li>
            ))}
          </ul>
          <p>Avatar, copertine e sfondi dei profili demo sono fotogrammi di Big Buck Bunny, con la stessa licenza.</p>
        </Section>

        <Section icon={<Github className="h-5 w-5 text-sky-400" />} title="Contatti">
          <p>
            Codice sorgente, segnalazioni e contatti su{" "}
            <a href="https://github.com/MickSlash" target="_blank" rel="noopener noreferrer" className={linkClass}>
              GitHub
            </a>
            .
          </p>
        </Section>

        <Link to="/" prefetch="intent" className={`inline-block ${linkClass}`}>
          ← Torna alla home
        </Link>
      </div>
    </main>
  );
}
