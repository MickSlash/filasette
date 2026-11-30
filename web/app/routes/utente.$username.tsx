import { json, type LoaderFunctionArgs, type MetaFunction } from "@remix-run/node";
import { Link, useLoaderData, useRouteLoaderData } from "@remix-run/react";
import { CalendarDays, Palette } from "lucide-react";
import BadgeBoard from "~/components/badges/BadgeBoard";
import type { BadgeBoardData } from "~/components/badges/badges";
import FriendsSection, { FriendToggle } from "~/components/profile/FriendsSection";
import ListsSection from "~/components/lists/ListsSection";
import { defaultRecapYear, recapSeason } from "~/utils/recap";
import type { ListSummary } from "~/utils/lists";
import ProfileHero, { ProfileAmbient, themeStyle } from "~/components/profile/ProfileHero";
import ProfileMediaSection, { EmptyState, SectionTitle, type ProfileCard, type ProfileLists } from "~/components/profile/ProfileMediaSection";
import type { UserCard } from "~/routes/api.amici";
import { apiFetch } from "~/utils/lcApi.server";
import { getToken } from "~/utils/session.server";
import { parseCommentText } from "~/utils/text-parser";

type UserComment = { id: number; content_type: ProfileCard["kind"]; titolo: string; absolute_url: string; commento: string; data_commento: string };

type PublicProfile = {
  user: string;
  is_staff: boolean;
  /** Abbonato Premium (badge accanto al nome) */
  premium?: boolean;
  data_iscrizione: string;
  immagine_profilo: string | null;
  background_image: string | null;
  immagine_mini_profilo: string | null;
  bordo_profilo: string | null;
  colore_tema: string;
  biografia: string | null;
  preferiti: ProfileLists;
  visti: ProfileLists;
  da_guardare: ProfileLists;
  consigliati: ProfileCard[];
  amici: UserCard[];
  seguaci: number;
  amico: boolean;
  is_me: boolean;
  commenti: UserComment[];
  totale_commenti: number;
  badge: BadgeBoardData;
  liste: ListSummary[];
};

export const meta: MetaFunction<typeof loader> = ({ data }) =>
  data
    ? [
        { title: `${data.profile.user} | Filasette` },
        { name: "description", content: data.profile.biografia ?? `Il profilo di ${data.profile.user} su Filasette.` },
      ]
    : [{ title: "Utente non trovato | Filasette" }];

export async function loader({ params, request }: LoaderFunctionArgs) {
  const username = params.username ?? "";
  // Con il token l'API sa se chi guarda segue già l'utente (e se è il suo profilo)
  const token = await getToken(request);
  let response: Response;
  try {
    response = await apiFetch(`profilo/${encodeURIComponent(username)}/`, { token, signal: request.signal });
  } catch {
    throw new Response("Il profilo non è disponibile in questo momento.", { status: 502 });
  }
  if (response.status === 404) throw new Response("Utente non trovato", { status: 404 });
  if (!response.ok) throw new Response("Il profilo non è disponibile in questo momento.", { status: 502 });
  return json({ profile: (await response.json()) as PublicProfile, isLogged: Boolean(token) });
}

const dateFormat = new Intl.DateTimeFormat("it-IT", { day: "numeric", month: "long", year: "numeric" });
const DEFAULT_BIO = "Ciao! Sembra che questo utente non abbia ancora scritto una biografia. Ma sappiamo che c'è tanto da scoprire su di loro! ✨";

export default function PublicProfilePage() {
  const { profile, isLogged } = useLoaderData<typeof loader>();
  const root = useRouteLoaderData<{ user?: { user?: string } | null }>("root");
  const isMe = profile.is_me || root?.user?.user === profile.user;
  const explore = { to: "/film", label: "Esplora contenuti" };

  return (
    <main className="relative isolate min-h-[100svh] text-white" style={themeStyle(profile.colore_tema)}>
      <ProfileAmbient background={profile.background_image ?? profile.immagine_mini_profilo} themeName={profile.colore_tema} />

      {/* Colonna centrale scura sopra lo sfondo, come nel vecchio profilo */}
      <div className="mx-auto min-h-[100svh] w-full max-w-7xl overflow-x-clip bg-ink-2/90 pb-24 shadow-2xl shadow-black/60">
        <ProfileHero
          username={profile.user}
          avatar={profile.immagine_profilo}
          border={profile.bordo_profilo}
          cover={profile.immagine_mini_profilo}
          themeName={profile.colore_tema}
          isStaff={profile.is_staff}
          premium={profile.premium === true}
          badge={profile.badge.vetrina}
          bio={profile.biografia || DEFAULT_BIO}
          meta={
            <span className="inline-flex items-center gap-1.5">
              <CalendarDays className="h-3.5 w-3.5" aria-hidden />
              Su Filasette dal {dateFormat.format(new Date(profile.data_iscrizione))}
            </span>
          }
          actions={
            isMe ? (
              <Link
                to="/profilo"
                className="inline-flex h-10 items-center gap-1.5 rounded-full bg-white/[0.08] px-5 text-sm font-semibold text-white ring-1 ring-inset ring-white/15 transition hover:bg-white/[0.16]"
              >
                <Palette className="h-4 w-4" aria-hidden />
                Personalizza
              </Link>
            ) : isLogged ? (
              <FriendToggle user={profile.user} friend={profile.amico} />
            ) : null
          }
        />

        <div className="mt-16 space-y-14 px-4 sm:px-8">
          {/* Da dicembre a gennaio: invito al riepilogo dell'anno */}
          {isMe && recapSeason() && (
            <Link
              to="/riepilogo"
              className="group flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-[linear-gradient(110deg,#6366f1,#8b5cf6_50%,#06b5d4)] p-[1px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
            >
              <span className="flex w-full flex-wrap items-center justify-between gap-4 rounded-[15px] bg-ink-2/90 px-6 py-5">
                <span>
                  <span className="block text-[12px] font-semibold uppercase tracking-[0.2em] text-white/55">È uscito</span>
                  <span className="mt-1 block font-display text-2xl font-semibold text-white">Il tuo {defaultRecapYear()} su Filasette</span>
                </span>
                <span className="inline-flex h-11 items-center rounded-xl bg-white px-5 text-sm font-semibold text-ink transition group-hover:bg-white/90">Guardalo</span>
              </span>
            </Link>
          )}
          <BadgeBoard board={profile.badge} isMe={isMe} />
          <ProfileMediaSection
            id="preferiti"
            title="Preferiti"
            lists={profile.preferiti}
            emptyMessage={isMe ? "Sembra che la tua lista dei preferiti sia ancora vuota. Inizia a riempirla con i tuoi contenuti preferiti!" : "Ancora nessun preferito."}
            emptyAction={explore}
          />
          <ProfileMediaSection
            id="visti"
            title="Visti"
            lists={profile.visti}
            emptyMessage={isMe ? "Non hai guardato nulla di recente. Dai un'occhiata e inizia un nuovo viaggio!" : "Nessun titolo visto per intero."}
            emptyAction={explore}
          />
          <ProfileMediaSection
            id="da-guardare"
            title="Da guardare"
            lists={profile.da_guardare}
            emptyMessage={isMe ? "Non c'è nulla nella tua lista da guardare. Trova qualcosa che ti ispiri!" : "La lista da guardare è vuota."}
            emptyAction={explore}
          />
          <ListsSection lists={profile.liste ?? []} isMe={isMe} />
          <ProfileMediaSection
            id="consigliati"
            title={isMe ? "Consigliati per te" : "In linea con i suoi gusti"}
            items={profile.consigliati}
            emptyMessage={
              isMe
                ? "Non ci sono suggerimenti disponibili. Aggiungi tre o più contenuti ai tuoi preferiti e scopri nuovi contenuti!"
                : "Servono almeno tre preferiti per i suggerimenti."
            }
            emptyAction={explore}
          />
          <FriendsSection friends={profile.amici} isMe={isMe} />
          <section aria-labelledby="commenti-title" id="commenti" className="scroll-mt-24">
            <SectionTitle id="commenti-title" count={profile.totale_commenti}>
              Ultimi commenti
            </SectionTitle>
            {profile.commenti.length === 0 ? (
              <EmptyState message={isMe ? "Non hai ancora commentato nessun titolo." : "Nessun commento per ora."} />
            ) : (
              <ul className="grid gap-4 md:grid-cols-2">
                {profile.commenti.map((c) => (
                  <li key={`${c.content_type}-${c.id}`} className="rounded-xl bg-white/[0.05] p-5 shadow-lg ring-1 ring-white/[0.06] transition hover:bg-white/[0.07] hover:ring-[color-mix(in_srgb,var(--accent)_45%,transparent)]">
                    <div className="flex items-baseline justify-between gap-3">
                      <Link to={`${c.absolute_url}#commenti`} prefetch="intent" className="truncate font-semibold text-white transition hover:text-[color:var(--accent)]">
                        {c.titolo}
                      </Link>
                      <time dateTime={c.data_commento} className="shrink-0 text-xs text-white/40">
                        {dateFormat.format(new Date(c.data_commento))}
                      </time>
                    </div>
                    <div className="mt-2 line-clamp-6 text-[15px] leading-relaxed text-white/75">{parseCommentText(c.commento, { compact: true })}</div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </main>
  );
}
