// Indirizzo dell'API di Filasette (backend Rust). Si imposta con EXPO_PUBLIC_API_URL
// (vedi .env.example); il valore predefinito è il computer host visto dall'emulatore Android.
export const API_URL = (process.env.EXPO_PUBLIC_API_URL || "http://10.0.2.2:8080/api").replace(/\/+$/, "");

const API_ORIGIN = API_URL.replace(/^(https?:\/\/[^/]+).*$/, "$1");
const LOCAL_ORIGIN = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?(?=\/)/;

// In sviluppo l'API costruisce gli URL dei file caricati con il proprio host (es. localhost),
// che sul telefono o sull'emulatore non è raggiungibile: si usa l'host di EXPO_PUBLIC_API_URL.
export const fixMediaUrl = (url: string) => url.replace(LOCAL_ORIGIN, API_ORIGIN);

export const fixMediaUrls = <T>(value: T): T => {
  if (typeof value === "string") return fixMediaUrl(value) as T;
  if (Array.isArray(value)) return value.map(fixMediaUrls) as T;
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value)) out[key] = fixMediaUrls(item);
    return out as T;
  }
  return value;
};
