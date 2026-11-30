# API di Filasette. L'immagine contiene solo il binario e ffmpeg (miniature degli episodi dal video).
FROM rust:1.86-bookworm AS build
WORKDIR /src
COPY . .
RUN cargo build --release --locked

FROM debian:bookworm-slim
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates ffmpeg \
    && rm -rf /var/lib/apt/lists/* \
    && useradd --uid 1000 --create-home app \
    && mkdir -p /app/media /app/media-cache \
    && chown -R app:app /app
# Avatar e sfondo predefiniti dei profili (default/ nei media, vedi accounts::create_user): segnaposto
# neutri generati con ffmpeg. Un volume nuovo montato su /app/media li riceve da qui.
RUN mkdir -p /app/media/default \
    && ffmpeg -loglevel error -f lavfi -i "gradients=s=400x400:c0=0x3a4256:c1=0x1b1f2a:x0=0:y0=0:x1=400:y1=400:speed=0.00001" \
        -frames:v 1 /app/media/default/default.png \
    && ffmpeg -loglevel error -f lavfi -i "gradients=s=1920x1080:c0=0x1d2433:c1=0x0b0d12:x0=0:y0=0:x1=1920:y1=1080:speed=0.00001" \
        -frames:v 1 -q:v 3 /app/media/default/Doom.jpeg \
    && chown -R app:app /app/media
COPY --from=build /src/target/release/filasette /usr/local/bin/filasette
WORKDIR /app
USER app
ENV BIND=0.0.0.0:8080 MEDIA_ROOT=/app/media THUMB_CACHE_DIR=/app/media-cache/img
EXPOSE 8080
CMD ["filasette", "serve"]
