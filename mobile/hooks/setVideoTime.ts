import { getProgress, saveProgress } from "../services/api-services";
import { Progresso } from "../types/types";

export interface VideoTarget {
  tipo: string;        // film | serietv | anime
  media_id: number;    // id del film o del titolo (anime, serie)
  object_id: number;   // id del film, dell'episodio o dello speciale
  speciale: boolean;
}

// Avanzamento salvato sul server per il film, l'episodio o lo speciale
const getVideoTime = async (target: VideoTarget): Promise<Progresso | null | undefined> => {
  try {
    const res = await getProgress(target.tipo, target.media_id).get_data();
    if (target.tipo === "film") return res.film;
    const list = target.speciale ? res.speciali : res.episodi;
    return list?.[String(target.object_id)];
  } catch (error) {
  }
}

// POST /api/progresso/: l'API crea o aggiorna la riga (sotto i 10 secondi non salva nulla)
const setVideoTime = async (target: VideoTarget, tempo: number, videoDuration: number) => {
  try {
    const res = await saveProgress.post_data({
      tipo: target.tipo,
      id: target.object_id,
      speciale: target.speciale,
      tempo: tempo,
      durata: videoDuration,
    });
    return res;
  } catch (error) {
  }
};

export { getVideoTime, setVideoTime }
