/**
 * Link video di un film, episodio o speciale (`streaming_link` delle API).
 * Il primo è quello di Filasette (senza `provider`); gli eventuali altri hanno
 * `provider` con un'etichetta già pronta da mostrare.
 */
export interface StreamingLink {
  link_embedded: string;
  provider?: string;
  /** Pagina da aprire in un iframe (es. PeerTube), non un file video per il player */
  iframe?: boolean;
}

/** Il link è un flusso HLS? (solo questi passano da hls.js; gli altri, es. .mp4, al video normale) */
export const isHlsUrl = (url: string) => /\.m3u8(?:$|[?#])/i.test(url) || url.toLowerCase().includes(".m3u8");
