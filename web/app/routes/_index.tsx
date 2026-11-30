import { Suspense, type ReactNode } from "react";
import { defer, type LoaderFunctionArgs, type MetaFunction } from "@remix-run/node";
import { Await, Link, useLoaderData } from "@remix-run/react";
import { MotionConfig, motion } from "framer-motion";
import clsx from "clsx";
import HeroHomepage from "~/components/HeroHomepage";
import Footer from "~/components/Footer";
import PosterRow from "~/components/home/PosterRow";
import LatestReleases from "~/components/home/LatestReleases";
import CommunityComments from "~/components/home/CommunityComments";
import GenreRow from "~/components/home/GenreRow";
import ContinueRow from "~/components/home/ContinueRow";
import { detailLinks } from "~/components/detail/MediaDetailPage";
import { primaryButtonClass, secondaryButtonClass } from "~/components/detail/DetailActions";
import { getContinueWatching, getFeatured, getLatestComments, getRow } from "~/utils/homeData.server";
import { getToken } from "~/utils/session.server";
import { pageMeta, siteStructuredData } from "~/utils/seo";

export const links = detailLinks;

const TITLE = "FILASETTE — Film, serie TV e anime";
const DESCRIPTION =
  "Scopri anime, film e serie TV su Filasette: titoli di tendenza, ultimi arrivi e commenti della community. Dati di TMDB.";

export const meta: MetaFunction<typeof loader> = ({ data, matches }) => {
  const image = data?.hero.find((item) => item.backdrop)?.backdrop;
  return pageMeta({ matches, title: TITLE, description: DESCRIPTION, path: "/", image, structured: siteStructuredData(matches) });
};

export const loader = async ({ request }: LoaderFunctionArgs) => {
  // L'intestazione è visibile subito: la attendiamo. Le righe sotto arrivano in streaming.
  const [hero, token] = await Promise.all([getFeatured("visualizzazioni", 6), getToken(request)]);
  return defer({
    hero,
    continua: getContinueWatching(token),
    anime: getRow("anime", "order_by=popular", 10),
    film: getRow("film", "order_by=popular", 10),
    serietv: getRow("serietv", "order_by=-data_uscita", 10),
    latest: getFeatured("creato_in_data", 6),
    comments: getLatestComments(),
  });
};

/** Comparsa leggera della sezione quando entra nello schermo (una sola volta). */
function SectionReveal({ children }: { children: ReactNode }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "0px 0px -80px 0px" }}
      transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
    >
      {children}
    </motion.div>
  );
}

/** Se l'API dei titoli in evidenza non risponde, la pagina resta comunque navigabile. */
function FallbackHero() {
  return (
    <section className="mx-auto w-full max-w-page px-5 pb-6 pt-32 sm:px-8 lg:px-12 lg:pt-40">
      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">Filasette</p>
      <p className="mt-3 max-w-2xl font-display text-3xl font-bold tracking-tight text-white sm:text-5xl">
        Anime, film e serie TV
      </p>
      <div className="mt-7 flex flex-wrap gap-3">
        <Link to="/anime" prefetch="intent" className={clsx(primaryButtonClass, "h-12 px-6 text-[15px]")}>
          Esplora gli anime
        </Link>
        <Link to="/film" prefetch="intent" className={secondaryButtonClass}>
          Film
        </Link>
        <Link to="/serietv" prefetch="intent" className={secondaryButtonClass}>
          Serie TV
        </Link>
      </div>
    </section>
  );
}

export default function Index() {
  const { hero, continua, anime, film, serietv, latest, comments } = useLoaderData<typeof loader>();

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen bg-ink text-white">
        <main>
          <h1 className="sr-only">{TITLE}</h1>
          {hero.length ? <HeroHomepage slides={hero} /> : <FallbackHero />}

          <div className="space-y-16 pb-20 pt-6 sm:space-y-20 sm:pt-8">
            {/* Solo per chi ha fatto l'accesso e ha qualcosa a metà */}
            <Suspense fallback={null}>
              <Await resolve={continua} errorElement={null}>
                {(items) => <ContinueRow items={items} />}
              </Await>
            </Suspense>
            <PosterRow
              id="anime-tendenza"
              title="Anime di tendenza"
              description="I più visti della community in questo momento."
              href="/anime?order_by=popular"
              items={anime}
            />
            <SectionReveal>
              <PosterRow
                id="film-popolari"
                title="Film popolari"
                description="I film più guardati su Filasette."
                href="/film?order_by=popular"
                items={film}
              />
            </SectionReveal>
            <Suspense fallback={null}>
              <Await resolve={latest} errorElement={null}>
                {(items) => (
                  <SectionReveal>
                    <LatestReleases items={items} />
                  </SectionReveal>
                )}
              </Await>
            </Suspense>
            <SectionReveal>
              <GenreRow />
            </SectionReveal>
            <SectionReveal>
              <PosterRow
                id="serie-tv"
                title="Nuove serie TV"
                description="Le serie uscite più di recente."
                href="/serietv?order_by=-data_uscita"
                items={serietv}
              />
            </SectionReveal>
            <Suspense fallback={null}>
              <Await resolve={comments} errorElement={null}>
                {(list) => (
                  <SectionReveal>
                    <CommunityComments comments={list} />
                  </SectionReveal>
                )}
              </Await>
            </Suspense>
          </div>
        </main>
        <Footer />
      </div>
    </MotionConfig>
  );
}
