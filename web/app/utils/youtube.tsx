// Trailer su YouTube (es. quelli importati da TMDB): i trailer del sito sono flussi HLS,
// questi si mostrano con il player di YouTube in modalità privacy avanzata.

/** Id del video da un link YouTube (watch, youtu.be, embed, shorts), oppure null. */
export function youtubeId(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^www\.|^m\./, "");
    let id: string | null = null;
    if (host === "youtu.be") id = u.pathname.slice(1);
    else if (host === "youtube.com" || host === "youtube-nocookie.com") {
      id = u.searchParams.get("v") ?? u.pathname.match(/^\/(?:embed|shorts|v)\/([^/?]+)/)?.[1] ?? null;
    }
    return id && /^[\w-]{6,20}$/.test(id) ? id : null;
  } catch {
    return null;
  }
}

/** Player di YouTube a tutta area (il contenitore decide le proporzioni). */
export function YouTubeEmbed({ id, title, autoPlay = false, muted = false, controls = true }: { id: string; title: string; autoPlay?: boolean; muted?: boolean; controls?: boolean }) {
  const params = new URLSearchParams({
    rel: "0",
    modestbranding: "1",
    playsinline: "1",
    autoplay: autoPlay ? "1" : "0",
    mute: muted ? "1" : "0",
    controls: controls ? "1" : "0",
  });
  return (
    <iframe
      src={`https://www.youtube-nocookie.com/embed/${id}?${params}`}
      title={title}
      allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
      allowFullScreen
      referrerPolicy="strict-origin-when-cross-origin"
      className="h-full w-full border-0 bg-black"
    />
  );
}
