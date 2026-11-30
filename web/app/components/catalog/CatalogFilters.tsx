import { useRef, type ReactNode } from "react";
import { motion } from "framer-motion";
import { ArrowUpDown, Check, ChevronDown, ChevronLeft, ChevronRight, RotateCcw, Star, X } from "lucide-react";
import clsx from "clsx";

export interface CatalogFilterState {
  generi: string;
  voto: string;
  order_by: string;
  lingua: string;
}

export const EMPTY_FILTERS: CatalogFilterState = { generi: "", voto: "", order_by: "", lingua: "" };

const focusRing =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80 focus-visible:ring-offset-2 focus-visible:ring-offset-ink";

const SORT_OPTIONS = [
  { value: "", label: "Più votati" },
  { value: "popular", label: "Più visti" },
  { value: "voto", label: "Meno votati" },
  { value: "-data_uscita", label: "Più recenti" },
  { value: "data_uscita", label: "Meno recenti" },
  { value: "titolo", label: "Titolo A–Z" },
  { value: "-titolo", label: "Titolo Z–A" },
];

const RATING_PRESETS = ["", "7", "8", "9"];

interface SegmentOption {
  value: string;
  label: ReactNode;
  ariaLabel?: string;
}

/** Selettore a pillola con indicatore animato. */
function Segmented({ id, label, value, options, onChange }: {
  id: string;
  label: string;
  value: string;
  options: SegmentOption[];
  onChange: (value: string) => void;
}) {
  return (
    <div role="group" aria-label={label} className="inline-flex shrink-0 items-center rounded-full bg-white/[0.05] p-1 ring-1 ring-inset ring-white/10">
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value || "all"}
            type="button"
            aria-pressed={active}
            aria-label={option.ariaLabel}
            onClick={() => onChange(option.value)}
            className={clsx(
              "relative inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-[13px] font-semibold transition-colors",
              active ? "text-white" : "text-white/55 hover:text-white",
              focusRing,
            )}
          >
            {active && (
              <motion.span
                layoutId={`${id}-pill`}
                className="absolute inset-0 rounded-full bg-white/[0.12] ring-1 ring-inset ring-white/15"
                transition={{ type: "spring", bounce: 0.15, duration: 0.4 }}
              />
            )}
            <span className="relative inline-flex items-center gap-1.5">{option.label}</span>
          </button>
        );
      })}
    </div>
  );
}

function Flag({ src }: { src: string }) {
  return <img src={src} alt="" className="h-3 w-[18px] rounded-[2px] object-cover" />;
}

interface CatalogFiltersProps {
  type: "anime" | "film" | "serietv";
  filters: CatalogFilterState;
  genres: string[];
  stats?: { dubbed_count?: number; subbed_count?: number } | null;
  onChange: (next: CatalogFilterState) => void;
}

export default function CatalogFilters({ type, filters, genres, stats, onChange }: CatalogFiltersProps) {
  const scroller = useRef<HTMLDivElement>(null);
  const selectedGenres = filters.generi.split(",").filter(Boolean);
  const activeCount =
    selectedGenres.length + (filters.voto ? 1 : 0) + (filters.lingua ? 1 : 0) + (filters.order_by ? 1 : 0);

  const set = (patch: Partial<CatalogFilterState>) => onChange({ ...filters, ...patch });
  const toggleGenre = (genre: string) => {
    const next = selectedGenres.includes(genre)
      ? selectedGenres.filter((g) => g !== genre)
      : [...selectedGenres, genre];
    set({ generi: next.join(",") });
  };

  // "-voto" equivale all'ordinamento predefinito
  const sortValue = filters.order_by === "-voto" ? "" : filters.order_by;
  const ratingOptions: SegmentOption[] = [
    ...RATING_PRESETS.map((value) => ({
      value,
      label: value ? <>{value}+ <Star className="h-3 w-3 fill-amber-400 text-amber-400" aria-hidden /></> : "Tutti",
      ariaLabel: value ? `Voto minimo ${value}` : "Qualsiasi voto",
    })),
    // Un voto arrivato dall'URL e non presente tra i preset resta visibile e selezionato
    ...(filters.voto && !RATING_PRESETS.includes(filters.voto)
      ? [{ value: filters.voto, label: `${filters.voto}+`, ariaLabel: `Voto minimo ${filters.voto}` }]
      : []),
  ];

  const scrollGenres = (direction: 1 | -1) => {
    scroller.current?.scrollBy({ left: direction * scroller.current.clientWidth * 0.7, behavior: "smooth" });
  };

  const arrow = clsx(
    "hidden h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/[0.05] text-white/70 ring-1 ring-inset ring-white/10 transition-colors hover:bg-white/[0.1] hover:text-white md:inline-flex",
    focusRing,
  );

  return (
    <div className="space-y-3">
      {/* Riga 1: lingua, voto, ordinamento, azzera */}
      <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
        {type === "anime" && (
          <Segmented
            id="lingua"
            label="Lingua"
            value={filters.lingua}
            onChange={(lingua) => set({ lingua })}
            options={[
              {
                value: "",
                ariaLabel: "Tutte le lingue",
                label: (
                  <>
                    <span className="sm:hidden">Tutte</span>
                    <span className="hidden sm:inline">Tutte le lingue</span>
                  </>
                ),
              },
              {
                value: "ITA",
                ariaLabel: "Doppiati in italiano",
                label: (
                  <>
                    <Flag src="/flags/it.svg" /> Doppiati
                    {stats?.dubbed_count ? <span className="text-white/45">{stats.dubbed_count}</span> : null}
                  </>
                ),
              },
              {
                value: "SUB-ITA",
                ariaLabel: "Sottotitolati in italiano",
                label: (
                  <>
                    <Flag src="/flags/jp.svg" /> Sottotitolati
                    {stats?.subbed_count ? <span className="text-white/45">{stats.subbed_count}</span> : null}
                  </>
                ),
              },
            ]}
          />
        )}

        <Segmented id="voto" label="Voto minimo" value={filters.voto} onChange={(voto) => set({ voto })} options={ratingOptions} />

        <label className="relative inline-flex shrink-0 items-center">
          <span className="sr-only">Ordina per</span>
          <ArrowUpDown className="pointer-events-none absolute left-3.5 h-4 w-4 text-white/55" aria-hidden />
          <select
            value={sortValue}
            onChange={(e) => set({ order_by: e.target.value })}
            className={clsx(
              "h-10 cursor-pointer appearance-none rounded-full bg-white/[0.05] pl-10 pr-9 text-[13px] font-semibold text-white ring-1 ring-inset ring-white/10 transition-colors hover:bg-white/[0.09]",
              focusRing,
            )}
          >
            {SORT_OPTIONS.map((option) => (
              <option key={option.value} value={option.value} className="bg-ink-3 text-white">
                {option.label}
              </option>
            ))}
          </select>
          <ChevronDown className="pointer-events-none absolute right-3 h-4 w-4 text-white/55" aria-hidden />
        </label>

        {activeCount > 0 && (
          <button
            type="button"
            onClick={() => onChange(EMPTY_FILTERS)}
            className={clsx(
              "inline-flex h-10 shrink-0 items-center gap-2 rounded-full px-3.5 text-[13px] font-semibold text-white/65 transition-colors hover:bg-white/[0.06] hover:text-white sm:ml-auto",
              focusRing,
            )}
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden />
            Azzera filtri
            <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-white px-1.5 text-[11px] text-ink">
              {activeCount}
            </span>
          </button>
        )}
      </div>

      {/* Riga 2: generi a selezione multipla */}
      <div className="flex items-center gap-2">
        <button type="button" onClick={() => scrollGenres(-1)} aria-label="Generi precedenti" className={arrow}>
          <ChevronLeft className="h-4 w-4" aria-hidden />
        </button>
        <div
          ref={scroller}
          role="group"
          aria-label="Generi"
          className="-mx-5 flex flex-1 snap-x gap-2 overflow-x-auto scroll-smooth px-5 py-1 scroll-px-5 scrollbar-hide sm:mx-0 sm:px-1 sm:scroll-px-1 md:[mask-image:linear-gradient(to_right,transparent,black_16px,black_calc(100%-16px),transparent)] motion-reduce:scroll-auto"
        >
          <button
            type="button"
            aria-pressed={selectedGenres.length === 0}
            onClick={() => set({ generi: "" })}
            className={clsx(
              "h-9 shrink-0 snap-start rounded-full px-4 text-[13px] font-semibold transition-colors",
              selectedGenres.length === 0
                ? "bg-white text-black"
                : "bg-white/[0.05] text-white/70 ring-1 ring-inset ring-white/10 hover:bg-white/[0.1] hover:text-white",
              focusRing,
            )}
          >
            Tutti i generi
          </button>
          {genres.map((genre) => {
            const active = selectedGenres.includes(genre);
            return (
              <button
                key={genre}
                type="button"
                aria-pressed={active}
                onClick={() => toggleGenre(genre)}
                className={clsx(
                  "inline-flex h-9 shrink-0 snap-start items-center gap-1.5 rounded-full px-4 text-[13px] font-semibold transition-[background-color,color,transform] duration-200 active:scale-95 motion-reduce:transition-none",
                  active
                    ? "bg-white text-ink"
                    : "bg-white/[0.05] text-white/70 ring-1 ring-inset ring-white/10 hover:bg-white/[0.1] hover:text-white",
                  focusRing,
                )}
              >
                {active && <Check className="h-3.5 w-3.5" strokeWidth={3} aria-hidden />}
                {genre}
              </button>
            );
          })}
        </div>
        <button type="button" onClick={() => scrollGenres(1)} aria-label="Generi successivi" className={arrow}>
          <ChevronRight className="h-4 w-4" aria-hidden />
        </button>
      </div>

      {/* Generi selezionati: visibili anche se fuori dalla parte scorrevole */}
      {selectedGenres.length > 0 && (
        <ul className="flex flex-wrap gap-2" aria-label="Generi selezionati">
          {selectedGenres.map((genre) => (
            <li key={genre}>
              <button
                type="button"
                onClick={() => toggleGenre(genre)}
                aria-label={`Rimuovi il genere ${genre}`}
                className={clsx(
                  "inline-flex h-7 items-center gap-1.5 rounded-full bg-white/[0.08] pl-3 pr-2 text-xs font-medium text-white/85 ring-1 ring-inset ring-white/15 transition-colors hover:bg-white/[0.14]",
                  focusRing,
                )}
              >
                {genre}
                <X className="h-3.5 w-3.5" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
