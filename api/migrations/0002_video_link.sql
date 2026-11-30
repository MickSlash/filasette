-- Link dei video: nel catalogo resta l'URL del player (`/video/<id>/`), qui il link vero
-- (es. un `.m3u8`). Vedi src/streaming.rs.
CREATE TABLE video_link (
    id text PRIMARY KEY,
    titolo text NOT NULL DEFAULT '',
    url text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);
