"""Prova completa di account e admin contro l'API in esecuzione (database di sviluppo).

Uso:  python tests/integration_check.py [http://localhost:8080]
Legge STAFF_PASSWORD (e DEV_STAFF_USERNAME, predefinito demo-admin) dal file .env; serve il catalogo demo
(scripts/seed_demo.py), da cui usa l'anime cowboy-bebop.
Crea un utente e un film di prova: alla fine li cancella con `docker compose exec`.
"""
import io
import json
import secrets
import struct
import subprocess
import sys
import urllib.error
import urllib.request
import zlib
from pathlib import Path

BASE = (sys.argv[1] if len(sys.argv) > 1 else "http://localhost:8080").rstrip("/")
API = BASE + "/api"
# .env nella cartella dell'API oppure in quella del progetto (come dotenvy)
ROOT = Path(__file__).parent.parent
ENV_FILE = next((p for p in (ROOT / ".env", ROOT.parent / ".env") if p.exists()), ROOT / ".env")
ENV = dict(
    line.split("=", 1) for line in ENV_FILE.read_text(encoding="utf-8").splitlines()
    if "=" in line and not line.lstrip().startswith("#")
)
# Database del docker-compose.yml di sviluppo
PSQL = ["docker", "compose", "exec", "-T", "postgres", "psql", "-q", "-U", "filasette", "-d", "filasette"]
failures = 0


def check(label, condition, detail=""):
    global failures
    print(f"{'OK ' if condition else 'ERR'} {label}" + (f"  ({detail})" if detail and not condition else ""))
    failures += not condition


def request(method, path, token=None, data=None, json_body=None, multipart=None):
    headers = {}
    body = None
    if token:
        headers["Authorization"] = f"Token {token}"
    if json_body is not None:
        body = json.dumps(json_body).encode()
        headers["Content-Type"] = "application/json"
    elif multipart is not None:
        boundary = "----lc" + secrets.token_hex(8)
        buf = io.BytesIO()
        for name, value in multipart:
            buf.write(f"--{boundary}\r\n".encode())
            if isinstance(value, tuple):
                filename, content = value
                buf.write(f'Content-Disposition: form-data; name="{name}"; filename="{filename}"\r\nContent-Type: image/png\r\n\r\n'.encode())
                buf.write(content)
            else:
                buf.write(f'Content-Disposition: form-data; name="{name}"\r\n\r\n{value}'.encode())
            buf.write(b"\r\n")
        buf.write(f"--{boundary}--\r\n".encode())
        body = buf.getvalue()
        headers["Content-Type"] = f"multipart/form-data; boundary={boundary}"
    elif data is not None:
        body = "&".join(f"{k}={urllib.request.quote(str(v))}" for k, v in data.items()).encode()
        headers["Content-Type"] = "application/x-www-form-urlencoded"
    req = urllib.request.Request(path if path.startswith("http") else API + path, data=body, method=method, headers=headers)
    try:
        with urllib.request.urlopen(req) as response:
            raw = response.read()
            return response.status, raw, response.headers
    except urllib.error.HTTPError as err:
        return err.code, err.read(), err.headers


def js(raw):
    return json.loads(raw.decode("utf-8")) if raw else None


def png(width, height, color):
    """PNG a tinta unita, senza librerie esterne."""
    row = b"\x00" + bytes(color) * width
    data = zlib.compress(row * height)
    chunk = lambda tag, payload: struct.pack(">I", len(payload)) + tag + payload + struct.pack(">I", zlib.crc32(tag + payload) & 0xFFFFFFFF)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0)) + chunk(b"IDAT", data) + chunk(b"IEND", b"")


# ---------- Registrazione e login ----------
username = "prova_" + secrets.token_hex(3)
password = "Password-" + secrets.token_hex(4)
status, raw, _ = request("POST", "/auth/register/", json_body={"username": username, "email": f"{username}@example.test", "password": password})
user_token = (js(raw) or {}).get("token")
check("registrazione nuovo utente → 201 con token", status == 201 and user_token and len(user_token) == 40, raw[:200])

status, raw, _ = request("POST", "/auth/register/", json_body={"username": username.upper(), "email": "altro@example.test", "password": password})
check("username già usato (maiuscole diverse) → 400 sul campo username", status == 400 and "username" in (js(raw) or {}), raw[:200])

status, raw, _ = request("POST", "/auth/register/", json_body={"username": "x", "email": "non-una-email", "password": "123"})
errors = js(raw) or {}
check("dati non validi → errori per username, email e password", status == 400 and {"username", "email", "password"} <= set(errors), raw[:300])

status, raw, _ = request("POST", "/api-token-auth/", data={"username": username, "password": "sbagliata"})
check("login con password sbagliata (form) → 400", status == 400 and "non_field_errors" in (js(raw) or {}), raw[:200])

status, raw, _ = request("POST", "/api-token-auth/", data={"username": username, "password": password})
check("login corretto (form, come l'app) → stesso token", status == 200 and js(raw).get("token") == user_token, raw[:200])

status, raw, _ = request("GET", "/my_profile/", token=user_token)
profile = js(raw) or {}
check("profilo con token → username e niente Premium", status == 200 and profile.get("user") == username and "isPremium" not in profile and profile.get("is_staff") is False, raw[:300])
check("immagine profilo predefinita", (profile.get("immagine_profilo") or "").endswith("default/default.png"), profile.get("immagine_profilo"))

status, _, _ = request("GET", "/my_profile/")
check("profilo senza token → 401", status == 401)

# ---------- Preferiti ----------
status, raw, _ = request("GET", "/anime/cowboy-bebop/")
anime = js(raw)
status, raw, _ = request("POST", "/my_profile/add_to_favorites/", token=user_token, json_body={"media_type": "anime", "media_id": anime["id"]})
check("aggiunta ai preferiti → 200", status == 200, raw[:200])
status, raw, headers = request("GET", "/anime/cowboy-bebop/", token=user_token)
check("dettaglio da loggato → is_favorite true, risposta privata", js(raw)["is_favorite"] is True and "private" in headers.get("Cache-Control", ""))
status, raw, headers = request("GET", "/anime/cowboy-bebop/")
check("dettaglio da anonimo → is_favorite false, risposta pubblica", js(raw)["is_favorite"] is False and "public" in headers.get("Cache-Control", ""))
status, raw, _ = request("GET", "/my_profile/favorites/", token=user_token)
favs = js(raw) or {}
check("elenco preferiti contiene l'anime", [a["id"] for a in favs.get("anime", [])] == [anime["id"]], raw[:200])
request("POST", "/my_profile/remove_from_favorites/", token=user_token, json_body={"media_type": "anime", "media_id": anime["id"]})
status, raw, _ = request("GET", "/anime/cowboy-bebop/", token=user_token)
check("rimozione dai preferiti → is_favorite false", js(raw)["is_favorite"] is False)

# ---------- Admin ----------
status, _, _ = request("GET", "/admin/generi/film/", token=user_token)
check("admin con utente normale → 403", status == 403)
status, _, _ = request("GET", "/admin/generi/film/")
check("admin senza token → 401", status == 401)

status, raw, _ = request("POST", "/api-token-auth/", json_body={"username": ENV.get("DEV_STAFF_USERNAME", "demo-admin"), "password": ENV["STAFF_PASSWORD"]})
staff_token = (js(raw) or {}).get("token")
check("login dello staff", status == 200 and staff_token, raw[:200])
status, raw, _ = request("GET", "/admin/generi/film/", token=staff_token)
genres = js(raw) or []
check("generi dei film per l'admin", status == 200 and len(genres) > 5, raw[:200])

status, raw, _ = request("GET", "/film/")
count_before = js(raw)["count"]

title = "Film di prova " + secrets.token_hex(2)
fields = [
    ("titolo", title),
    ("descrizione", "Descrizione del film di prova."),
    ("voto", "8,5"),
    ("data_uscita", "2026"),
    ("durata", "120 min"),
    ("lingua", "ITA"),
    ("eta_consigliata", "14+"),
    ("qualita_video", "FULL HD"),
    ("trailer", "https://example.test/trailer"),
    ("generi", str(genres[0]["id"])),
    ("generi", str(genres[1]["id"])),
    ("streaming_url", "https://video.example.com/Film/Prova/prova.m3u8"),
    ("poster", ("poster.png", png(1200, 1800, (200, 40, 80)))),
    ("background", ("sfondo.png", png(2560, 1440, (20, 40, 160)))),
    ("screenshots", ("s1.png", png(800, 450, (10, 200, 10)))),
    ("screenshots", ("s2.png", png(800, 450, (200, 200, 10)))),
]
status, raw, _ = request("POST", "/admin/film/", token=staff_token, multipart=fields)
created = js(raw) or {}
check("creazione film dall'admin → 201", status == 201 and created.get("titolo") == title, raw[:300])

if status == 201:
    poster_url = created["immagine_poster"]
    check("poster salvato come .webp", poster_url.endswith(".webp"), poster_url)
    st, img, hdr = request("GET", poster_url)
    check("poster servito ed è un file WebP", st == 200 and img[:4] == b"RIFF" and img[8:12] == b"WEBP", f"{st} {img[:12]!r}")
    width, height = struct.unpack("<I", img[24:27] + b"\x00")[0] + 1, struct.unpack("<I", img[27:30] + b"\x00")[0] + 1
    if img[12:16] == b"VP8X":
        check("poster ridimensionato a 800×1200", (width, height) == (800, 1200), f"{width}x{height}")
    check("sfondo e 2 screenshot in WebP", created["immagine_background"].endswith(".webp") and len(created["immagini_screenshot"]) == 2
          and all(s["immagini"].endswith(".webp") for s in created["immagini_screenshot"]))
    check("voto 8,5 salvato come 8.5", created["voto"] == 8.5, created.get("voto"))
    check("generi collegati", sorted(g["id"] for g in created["genere"]) == sorted([genres[0]["id"], genres[1]["id"]]))
    check("link video creato e pubblico", created["streaming_link"] == [{"link_embedded": "https://video.example.com/Film/Prova/prova.m3u8"}], created.get("streaming_link"))
    check("slug dal titolo", created["slug"] == title.lower().replace(" ", "-"), created.get("slug"))

    status, raw, _ = request("GET", "/film/")
    check("cache invalidata: la lista conta il nuovo film", js(raw)["count"] == count_before + 1, f"{count_before} → {js(raw)['count']}")
    status, raw, _ = request("GET", f"/film/{created['slug']}/")
    check("dettaglio pubblico del nuovo film", status == 200 and js(raw)["id"] == created["id"])

    status, raw, _ = request("POST", "/admin/film/", token=staff_token, multipart=[("titolo", title), ("descrizione", "Copia"),
                                                                                       ("bozza", "on"), ("poster", ("p.png", png(300, 450, (1, 2, 3))))])
    copy = js(raw) or {}
    check("stesso titolo → slug con suffisso casuale", status == 201 and copy.get("slug", "").startswith(created["slug"] + "-"), raw[:200])
    status, _, _ = request("GET", f"/film/{copy.get('slug')}/")
    check("la bozza non è visibile agli anonimi", status == 404)
    status, _, _ = request("GET", f"/film/{copy.get('slug')}/", token=staff_token)
    check("la bozza è visibile allo staff", status == 200)

status, raw, _ = request("POST", "/admin/film/", token=staff_token, multipart=[("titolo", "Senza poster")])
check("film senza poster né descrizione → 400 con errori per campo", status == 400 and {"poster", "descrizione"} <= set(js(raw) or {}), raw[:200])
status, raw, _ = request("POST", "/admin/film/", token=staff_token, multipart=[("titolo", "Poster finto"), ("descrizione", "x"),
                                                                                   ("poster", ("finto.png", b"non sono un'immagine"))])
check("file che non è un'immagine → 400 sul poster", status == 400 and "poster" in (js(raw) or {}), raw[:200])

# ---------- Admin: ricerca, modifica ed eliminazione ----------
def media_files():
    root = Path(__file__).parent.parent / "media"
    return {p.relative_to(root).as_posix() for p in root.glob("*/*/*/*.webp")}


def link_count(titolo_like):
    out = subprocess.run(PSQL + ["-At", "-c", f"SELECT count(*) FROM video_link WHERE titolo LIKE '{titolo_like}'"],
                         capture_output=True, text=True)
    return int(out.stdout.strip() or 0)


def login_token(name, pwd):
    return js(request("POST", "/api-token-auth/", json_body={"username": name, "password": pwd})[1])["token"]


if created:
    status, raw, _ = request("GET", "/admin/film/?q=" + urllib.request.quote(title[:12].lower()), token=staff_token)
    listing = js(raw) or {}
    check("ricerca admin per titolo (senza maiuscole)", status == 200 and any(r["id"] == created["id"] for r in listing.get("results", [])), raw[:200])

    status, raw, _ = request("GET", f"/admin/film/{created['id']}/", token=staff_token)
    edit = js(raw) or {}
    check("dettaglio per la modifica: link .m3u8 originale e id degli screenshot",
          status == 200 and (edit.get("streaming_url") or "").endswith("prova.m3u8") and len(edit.get("screenshots", [])) == 2, raw[:300])

    old_poster = edit["immagine_poster"].split("/media/")[-1]
    old_background = edit["immagine_background"].split("/media/")[-1]
    removed_shot = edit["screenshots"][0]
    removed_path = removed_shot["url"].split("/media/")[-1]
    fields = [("titolo", title + " (modificato)"), ("descrizione", "Nuova descrizione."), ("voto", "9"), ("lingua", "SUB"),
              ("generi", str(genres[2]["id"])), ("streaming_url", "https://video.example.com/Film/Prova/nuovo.m3u8"),
              ("rimuovi_background", "on"), ("rimuovi_screenshot", str(removed_shot["id"])),
              ("poster", ("nuovo.png", png(900, 1350, (10, 120, 220)))), ("screenshots", ("s3.png", png(640, 360, (240, 10, 10))))]
    status, raw, _ = request("POST", f"/admin/film/{created['id']}/", token=staff_token, multipart=fields)
    updated = js(raw) or {}
    check("modifica film → 200 con i nuovi valori", status == 200 and updated.get("titolo", "").endswith("(modificato)") and updated.get("voto") == 9
          and updated.get("lingua") == "SUB-ITA" and updated.get("generi") == [genres[2]["id"]], raw[:300])
    check("slug invariato dopo il cambio di titolo", updated.get("absolute_url") == f"/film/{created['slug']}/", updated.get("absolute_url"))
    check("link del film aggiornato sulla stessa riga", (updated.get("streaming_url") or "").endswith("nuovo.m3u8") and link_count(title + "%") == 1)
    check("sfondo tolto", updated.get("immagine_background") is None)
    check("screenshot: uno tolto e uno aggiunto", len(updated.get("screenshots", [])) == 2
          and removed_shot["id"] not in [x["id"] for x in updated.get("screenshots", [])])
    files_after = media_files()
    check("file sostituiti cancellati (poster, sfondo, screenshot tolto)",
          old_poster not in files_after and removed_path not in files_after and old_background not in files_after)
    status, raw, _ = request("GET", f"/film/{created['slug']}/")
    public = js(raw) or {}
    check("il catalogo pubblico mostra subito la modifica", public.get("titolo", "").endswith("(modificato)")
          and public["streaming_link"][0]["link_embedded"].endswith("nuovo.m3u8"))

    status, raw, _ = request("POST", f"/admin/film/{created['id']}/", token=staff_token,
                             multipart=[("titolo", title + " (modificato)"), ("descrizione", "x"), ("streaming_url", "")])
    check("link del film tolto (campo vuoto) e riga cancellata", status == 200 and (js(raw) or {}).get("streaming_url") is None
          and link_count(title + "%") == 0, raw[:200])

    # Un utente mette il film nei preferiti: deve sparire insieme al film
    request("POST", "/my_profile/add_to_favorites/", token=login_token(username, password), json_body={"media_type": "film", "media_id": created["id"]})
    current_edit = js(request("GET", f"/admin/film/{created['id']}/", token=staff_token)[1]) or {}
    current_files = [u.split("/media/")[-1] for u in [current_edit.get("immagine_poster")] + [x["url"] for x in current_edit.get("screenshots", [])] if u]
    status, _, _ = request("DELETE", f"/admin/film/{created['id']}/", token=staff_token)
    check("eliminazione del film → 204", status == 204)
    status, _, _ = request("GET", f"/film/{created['slug']}/")
    check("film eliminato non più nel catalogo", status == 404)
    status, raw, _ = request("GET", "/my_profile/favorites/", token=login_token(username, password))
    check("preferito rimosso insieme al film", all(f["id"] != created["id"] for f in (js(raw) or {}).get("film", [])))
    check("immagini del film eliminato cancellate", current_files and not (set(current_files) & media_files()), current_files)

# ---------- Admin: stagioni ed episodi (anime) ----------
status, raw, _ = request("GET", "/admin/generi/anime/", token=staff_token)
anime_genres = js(raw)
anime_title = "Film di prova anime " + secrets.token_hex(2)
status, raw, _ = request("POST", "/admin/anime/", token=staff_token, multipart=[
    ("titolo", anime_title), ("descrizione", "Anime di prova"), ("generi", str(anime_genres[0]["id"])), ("poster", ("p.png", png(400, 600, (1, 200, 1))))])
anime = js(raw) or {}
check("creazione anime → 201", status == 201, raw[:200])
if status == 201:
    aid = anime["id"]
    status, raw, _ = request("POST", f"/admin/anime/{aid}/stagioni/", token=staff_token, json_body={"numero_stagione": "1"})
    season = js(raw) or {}
    check("nuova stagione → 201", status == 201 and season.get("numero_stagione") == 1, raw[:200])
    status, raw, _ = request("POST", f"/admin/anime/{aid}/stagioni/", token=staff_token, json_body={"numero_stagione": "1"})
    check("stagione doppia → 400", status == 400 and "numero_stagione" in (js(raw) or {}))
    sid = season.get("id")

    status, raw, _ = request("POST", f"/admin/anime/stagioni/{sid}/episodi/", token=staff_token, multipart=[
        ("numero_episodio", "1"), ("nome_episodio", "L'inizio"), ("streaming_url", "https://video.example.com/Anime/Prova/e01.m3u8"),
        ("thumbnail", ("t.png", png(1920, 1080, (50, 50, 50))))])
    ep = js(raw) or {}
    check("nuovo episodio con thumbnail WebP → 201", status == 201 and (ep.get("thumbnail") or "").endswith(".webp")
          and (ep.get("streaming_url") or "").endswith("e01.m3u8"), raw[:300])

    bulk = {"episodi": [{"numero_episodio": n, "nome_episodio": f"Episodio {n}",
                         "streaming_url": f"https://video.example.com/Anime/Prova/e{n:02}.m3u8"} for n in range(2, 6)]}
    bulk_bad = {"episodi": bulk["episodi"] + [{"numero_episodio": 1, "nome_episodio": "Doppio", "streaming_url": "http://no"}]}
    status, raw, _ = request("POST", f"/admin/anime/stagioni/{sid}/episodi/blocco/", token=staff_token, json_body=bulk_bad)
    problems = (js(raw) or {}).get("episodi", [])
    check("blocco con errori → 400, niente creato, riga indicata", status == 400 and any("Riga 5" in x for x in problems)
          and link_count(anime_title + "%") == 1, raw[:300])
    status, raw, _ = request("POST", f"/admin/anime/stagioni/{sid}/episodi/blocco/", token=staff_token, json_body=bulk)
    check("blocco di 4 episodi → 201", status == 201 and (js(raw) or {}).get("creati") == 4, raw[:200])

    status, raw, _ = request("GET", f"/anime/{anime['slug']}/", token=staff_token)
    seasons = (js(raw) or {}).get("animestagioni", [])
    eps = seasons[0]["stagione"] if seasons else []
    check("catalogo: 5 episodi in ordine con i link", [e["numero_episodio"] for e in eps] == [1, 2, 3, 4, 5] and all(e["streaming_link"] for e in eps))

    status, raw, _ = request("POST", f"/admin/anime/episodi/{ep['id']}/", token=staff_token, multipart=[
        ("numero_episodio", "2"), ("nome_episodio", "x"), ("streaming_url", "https://video.example.com/x.m3u8")])
    check("modifica episodio con numero già usato → 400", status == 400 and "numero_episodio" in (js(raw) or {}))
    thumb_path = (ep.get("thumbnail") or "").split("/media/")[-1]
    status, raw, _ = request("POST", f"/admin/anime/episodi/{ep['id']}/", token=staff_token, multipart=[
        ("numero_episodio", "1"), ("nome_episodio", "L'inizio (rimasterizzato)"),
        ("streaming_url", "https://video.example.com/Anime/Prova/e01-hd.m3u8"), ("rimuovi_thumbnail", "on")])
    upd = js(raw) or {}
    check("modifica episodio: nome, link e thumbnail tolta (file cancellato)", status == 200
          and upd.get("nome_episodio") == "L'inizio (rimasterizzato)" and (upd.get("streaming_url") or "").endswith("e01-hd.m3u8")
          and upd.get("thumbnail") is None and thumb_path not in media_files(), raw[:300])

    status, _, _ = request("DELETE", f"/admin/anime/episodi/{eps[-1]['id']}/", token=staff_token)
    check("eliminazione episodio → 204 e link cancellato", status == 204 and link_count(anime_title + "%") == 4)
    status, _, _ = request("DELETE", f"/admin/anime/stagioni/{sid}/", token=staff_token)
    check("eliminazione stagione → 204 con i link degli episodi", status == 204 and link_count(anime_title + "%") == 0)
    status, raw, _ = request("GET", f"/admin/anime/{aid}/", token=staff_token)
    check("anime senza stagioni dopo l'eliminazione", (js(raw) or {}).get("stagioni") == [])
    status, _, _ = request("DELETE", f"/admin/anime/{aid}/", token=staff_token)
    check("eliminazione anime → 204", status == 204)

status, _, _ = request("GET", "/admin/film/", token=user_token)
check("elenco admin vietato agli utenti normali → 403", status == 403)

# ---------- Logout ----------
status, _, _ = request("POST", "/auth/logout/", token=user_token)
check("logout → 204", status == 204)
status, _, _ = request("GET", "/my_profile/", token=user_token)
check("dopo il logout il token non vale più", status == 401)

# ---------- Pulizia dei dati di prova ----------
sql = f"""
DELETE FROM "Film_film_genere" WHERE film_id IN (SELECT id FROM "Film_film" WHERE titolo LIKE 'Film di prova %');
DELETE FROM "Film_immagini" WHERE film_id IN (SELECT id FROM "Film_film" WHERE titolo LIKE 'Film di prova %');
DELETE FROM "Film_film" WHERE titolo LIKE 'Film di prova %';
DELETE FROM "Anime_episodi" WHERE stagione_id IN (SELECT s.id FROM "Anime_stagioni" s JOIN "Anime_anime" a ON a.id = s.anime_id WHERE a.titolo LIKE 'Film di prova %');
DELETE FROM "Anime_stagioni" WHERE anime_id IN (SELECT id FROM "Anime_anime" WHERE titolo LIKE 'Film di prova %');
DELETE FROM "Anime_anime_genere" WHERE anime_id IN (SELECT id FROM "Anime_anime" WHERE titolo LIKE 'Film di prova %');
DELETE FROM "Anime_anime" WHERE titolo LIKE 'Film di prova %';
DELETE FROM "Film_film_preferito" WHERE profilo_id IN (SELECT p.id FROM core_profilo p JOIN auth_user u ON u.id = p.user_id WHERE u.username LIKE 'prova\\_%');
DELETE FROM authtoken_token WHERE user_id IN (SELECT id FROM auth_user WHERE username LIKE 'prova\\_%');
DELETE FROM core_profilo WHERE user_id IN (SELECT id FROM auth_user WHERE username LIKE 'prova\\_%');
DELETE FROM auth_user WHERE username LIKE 'prova\\_%';
DELETE FROM video_link WHERE titolo LIKE 'Film di prova %';
"""
subprocess.run(PSQL, input=sql.encode(), check=False)
subprocess.run(["docker", "compose", "exec", "-T", "redis", "redis-cli", "INCR", "lc:gen:catalog"], check=False, capture_output=True)
for webp in (Path(__file__).parent.parent / "media").glob("*/*/*/film-di-prova-*.webp"):
    webp.unlink()

print(f"\n{'Tutto OK' if not failures else f'{failures} controlli falliti'}")
sys.exit(1 if failures else 0)
