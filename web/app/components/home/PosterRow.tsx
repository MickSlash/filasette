import { Suspense, type ReactNode } from "react";
import { Await, Link } from "@remix-run/react";
import clsx from "clsx";
import PosterCard, { PosterCardSkeleton } from "~/components/catalog/PosterCard";
import SectionHeader, { HOME_CONTAINER } from "~/components/home/SectionHeader";
import type { HomeCardItem } from "~/components/home/types";

/** Titoli mostrati per sezione: due righe da 5 su desktop */
const COUNT = 10;

// 5 per riga su desktop, 2 su telefono. Su tablet (4 per riga) le ultime due card restano
// nascoste, così si vedono due righe piene da 4 invece di una riga con 2 card sole
const GRID = "mt-6 grid grid-cols-2 gap-4 sm:grid-cols-4 sm:gap-5 lg:grid-cols-5";
const cell = (i: number) => clsx(i >= 8 && "sm:max-lg:hidden");

interface PosterRowProps {
  id: string;
  title: string;
  description?: string;
  eyebrow?: ReactNode;
  href: string;
  /** Promessa del loader (defer): mostra lo scheletro finché non arriva */
  items: Promise<HomeCardItem[]> | HomeCardItem[];
}

/** Sezione della homepage con 5 locandine per riga, scheletro durante il caricamento e stato vuoto. */
export default function PosterRow({ items, ...header }: PosterRowProps) {
  return (
    <section aria-labelledby={`${header.id}-title`} className={HOME_CONTAINER}>
      <SectionHeader {...header} />
      <Suspense
        fallback={
          <ul className={GRID} aria-busy="true">
            {Array.from({ length: COUNT }, (_, i) => (
              <li key={i} className={cell(i)}>
                <PosterCardSkeleton />
              </li>
            ))}
          </ul>
        }
      >
        <Await
          resolve={items}
          errorElement={<Empty href={header.href} />}
        >
          {(list) =>
            list.length ? (
              <ul className={GRID}>
                {list.slice(0, COUNT).map((item, i) => (
                  <li key={item.id} className={cell(i)}>
                    <PosterCard
                      href={item.href}
                      title={item.title}
                      poster={item.poster}
                      rating={item.rating}
                      year={item.year}
                      language={item.language}
                    />
                  </li>
                ))}
              </ul>
            ) : (
              <Empty href={header.href} />
            )
          }
        </Await>
      </Suspense>
    </section>
  );
}

function Empty({ href }: { href: string }) {
  return (
    <p className="mt-6 rounded-xl bg-white/[0.03] px-5 py-6 text-sm text-white/55 ring-1 ring-white/10">
      Non è stato possibile caricare questi titoli.{" "}
      <Link to={href} className="font-semibold text-white underline-offset-4 hover:underline">
        Apri il catalogo
      </Link>
    </p>
  );
}
