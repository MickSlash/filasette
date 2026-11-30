import { memo, useEffect, useState, useMemo } from "react";
import VerticalSkeleton from "~/components/VerticalSkeleton";
import { fallbackToOriginal, thumb, thumbSrcSet } from "~/utils/img";

interface VerticalCarouselProps {
  title: string;
  posters: string[];
  /** Frase sotto il titolo */
  description?: string;
}

/**
 * Intestazione del catalogo: muro di locandine in 3D che scorre lento sullo sfondo, scurito,
 * con titolo e descrizione in basso a sinistra (stile editoriale).
 */
const VerticalCarousel = ({ title, posters, description }: VerticalCarouselProps) => {
  const [postersPerRow, setPostersPerRow] = useState(8); // Default ragionevole

  // Costanti fisse per calcoli precisi
  const ROW_HEIGHT = 286; // Altezza della card
  const GAP = 24; // Corrisponde a gap-6 di Tailwind (1.5rem = 24px)
  const EFFECTIVE_ROW_HEIGHT = ROW_HEIGHT + GAP;

  // Calcola quanti poster per riga
  useEffect(() => {
    const updatePostersPerRow = () => {
      const width = window.innerWidth;
      if (width < 640) setPostersPerRow(3);
      else if (width < 768) setPostersPerRow(4);
      else if (width < 1024) setPostersPerRow(6);
      else if (width < 1280) setPostersPerRow(8);
      else if (width < 1536) setPostersPerRow(10);
      else setPostersPerRow(12);
    };

    updatePostersPerRow();
    window.addEventListener("resize", updatePostersPerRow);
    return () => window.removeEventListener("resize", updatePostersPerRow);
  }, []);

  // Preparazione dati (solo poster reali)
  const infinitePosters = useMemo(() => {
    if (posters.length === 0) return [];
    return [...posters, ...posters, ...posters, ...posters];
  }, [posters]);

  // Calcoli per l'animazione
  const rows = [];
  for (let i = 0; i < infinitePosters.length; i += postersPerRow) {
    rows.push(infinitePosters.slice(i, i + postersPerRow));
  }

  // Quante righe compongono UN SOLO set originale
  const singleSetRowCount = Math.ceil(posters.length / postersPerRow);

  // L'altezza esatta in pixel di un set completo (incluso il gap)
  const scrollDistance = singleSetRowCount * EFFECTIVE_ROW_HEIGHT;

  // Durata dinamica: più righe ci sono, più tempo ci vuole (velocità costante)
  const animationDuration = singleSetRowCount * 5;

  // Se non ci sono poster reali, mostriamo lo skeleton
  if (posters.length === 0) {
    return <VerticalSkeleton />;
  }

  return (
    <div className="relative h-[62vh] min-h-[420px] w-full overflow-hidden bg-ink lg:max-h-[640px]">
      {/* --- BACKGROUND EFFECTS --- */}
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(ellipse at center, #1a1a1a 0%, #000000 100%)",
        }}
      />

      {/* Noise */}
      <div
        className="absolute inset-0 opacity-[0.03] mix-blend-overlay pointer-events-none"
        style={{
          backgroundImage: `url("data:image/svg+xml,%3Csvg viewBox='0 0 400 400' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='noiseFilter'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='4' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23noiseFilter)'/%3E%3C/svg%3E")`,
          backgroundRepeat: "repeat",
          backgroundSize: "200px 200px",
        }}
      />

      {/* Vignette */}
      <div
        className="absolute inset-0 pointer-events-none z-10"
        style={{
          background:
            "radial-gradient(ellipse at center, transparent 0%, rgba(0,0,0,0.4) 70%, rgba(0,0,0,0.8) 100%)",
        }}
      />

      {/* Velo scuro: le locandine restano un'atmosfera, non competono con il titolo */}
      <div className="pointer-events-none absolute inset-0 z-10 bg-ink/75" />

      {/* --- 3D SCROLLING CONTAINER --- */}
      <div
        className="absolute inset-0 overflow-hidden"
        style={{
          perspective: "1200px",
          perspectiveOrigin: "center center",
        }}
      >
        <div className="h-full w-full flex justify-center items-center">
          {/* Wrapper per centrare e applicare la trasformazione 3D statica */}
          <div
            style={{
              transform:
                "rotateX(20deg) rotateY(10deg) rotateZ(5deg) scale(1.1)",
              transformStyle: "preserve-3d",
              width: "120%", // Più largo per evitare bordi vuoti durante la rotazione
            }}
          >
            {/* Div che contiene l'animazione di scroll */}
            <div
              className="flex flex-col gap-6" // gap-6 è CRUCIALE che corrisponda a GAP (24px)
              style={{
                animation: `scroll ${animationDuration}s linear infinite`,
                willChange: "transform",
              }}
            >
              {rows.map((row, rowIndex) => (
                <div
                  key={rowIndex}
                  className="flex justify-center items-center gap-4 w-full" // gap orizzontale
                  style={{
                    height: `${ROW_HEIGHT}px`, // Altezza fissa forzata
                    transformStyle: "preserve-3d",
                  }}
                >
                  {row.map((poster, index) => (
                    <div
                      key={`${poster}-${rowIndex}-${index}`}
                      className="relative group flex-shrink-0 cursor-pointer"
                    >
                      <div
                        className="w-48 rounded-md shadow-2xl overflow-hidden transition-all duration-500 ease-out group-hover:scale-[1.02] group-hover:brightness-110"
                        style={{
                          height: `${ROW_HEIGHT}px`,
                          boxShadow: "0 20px 60px -15px rgba(0, 0, 0, 0.8)",
                          backfaceVisibility: "hidden",
                        }}
                      >
                        <img
                          src={thumb(poster, 240)}
                          onError={fallbackToOriginal(poster)}
                          alt={`Poster`}
                          className="w-full h-full object-cover"
                          // Niente "lazy": dentro il contenitore ruotato in 3D il browser le crede fuori
                          // schermo e non le carica mai. Sono le stesse ~60 immagini ripetute.
                          loading="eager"
                          decoding="async"
                        />

                        {/* Opzionale: Bordo bianco sottile che appare all'hover (stile Netflix) */}
                        <div className="absolute inset-0 border-2 border-white opacity-0 group-hover:opacity-100 transition-opacity duration-300 rounded-md pointer-events-none" />

                        {/* Shine effect mantenuto ma più leggero */}
                        <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-white/10 opacity-0 group-hover:opacity-100 transition-opacity duration-500" />
                      </div>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* --- FOREGROUND ELEMENTS --- */}
      <div className="pointer-events-none absolute inset-x-0 top-0 z-20 h-32 bg-gradient-to-b from-ink to-transparent" />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 h-[55%] bg-gradient-to-t from-ink via-ink/80 to-transparent" />

      <div className="absolute inset-x-0 bottom-0 z-30">
        <div className="mx-auto w-full max-w-page px-5 pb-10 sm:px-8 lg:px-12 lg:pb-14">
          <p className="mb-4 flex items-center gap-3 text-[11px] font-semibold uppercase tracking-eyebrow text-white/55">
            <span className="h-px w-8 bg-white/40" aria-hidden />
            Catalogo
          </p>
          <h1 className="font-display text-[clamp(3rem,9vw,6.5rem)] font-semibold leading-[0.92] tracking-[-0.045em] text-white">{title}</h1>
          {description && <p className="mt-5 max-w-xl text-[15px] leading-relaxed text-white/60 sm:text-base">{description}</p>}
        </div>
      </div>

      {/* Dynamic Keyframes */}
      <style>{`
        @keyframes scroll {
          0% {
            transform: translateY(0);
          }
          100% {
            transform: translateY(-${scrollDistance}px);
          }
        }
      `}</style>
    </div>
  );
};

export default memo(VerticalCarousel);
