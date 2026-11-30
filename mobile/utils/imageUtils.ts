/**
 * Punto unico per trasformare gli URL delle immagini (oggi li restituisce così come sono:
 * gli URL locali dell'API sono già corretti dal client API, vedi services/config.ts)
 */
export const transformImageUrl = (url: string | undefined | null): string => {
  if (!url) return url || '';
  return url;
};

/**
 * Batch transform per oggetti con multiple immagini
 */
export const transformMediaImages = (media: any) => {
  if (!media) return media;
  
  return {
    ...media,
    ...(media.immagine_poster && { immagine_poster: transformImageUrl(media.immagine_poster) }),
    ...(media.immagine_copertina && { immagine_copertina: transformImageUrl(media.immagine_copertina) }),
    ...(media.immagine_sfondo && { immagine_sfondo: transformImageUrl(media.immagine_sfondo) }),
    ...(media.immagine_profilo && { immagine_profilo: transformImageUrl(media.immagine_profilo) }),
    ...(media.background_image && { background_image: transformImageUrl(media.background_image) }),
  };
};
