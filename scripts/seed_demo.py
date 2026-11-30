#!/usr/bin/env python3
"""Demo catalogue for the Filasette public edition, built only from TheMovieDB metadata.

Usage (stack running with `docker compose up -d`, staff user created with
`docker compose exec -e STAFF_PASSWORD=... api filasette create-staff demo-admin demo-admin@example.com`):

    python scripts/seed_demo.py [--api http://localhost:8080/api] [--staff-user demo-admin]

The staff password is read from the STAFF_PASSWORD environment variable (fallback: the
local-only demo value "filasette-demo"). Everything goes through the public HTTP API:
the admin TMDB import (metadata and images downloaded server side), then a couple of demo
users with a little community data. Running it again is safe: titles that already exist
(the TMDB prefill lists them in `esistenti`) are skipped, users log in instead of registering.

Only two titles get a video link: the Blender open movies Big Buck Bunny and Tears of Steel
(CC-BY), from public HLS test streams. Every other title is metadata only.

Demo users get avatar, cover and page background from scripts/demo-assets/ (frames of Big Buck
Bunny, CC BY 3.0), only while they still have the default images. A Premium demo user also
gets a Premium theme and the animated background.
"""
import argparse
import json
import os
import pathlib
import secrets
import sys
import time
import urllib.error
import urllib.request

DEMO_PASSWORD = "filasette-demo"  # local demo only, never use it on a public server

# ---------- Catalogue (TMDB ids) ----------
FILMS = [27205, 157336, 120, 438631, 324857, 496243, 155, 680, 313369, 872585, 354912, 2062]
# Blender open movies (CC-BY); only the first two have a public test stream
OPEN_MOVIES = [
    (10378, "https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8"),  # Big Buck Bunny
    (133701, "https://demo.unified-streaming.com/k8s/features/stable/video/tears-of-steel/tears-of-steel.ism/.m3u8"),  # Tears of Steel
    (45745, None), (9761, None), (358332, None), (593048, None), (457784, None), (1062079, None),
]
SERIES = [1396, 66732, 2316, 70523, 87108, 100088]
ANIME = [1429, 31911, 13916, 85937, 209867, 30991]
SEASON = 1  # series and anime: only the first season, episode names from TMDB, no video links

# ---------- Demo users and community data (titles by kind and TMDB id) ----------
USERS = {
    "giulia": {
        "bio": "Fantascienza, animazione e corti open source. Qui per i consigli, non per gli spoiler.",
        "comments": [
            ("film", 157336, "La sequenza sul pianeta delle onde mi tiene ancora col fiato sospeso, ogni volta."),
            ("film", 10378, "Dieci minuti di pura simpatia: il modo migliore per provare il player."),
            ("anime", 209867, "Ritmo calmo, ma ogni episodio lascia qualcosa. Uno dei migliori degli ultimi anni."),
        ],
        "favorites": [("film", 157336), ("film", 438631), ("anime", 1429), ("anime", 209867)],
        "watch_later": [("film", 872585), ("serietv", 100088)],
        "watched": [("film", 10378), ("film", 27205)],
        "list": {
            "nome": "Fantascienza da rivedere",
            "descrizione": "Viaggi nel tempo, sogni condivisi e pianeti lontani.",
            "titoli": [("film", 27205), ("film", 157336), ("film", 438631), ("film", 133701)],
        },
        "friends": ["marco"],
    },
    "marco": {
        "bio": "Serie TV, thriller e qualche classico da recuperare.",
        "comments": [
            ("film", 155, "Il Joker di questo film resta il cattivo più riuscito del genere."),
            ("serietv", 1396, "Già dalla prima stagione si capisce che sarà un crescendo."),
            ("film", 496243, "Cambia tono tre volte e non sbaglia un colpo."),
        ],
        "favorites": [("film", 155), ("film", 680), ("serietv", 1396), ("serietv", 66732)],
        "watch_later": [("film", 120), ("anime", 30991)],
        "watched": [("film", 155), ("film", 680)],
        "list": None,
        "friends": ["giulia"],
    },
}

# ---------- Demo profile images (scripts/demo-assets, Big Buck Bunny frames, CC BY 3.0) ----------
ASSETS = pathlib.Path(__file__).with_name("demo-assets")
PROFILE_IMAGES = {
    "giulia": {"theme": "Sakura", "video": "giulia-sfondo-video.mp4"},
    "marco": {},
    "demo-admin": {},
}


class Api:
    def __init__(self, base):
        self.base = base.rstrip("/")

    def call(self, method, path, token=None, json_body=None, fields=None, files=None, timeout=120, retries=3):
        """HTTP request to the API → (status, parsed JSON or raw text)."""
        headers = {"Accept": "application/json"}
        body = None
        if token:
            headers["Authorization"] = f"Token {token}"
        if json_body is not None:
            body = json.dumps(json_body).encode("utf-8")
            headers["Content-Type"] = "application/json"
        elif fields is not None or files is not None:
            boundary = "----filasette" + secrets.token_hex(8)
            parts = []
            for name, value in fields or []:
                parts.append(f"--{boundary}\r\nContent-Disposition: form-data; name=\"{name}\"\r\n\r\n".encode("utf-8"))
                parts.append(str(value).encode("utf-8") + b"\r\n")
            for name, filename, content, mime in files or []:
                parts.append(f"--{boundary}\r\nContent-Disposition: form-data; name=\"{name}\"; filename=\"{filename}\"\r\n"
                             f"Content-Type: {mime}\r\n\r\n".encode("utf-8"))
                parts.append(content + b"\r\n")
            parts.append(f"--{boundary}--\r\n".encode("utf-8"))
            body = b"".join(parts)
            headers["Content-Type"] = f"multipart/form-data; boundary={boundary}"
        url = path if path.startswith("http") else self.base + path
        for attempt in range(retries + 1):
            request = urllib.request.Request(url, data=body, method=method, headers=headers)
            try:
                with urllib.request.urlopen(request, timeout=timeout) as response:
                    return response.status, decode(response.read())
            except urllib.error.HTTPError as err:
                status, payload = err.code, decode(err.read())
                # TMDB or the API rate limit: wait and try again
                if status == 429 and attempt < retries:
                    time.sleep(3 * (attempt + 1))
                    continue
                return status, payload
            except (urllib.error.URLError, TimeoutError, ConnectionError) as err:
                if attempt < retries:
                    time.sleep(2)
                    continue
                return 0, str(err)
        return 0, "no response"


def decode(raw):
    if not raw:
        return None
    try:
        return json.loads(raw.decode("utf-8"))
    except (ValueError, UnicodeDecodeError):
        return raw[:300].decode("utf-8", "replace")


def short(payload):
    text = payload if isinstance(payload, str) else json.dumps(payload, ensure_ascii=False)
    return (text or "")[:300]


def slug_from(absolute_url):
    parts = [p for p in (absolute_url or "").split("/") if p]
    return parts[1] if len(parts) > 1 else None


class Seeder:
    def __init__(self, api, staff_user, staff_password):
        self.api = api
        self.staff_user = staff_user
        self.staff_password = staff_password
        self.token = None
        # (kind, tmdb_id) -> {"id", "slug", "titolo"}
        self.titles = {}
        self.stats = {kind: {"created": 0, "existing": 0, "episodes": 0} for kind in ("film", "serietv", "anime")}
        self.skipped = []
        self.users = {}
        self.community = {"comments_new": 0, "comments_existing": 0, "favorites": 0, "watch_later": 0,
                          "watched": 0, "lists_new": 0, "list_items": 0, "friends": 0, "bios": 0,
                          "profiles": 0, "profiles_existing": 0, "premium_extras": 0}
        self.problems = []

    # ---------- Staff ----------
    def login_staff(self):
        status, data = self.api.call("POST", "/api-token-auth/", json_body={"username": self.staff_user, "password": self.staff_password})
        if status != 200 or not isinstance(data, dict) or not data.get("token"):
            sys.exit(f"Staff login failed ({status}): {short(data)}\n"
                     f"Create the staff user first: docker compose exec -e STAFF_PASSWORD=... api filasette create-staff "
                     f"{self.staff_user} {self.staff_user}@example.com")
        self.token = data["token"]

    # ---------- Catalogue ----------
    def import_title(self, kind, tmdb_id, streaming_url=None):
        status, prefill = self.api.call("GET", f"/admin/tmdb/{kind}/{tmdb_id}/", token=self.token, timeout=120)
        if status == 404:
            self.skipped.append((kind, tmdb_id, "not found on TMDB"))
            print(f"  - {kind} {tmdb_id}: not found on TMDB, skipped")
            return
        if status != 200 or not isinstance(prefill, dict):
            self.skipped.append((kind, tmdb_id, f"prefill failed ({status})"))
            print(f"  ! {kind} {tmdb_id}: prefill failed ({status}) {short(prefill)}")
            return

        existing = prefill.get("esistenti") or []
        if existing:
            row = existing[0]
            self.titles[(kind, tmdb_id)] = {"id": row["id"], "slug": slug_from(row.get("absolute_url")), "titolo": row["titolo"]}
            self.stats[kind]["existing"] += 1
            print(f"  = {kind} {tmdb_id}: {row['titolo']} (already present, id {row['id']})")
        else:
            created = self.create_title(kind, tmdb_id, prefill, streaming_url)
            if not created:
                return
            self.titles[(kind, tmdb_id)] = created
            self.stats[kind]["created"] += 1

        if kind != "film":
            self.ensure_first_season(kind, tmdb_id, prefill)

    def create_title(self, kind, tmdb_id, prefill, streaming_url):
        poster = (prefill.get("poster") or {}).get("url")
        if not poster:
            self.skipped.append((kind, tmdb_id, "no poster on TMDB"))
            print(f"  - {kind} {tmdb_id}: {prefill.get('titolo')}: no poster on TMDB, skipped")
            return None
        descrizione = (prefill.get("descrizione") or "").strip()
        if not descrizione:
            year = f" ({prefill['data_uscita']})" if prefill.get("data_uscita") else ""
            descrizione = f"{prefill['titolo']}{year}. Scheda importata da TMDB."
        fields = [("titolo", prefill["titolo"]), ("descrizione", descrizione), ("lingua", "ITA"), ("poster_url", poster)]
        for key in ("data_uscita", "durata", "eta_consigliata", "trailer"):
            if prefill.get(key):
                fields.append((key, prefill[key]))
        if prefill.get("voto") is not None:
            fields.append(("voto", prefill["voto"]))
        for genre in prefill.get("generi") or []:
            fields.append(("generi", genre["id"]))
        for key, field in (("background", "background_url"), ("logo", "logo_url")):
            url = (prefill.get(key) or {}).get("url")
            if url:
                fields.append((field, url))
        for shot in prefill.get("screenshots") or []:
            fields.append(("screenshot_url", shot["url"]))
        if kind == "film" and streaming_url:
            fields.append(("streaming_url", streaming_url))

        started = time.time()
        status, data = self.api.call("POST", f"/admin/{kind}/", token=self.token, fields=fields, timeout=600, retries=0)
        if status != 201 or not isinstance(data, dict):
            self.skipped.append((kind, tmdb_id, f"create failed ({status})"))
            self.problems.append(f"{kind} {tmdb_id} {prefill['titolo']}: create failed ({status}) {short(data)}")
            print(f"  ! {kind} {tmdb_id}: {prefill['titolo']}: create failed ({status}) {short(data)}")
            return None
        genres = ", ".join(g["genere"] for g in prefill.get("generi") or []) or "no genres"
        video = " + video" if streaming_url else ""
        print(f"  + {kind} {tmdb_id}: {data['titolo']} (id {data['id']}, {genres}, "
              f"{len(prefill.get('screenshots') or [])} screenshots{video}, {time.time() - started:.0f}s)")
        return {"id": data["id"], "slug": data.get("slug"), "titolo": data["titolo"]}

    def ensure_first_season(self, kind, tmdb_id, prefill):
        """Season 1 with TMDB episode names and stills, created only where missing (no video links)."""
        title = self.titles[(kind, tmdb_id)]
        if not any(s.get("numero") == SEASON for s in prefill.get("stagioni") or []):
            self.problems.append(f"{kind} {tmdb_id}: TMDB has no season {SEASON}")
            return
        status, detail = self.api.call("GET", f"/admin/{kind}/{title['id']}/", token=self.token)
        if status != 200:
            self.problems.append(f"{kind} {tmdb_id}: admin detail failed ({status})")
            return
        season = next((s for s in detail.get("stagioni") or [] if s.get("numero_stagione") == SEASON), None)
        if season is None:
            status, season = self.api.call("POST", f"/admin/{kind}/{title['id']}/stagioni/", token=self.token,
                                           json_body={"numero_stagione": str(SEASON)})
            if status != 201:
                self.problems.append(f"{kind} {tmdb_id}: season not created ({status}) {short(season)}")
                return
            season["episodi"] = []
        status, episodes = self.api.call("GET", f"/admin/tmdb/tv/{tmdb_id}/stagione/{SEASON}/", token=self.token)
        if status != 200 or not isinstance(episodes, list):
            self.problems.append(f"{kind} {tmdb_id}: TMDB season {SEASON} not loaded ({status})")
            return
        have = {e["numero_episodio"] for e in season.get("episodi") or []}
        missing = [e for e in episodes if e["numero"] not in have]
        if not missing:
            return
        rows = []
        for e in missing:
            row = {"numero_episodio": e["numero"], "nome_episodio": e["nome"]}
            still = (e.get("miniatura") or {}).get("url")
            if still:
                # 640x360 thumbnails: the w780 size is enough and much lighter than the original
                row["miniatura_url"] = still.replace("/t/p/original/", "/t/p/w780/")
            rows.append(row)
        status, result = self.api.call("POST", f"/admin/{kind}/stagioni/{season['id']}/nomi/", token=self.token,
                                       json_body={"episodi": rows, "crea_mancanti": True}, timeout=900, retries=0)
        if status != 200 or not isinstance(result, dict):
            self.problems.append(f"{kind} {tmdb_id}: episodes not created ({status}) {short(result)}")
            return
        self.stats[kind]["episodes"] += result.get("creati", 0)
        print(f"      season {SEASON}: {result.get('creati', 0)} episodes, {result.get('miniature', 0)} thumbnails")

    # ---------- Users and community ----------
    def ensure_user(self, username):
        status, data = self.api.call("POST", "/api-token-auth/", json_body={"username": username, "password": DEMO_PASSWORD})
        if status == 200 and isinstance(data, dict) and data.get("token"):
            self.users[username] = "existing"
            return data["token"]
        status, data = self.api.call("POST", "/auth/register/", json_body={
            "username": username, "email": f"{username}@example.com", "password": DEMO_PASSWORD})
        if status == 201 and isinstance(data, dict) and data.get("token"):
            self.users[username] = "created"
            return data["token"]
        self.problems.append(f"user {username}: registration failed ({status}) {short(data)}")
        return None

    def title(self, kind, tmdb_id):
        return self.titles.get((kind, tmdb_id))

    def seed_community(self):
        tokens = {name: self.ensure_user(name) for name in USERS}
        for name, plan in USERS.items():
            token = tokens.get(name)
            if not token:
                continue
            status, _ = self.api.call("POST", "/my_profile/modifica/", token=token, fields=[("biografia", plan["bio"])])
            self.count(status == 200, "bios", f"{name}: bio not saved ({status})")

            for kind, tmdb_id, text in plan["comments"]:
                t = self.title(kind, tmdb_id)
                if not t or not t.get("slug"):
                    continue
                status, detail = self.api.call("GET", f"/{kind}/{t['slug']}/")
                comments = (detail or {}).get("commenti") or [] if isinstance(detail, dict) else []
                if any((c.get("utente") or {}).get("user") == name for c in comments):
                    self.community["comments_existing"] += 1
                    continue
                status, data = self.api.call("POST", f"/{kind}/{t['slug']}/commenta/", token=token, json_body={"commento": text})
                self.count(status == 201, "comments_new", f"{name}: comment on {t['titolo']} failed ({status}) {short(data)}")

            for kind, tmdb_id in plan["favorites"]:
                t = self.title(kind, tmdb_id)
                if t:
                    status, _ = self.api.call("POST", "/my_profile/add_to_favorites/", token=token,
                                              json_body={"media_type": kind, "media_id": t["id"]})
                    self.count(status == 200, "favorites", f"{name}: favorite {t['titolo']} failed ({status})")

            for kind, tmdb_id in plan["watch_later"]:
                t = self.title(kind, tmdb_id)
                if t:
                    status, _ = self.api.call("POST", "/my_profile/guarda_dopo/", token=token,
                                              json_body={"media_type": kind, "media_id": t["id"], "attivo": True})
                    self.count(status == 200, "watch_later", f"{name}: watch later {t['titolo']} failed ({status})")

            for kind, tmdb_id in plan["watched"]:
                t = self.title(kind, tmdb_id)
                if t:
                    status, data = self.api.call("POST", "/visto/", token=token, json_body={"tipo": kind, "id": t["id"], "visto": True})
                    self.count(status == 200, "watched", f"{name}: watched {t['titolo']} failed ({status}) {short(data)}")

            if plan["list"]:
                self.ensure_list(name, token, plan["list"])

        for name, plan in USERS.items():
            token = tokens.get(name)
            for friend in plan["friends"]:
                if token and tokens.get(friend):
                    status, data = self.api.call("POST", "/amici/aggiungi/", token=token, json_body={"utente": friend})
                    self.count(status == 200, "friends", f"{name}: friend {friend} failed ({status}) {short(data)}")

        tokens[self.staff_user] = self.token
        for name, extra in PROFILE_IMAGES.items():
            if tokens.get(name):
                self.seed_profile(name, tokens[name], extra)

    def seed_profile(self, name, token, extra):
        """Avatar, cover and background from demo-assets while the profile still has the defaults."""
        status, me = self.api.call("GET", "/my_profile/", token=token)
        if status != 200 or not isinstance(me, dict):
            self.problems.append(f"{name}: profile not readable ({status})")
            return
        if "/default/" in (me.get("immagine_profilo") or "/default/"):
            files = [(field, f"{name}-{field}.jpg", (ASSETS / f"{name}-{field}.jpg").read_bytes(), "image/jpeg")
                     for field in ("avatar", "copertina", "sfondo")]
            status, data = self.api.call("POST", "/my_profile/modifica/", token=token, files=files)
            self.count(status == 200, "profiles", f"{name}: profile images not saved ({status}) {short(data)}")
        else:
            self.community["profiles_existing"] += 1
        if not me.get("premium"):
            return
        # Premium perks: a non-default theme and the animated background
        if extra.get("theme") and me.get("colore_tema") != extra["theme"]:
            status, data = self.api.call("POST", "/my_profile/modifica/", token=token, fields=[("colore_tema", extra["theme"])])
            self.count(status == 200, "premium_extras", f"{name}: theme not saved ({status}) {short(data)}")
        if extra.get("video") and not me.get("commento_immagine"):
            video = (ASSETS / extra["video"]).read_bytes()
            status, data = self.api.call("POST", "/my_profile/sfondo-video/", token=token,
                                         files=[("video", extra["video"], video, "video/mp4")], timeout=300)
            self.count(status == 200, "premium_extras", f"{name}: animated background not saved ({status}) {short(data)}")

    def ensure_list(self, name, token, plan):
        status, data = self.api.call("GET", "/liste/", token=token)
        lists = (data or {}).get("liste") or [] if isinstance(data, dict) else []
        found = next((item for item in lists if item.get("nome") == plan["nome"]), None)
        if found:
            slug = found["slug"]
        else:
            status, data = self.api.call("POST", "/liste/", token=token, json_body={
                "nome": plan["nome"], "descrizione": plan["descrizione"], "visibilita": "pubblica"})
            if status != 201:
                self.problems.append(f"{name}: list not created ({status}) {short(data)}")
                return
            slug = data["slug"]
            self.community["lists_new"] += 1
        for kind, tmdb_id in plan["titoli"]:
            t = self.title(kind, tmdb_id)
            if t:
                status, data = self.api.call("POST", f"/liste/{slug}/titoli/", token=token,
                                             json_body={"tipo": kind, "id": t["id"], "presente": True})
                self.count(status == 200, "list_items", f"{name}: list item {t['titolo']} failed ({status}) {short(data)}")

    def count(self, ok, key, problem):
        if ok:
            self.community[key] += 1
        else:
            self.problems.append(problem)

    # ---------- Summary ----------
    def summary(self, elapsed):
        print("\nSummary")
        for kind, s in self.stats.items():
            extra = f", {s['episodes']} episodes created" if kind != "film" else ""
            print(f"  {kind:8} {s['created']} imported, {s['existing']} already present{extra}")
        if self.skipped:
            print("  skipped: " + "; ".join(f"{k} {i} ({why})" for k, i, why in self.skipped))
        else:
            print("  skipped: none")
        print("  users:   " + (", ".join(f"{u} ({state})" for u, state in self.users.items()) or "none"))
        c = self.community
        print(f"  community: {c['comments_new']} new comments ({c['comments_existing']} already there), "
              f"{c['favorites']} favorites, {c['watch_later']} watch later, {c['watched']} watched, "
              f"{c['lists_new']} new lists ({c['list_items']} items), {c['friends']} friendships, {c['bios']} bios")
        print(f"  profiles: {c['profiles']} given images ({c['profiles_existing']} already customised), "
              f"{c['premium_extras']} Premium extras")
        if self.problems:
            print("  problems:")
            for p in self.problems:
                print("    - " + p)
        print(f"  time: {elapsed:.0f}s")


def main():
    parser = argparse.ArgumentParser(description="Seed the Filasette demo catalogue from TMDB through the API.")
    parser.add_argument("--api", default=os.environ.get("FILASETTE_API", "http://localhost:8080/api"), help="API base URL, with /api")
    parser.add_argument("--staff-user", default="demo-admin", help="staff username (password in STAFF_PASSWORD)")
    args = parser.parse_args()
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(errors="replace", line_buffering=True)

    started = time.time()
    seeder = Seeder(Api(args.api), args.staff_user, os.environ.get("STAFF_PASSWORD") or DEMO_PASSWORD)
    seeder.login_staff()
    print("Films")
    for tmdb_id in FILMS:
        seeder.import_title("film", tmdb_id)
    print("Blender open movies (CC-BY)")
    for tmdb_id, stream in OPEN_MOVIES:
        seeder.import_title("film", tmdb_id, stream)
    print("TV series")
    for tmdb_id in SERIES:
        seeder.import_title("serietv", tmdb_id)
    print("Anime")
    for tmdb_id in ANIME:
        seeder.import_title("anime", tmdb_id)
    print("Users and community")
    seeder.seed_community()
    seeder.summary(time.time() - started)
    sys.exit(1 if seeder.problems else 0)


if __name__ == "__main__":
    main()
