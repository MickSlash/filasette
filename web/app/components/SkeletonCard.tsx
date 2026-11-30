import { CatalogCardSkeleton } from "~/components/catalog/CatalogCard";

/** Segnaposto della lista del catalogo, con le stesse proporzioni di MediaContent. */
function SkeletonGrid() {
  return (
    <div className="mx-auto w-full max-w-page flex-1 px-5 pb-24 pt-4 sm:px-8 lg:px-12" aria-busy="true" aria-label="Caricamento catalogo">
      <div className="mb-4 flex items-baseline justify-between">
        <div className="skeleton h-7 w-48" />
        <div className="skeleton h-4 w-20" />
      </div>
      <div className="-mx-5 mb-10 space-y-3 border-y border-line px-5 py-3 sm:-mx-8 sm:px-8 lg:-mx-12 lg:px-12">
        <div className="flex gap-3">
          <div className="skeleton h-10 w-64 rounded-full" />
          <div className="skeleton h-10 w-48 rounded-full" />
        </div>
        <div className="flex gap-2 overflow-hidden">
          {Array.from({ length: 10 }, (_, i) => (
            <div key={i} className="skeleton h-9 w-24 shrink-0 rounded-full" />
          ))}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-x-4 gap-y-9 sm:grid-cols-3 sm:gap-x-6 md:grid-cols-4 lg:grid-cols-5 2xl:grid-cols-6">
        {Array.from({ length: 12 }, (_, i) => (
          <CatalogCardSkeleton key={i} />
        ))}
      </div>
    </div>
  );
}

export default SkeletonGrid;
