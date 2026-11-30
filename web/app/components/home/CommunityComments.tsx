import BadgeMedal from "~/components/badges/BadgeMedal";
import { memo, useMemo } from "react";
import { Link } from "@remix-run/react";
import clsx from "clsx";
import type { HomeComment } from "~/components/home/types";
import AnimatedBackground from "~/components/comments/AnimatedBackground";
import { BorderedPhoto } from "~/components/profile/ProfileAvatar";
import { parseCommentText } from "~/utils/text-parser";

const CommentCard = memo(function CommentCard({ comment, hidden }: { comment: HomeComment; hidden: boolean }) {
  return (
    <article
      aria-hidden={hidden || undefined}
      className="group relative w-[min(85vw,420px)] shrink-0 overflow-hidden rounded-3xl border border-white/20 bg-gradient-to-br from-white/10 to-white/5 p-6 shadow-2xl backdrop-blur-xl transition-colors duration-300 hover:border-white/30 hover:bg-white/15 sm:p-7"
    >
      {comment.animatedBackground && <AnimatedBackground src={comment.animatedBackground} />}

      <div className="relative z-10 mb-5 flex items-start gap-4">
        <div className="relative h-14 w-14 shrink-0">
          {comment.border && comment.avatar ? (
            // Foto nel foro del bordo, come nel profilo
            <BorderedPhoto src={comment.avatar} border={comment.border} />
          ) : (
            <div className="relative h-full w-full overflow-hidden border-2 border-white/20 shadow-lg">
              {comment.avatar ? (
                <img src={comment.avatar} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" />
              ) : (
                <div className="flex h-full w-full items-center justify-center bg-white/10 font-bold uppercase text-white/70">{comment.user[0]}</div>
              )}
            </div>
          )}
        </div>

        <div className="min-w-0 flex-1">
          <div className="mb-1 flex min-w-0 items-center gap-2">
            <Link
              to={`/utente/${encodeURIComponent(comment.user)}`}
              tabIndex={hidden ? -1 : undefined}
              className="block truncate text-lg font-bold text-white hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
            >
              {comment.user}
            </Link>
            {comment.badge && <BadgeMedal badge={comment.badge} size={20} />}
          </div>
          <p className="text-sm text-white/70">
            ha scritto un commento su <span className="font-semibold text-accent">{comment.mediaTitle}</span>
          </p>
        </div>
      </div>

      <p className="relative z-10 line-clamp-3 text-base leading-relaxed text-white/90">“{parseCommentText(comment.text, { compact: true })}”</p>
    </article>
  );
});

/**
 * Riga che scorre all'infinito: la lista è ripetuta 3 volte e l'animazione la sposta di un terzo.
 * Si ferma al passaggio del mouse o con il focus da tastiera; con "riduci movimento" diventa
 * una riga statica scorrevole a mano.
 */
const ScrollingRow = memo(function ScrollingRow({ comments, reverse, seconds }: { comments: HomeComment[]; reverse?: boolean; seconds: number }) {
  const tripled = useMemo(() => [...comments, ...comments, ...comments], [comments]);

  return (
    <div className="relative overflow-hidden py-4 motion-reduce:overflow-x-auto motion-reduce:scrollbar-hide">
      <div
        className={clsx(
          "flex w-max gap-6 px-6 [will-change:transform] hover:[animation-play-state:paused] focus-within:[animation-play-state:paused] motion-reduce:animate-none",
          reverse ? "animate-marquee-reverse" : "animate-marquee",
        )}
        style={{ animationDuration: `${seconds}s` }}
      >
        {tripled.map((comment, i) => (
          // Le copie servono solo all'effetto: i lettori di schermo leggono la prima
          <CommentCard key={`${comment.id}-${i}`} comment={comment} hidden={i >= comments.length} />
        ))}
      </div>
    </div>
  );
});

/** "Cosa dicono i fan": gli ultimi commenti pubblici della community. */
export default function CommunityComments({ comments }: { comments: HomeComment[] }) {
  const [first, second] = useMemo(() => {
    const middle = Math.ceil(comments.length / 2);
    return [comments.slice(0, middle), comments.slice(middle)];
  }, [comments]);

  if (!comments.length) return null;

  return (
    <section aria-labelledby="community-title">
      <div className="mx-auto w-full max-w-page px-5 sm:px-8 lg:px-12">
        <span className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">Community</span>
        <h2 id="community-title" className="mt-2 font-display text-[1.6rem] font-semibold leading-tight tracking-[-0.02em] text-white sm:text-[2rem]">
          Cosa dicono i fan
        </h2>
        <p className="mt-1.5 max-w-2xl text-sm text-white/55 sm:text-[15px]">Gli ultimi commenti lasciati sulle pagine dei titoli.</p>
      </div>

      <div className="relative mt-4">
        <div className="pointer-events-none absolute inset-y-0 left-0 z-20 w-16 bg-gradient-to-r from-ink via-ink/80 to-transparent sm:w-40" />
        <div className="pointer-events-none absolute inset-y-0 right-0 z-20 w-16 bg-gradient-to-l from-ink via-ink/80 to-transparent sm:w-40" />
        <ScrollingRow comments={first} seconds={80} />
        {second.length > 0 && <ScrollingRow comments={second} reverse seconds={90} />}
      </div>
    </section>
  );
}
