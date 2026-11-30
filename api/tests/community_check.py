"""Prova di commenti, profilo, sospensione e ricerca con utenti di prova (rimossi alla fine).

Uso: con docker compose e l'API avviati, `python tests/community_check.py`."""
import io, json, secrets, struct, subprocess, sys, time, urllib.error, urllib.parse, urllib.request, zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MEDIA = ROOT / "media"

# .env nella cartella dell'API oppure in quella del progetto (come dotenvy)
ENV_FILE = next((p for p in (ROOT / ".env", ROOT.parent / ".env") if p.exists()), ROOT / ".env")
env = dict(l.split("=", 1) for l in ENV_FILE.read_text(encoding="utf-8").splitlines() if "=" in l and not l.startswith("#"))
API = "http://127.0.0.1:8080/api"
DB_URL = urllib.parse.urlparse(env["DATABASE_URL"])
DB = DB_URL.path.lstrip("/")
ok = fail = 0


def check(name, cond, extra=""):
    global ok, fail
    if cond:
        ok += 1
        print("  ok ", name)
    else:
        fail += 1
        print("  KO ", name, extra)


def call(method, path, data=None, token=None, ctype="application/json", raw=None):
    headers = {}
    if token:
        headers["Authorization"] = f"Token {token}"
    body = raw
    if data is not None:
        body = json.dumps(data).encode()
        headers["Content-Type"] = "application/json"
    elif raw is not None:
        headers["Content-Type"] = ctype
    req = urllib.request.Request(API + path, data=body, method=method, headers=headers)
    try:
        with urllib.request.urlopen(req) as r:
            text = r.read()
            return r.status, (json.loads(text) if text else None)
    except urllib.error.HTTPError as e:
        text = e.read()
        try:
            return e.code, json.loads(text)
        except Exception:
            return e.code, text


def png(w, h, color):
    row = b"\x00" + bytes(color) * w
    chunk = lambda t, p: struct.pack(">I", len(p)) + t + p + struct.pack(">I", zlib.crc32(t + p) & 0xFFFFFFFF)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(row * h)) + chunk(b"IEND", b"")


def multipart(fields):
    boundary = "----t" + secrets.token_hex(6)
    buf = io.BytesIO()
    for name, value in fields:
        buf.write(f"--{boundary}\r\n".encode())
        if isinstance(value, tuple):
            buf.write(f'Content-Disposition: form-data; name="{name}"; filename="{value[0]}"\r\nContent-Type: image/png\r\n\r\n'.encode() + value[1])
        else:
            buf.write(f'Content-Disposition: form-data; name="{name}"\r\n\r\n{value}'.encode())
        buf.write(b"\r\n")
    buf.write(f"--{boundary}--\r\n".encode())
    return buf.getvalue(), f"multipart/form-data; boundary={boundary}"


def psql(sql):
    return subprocess.run(["docker", "compose", "exec", "-T", "postgres", "psql", "-U", DB_URL.username, "-d", DB, "-At", "-c", sql], capture_output=True, text=True, cwd=ROOT).stdout.strip()


for _ in range(30):
    try:
        urllib.request.urlopen("http://127.0.0.1:8080/health")
        break
    except Exception:
        time.sleep(0.5)

def cleanup_leftovers():
    """Utenti di prova rimasti da un'esecuzione interrotta: commenti, token, profili, file."""
    where = "username LIKE 'prova\_%' OR username LIKE 'altro\_%' OR username LIKE 'rinominato\_%'"
    names = [n for n in psql(f"SELECT username FROM auth_user WHERE {where}").splitlines() if n]
    for table in ('"Film_commento"', '"Anime_commentoanime"', '"SerieTV_commentoserietv"'):
        psql(f"DELETE FROM {table} WHERE utente_id IN (SELECT p.id FROM core_profilo p JOIN auth_user u ON u.id = p.user_id WHERE {where})")
    psql(f"DELETE FROM authtoken_token WHERE user_id IN (SELECT id FROM auth_user WHERE {where})")
    psql(f"DELETE FROM core_riprendivideo WHERE utente_id IN (SELECT p.id FROM core_profilo p JOIN auth_user u ON u.id = p.user_id WHERE {where})")
    psql(f"DELETE FROM core_profilo WHERE user_id IN (SELECT id FROM auth_user WHERE {where})")
    psql(f"DELETE FROM auth_user WHERE {where}")
    for name in names:
        for f in MEDIA.glob(f"**/*{name}*"):
            f.unlink()
    if names:
        print("rimossi residui:", len(names))


cleanup_leftovers()
suffix = secrets.token_hex(3)
user, pwd = f"prova_{suffix}", "Prova-" + secrets.token_hex(6)
st, reg = call("POST", "/auth/register/", {"username": user, "email": f"{user}@example.com", "password": pwd})
check("registrazione", st == 201, reg)
token = reg["token"]
st, staff = call("POST", "/api-token-auth/", {"username": env.get("DEV_STAFF_USERNAME", "demo-admin"), "password": env["STAFF_PASSWORD"]})
staff_token = staff["token"]

slug = psql('SELECT slug FROM "Film_film" WHERE NOT bozza ORDER BY id LIMIT 1')
print("film di prova:", slug)

print("Commenti")
st, c = call("POST", f"/film/{slug}/commenta/", {"commento": ""}, token)
check("commento vuoto rifiutato", st == 400 and "commento" in c, c)
st, c = call("POST", f"/film/{slug}/commenta/", {"commento": "Bellissimo film!"})
check("anonimo non può commentare", st == 401)
st, c = call("POST", f"/film/{slug}/commenta/", {"commento": "Bellissimo film!"}, token)
check("commento creato", st == 201 and c["utente"]["user"] == user and c["commento"] == "Bellissimo film!", c)
cid = c["id"]
st, c2 = call("POST", f"/film/{slug}/commenta/", {"commento": "Secondo"}, token)
check("un solo commento per titolo", st == 400, c2)
st, detail = call("GET", f"/film/{slug}/")
check("commento visibile nella scheda (cache invalidata)", any(x["id"] == cid for x in detail["commenti"]))

body, ctype = multipart([("image", ("a.png", png(2000, 1000, (200, 30, 90))))])
st, img = call("POST", "/commenti/immagine/", token=token, raw=body, ctype=ctype)
check("immagine del commento caricata (webp)", st == 200 and img["url"].endswith(".webp") and "/commenti/" in img["url"], img)
url = img["url"]
with urllib.request.urlopen(url) as r:
    check("immagine servita", r.status == 200 and r.read(12)[8:12] == b"WEBP")

st, c = call("PATCH", f"/film/{slug}/commento/{cid}/", {"commento": f"Con immagine [img]{url}[/img]"}, token)
check("commento modificato", st == 200 and url in c["commento"], c)
other_user = f"altro_{suffix}"
st, reg2 = call("POST", "/auth/register/", {"username": other_user, "email": f"{other_user}@example.com", "password": pwd})
st, c = call("PATCH", f"/film/{slug}/commento/{cid}/", {"commento": "hack"}, reg2["token"])
check("un altro utente non può modificarlo", st == 403, c)
st, c = call("DELETE", f"/film/{slug}/commento/{cid}/", token=reg2["token"])
check("un altro utente non può eliminarlo", st == 403)

print("Profilo")
body, ctype = multipart([("biografia", "Amo gli anime"), ("avatar", ("a.png", png(900, 500, (10, 120, 200)))), ("sfondo", ("s.png", png(2500, 1400, (30, 30, 30))))])
st, prof = call("POST", "/my_profile/modifica/", token=token, raw=body, ctype=ctype)
check("profilo modificato", st == 200 and prof["biografia"] == "Amo gli anime" and "/avatar/" in prof["immagine_profilo"], prof)
with urllib.request.urlopen(prof["immagine_profilo"]) as r:
    data = r.read()
check("avatar in webp", data[8:12] == b"WEBP")
st, pub = call("GET", f"/profilo/{user}/")
check("profilo pubblico", st == 200 and pub["user"] == user and pub["totale_commenti"] == 1 and pub["commenti"][0]["absolute_url"].startswith("/film/"), pub)
st, _ = call("GET", "/profilo/utente-che-non-esiste-xyz/")
check("utente inesistente → 404", st == 404)
st, e = call("POST", "/my_profile/password/", {"password_attuale": "sbagliata", "nuova_password": "NuovaPass-123"}, token)
check("password attuale sbagliata", st == 400 and "password_attuale" in e, e)
st, e = call("POST", "/my_profile/password/", {"password_attuale": pwd, "nuova_password": "123"}, token)
check("password nuova debole", st == 400 and "nuova_password" in e, e)
new_pwd = pwd + "x"
st, e = call("POST", "/my_profile/password/", {"password_attuale": pwd, "nuova_password": new_pwd}, token)
check("password cambiata", st == 200, e)
st, t = call("POST", "/api-token-auth/", {"username": user, "password": new_pwd})
check("login con la nuova password", st == 200)
st, e = call("POST", "/my_profile/email/", {"email": f"{other_user}@example.com", "password_attuale": new_pwd}, token)
check("email già usata", st == 400 and "email" in e, e)
st, e = call("POST", "/my_profile/email/", {"email": f"nuova_{suffix}@example.com", "password_attuale": new_pwd}, token)
check("email cambiata", st == 200 and e["email"] == f"nuova_{suffix}@example.com", e)
st, e = call("POST", "/my_profile/username/", {"username": other_user.upper()}, token)
check("username già usato (maiuscole)", st == 400, e)
renamed = f"rinominato_{suffix}"
st, e = call("POST", "/my_profile/username/", {"username": renamed}, token)
check("username cambiato", st == 200 and e["user"] == renamed, e)
st, me = call("GET", "/my_profile/", token=token)
check("token ancora valido con il nuovo nome", st == 200 and me["user"] == renamed, me)

print("Sospensione")
psql(f"UPDATE core_profilo SET is_banned = true, ban_reason = 'spam' WHERE user_id = (SELECT id FROM auth_user WHERE username = '{other_user}')")
st, e = call("POST", f"/film/{slug}/commenta/", {"commento": "ciao"}, reg2["token"])
check("utente sospeso non commenta", st == 403 and "sospeso" in e.get("detail", ""), e)

print("Ricerca")
st, r = call("GET", "/cerca/?q=" + urllib.parse.quote(detail["titolo"][:5]))
check("ricerca trova il film", st == 200 and any(x["url"] == detail["absolute_url"] for x in r["data"]), r)

print("Liste, amici, aspetto")
# Solo le amicizie degli utenti di prova: il database può avere amicizie vere
TEST_FRIENDS = (
    "SELECT count(*) FROM core_relazioneamici r JOIN core_profilo p ON p.id = r.mittente_id JOIN auth_user u ON u.id = p.user_id "
    "WHERE u.username LIKE 'prova\_%' OR u.username LIKE 'altro\_%' OR u.username LIKE 'rinominato\_%'"
)
film_id = detail["id"]
st, s = call("GET", f"/my_profile/stato/film/{film_id}/", token=token)
check("stato del titolo", st == 200 and s == {"preferito": False, "guarda_dopo": False}, s)
call("POST", "/my_profile/guarda_dopo/", {"media_type": "film", "media_id": film_id, "attivo": True}, token)
call("POST", "/my_profile/guarda_dopo/", {"media_type": "film", "media_id": film_id, "attivo": True}, token)
call("POST", "/my_profile/add_to_favorites/", {"media_type": "film", "media_id": film_id}, token)
st, s = call("GET", f"/my_profile/stato/film/{film_id}/", token=token)
check("guarda dopo e preferito salvati", s == {"preferito": True, "guarda_dopo": True}, s)
st, opts = call("GET", "/profilo/opzioni/")
check("opzioni del profilo", st == 200 and isinstance(opts["bordi"], list) and "DeathStar" in opts["temi"], opts)
# In questa edizione l'elenco dei bordi è vuoto: vuoto = nessun bordo
border = opts["bordi"][0] if opts["bordi"] else ""
body, ctype = multipart([("bordo_profilo", "https://evil.example/x.png")])
st, e = call("POST", "/my_profile/modifica/", token=token, raw=body, ctype=ctype)
check("bordo non in elenco rifiutato", st == 400 and "bordo_profilo" in e, e)
# Temi diversi da quello predefinito: solo Premium (l'utente di prova non lo è)
body, ctype = multipart([("colore_tema", "NightMidnight")])
st, e = call("POST", "/my_profile/modifica/", token=token, raw=body, ctype=ctype)
check("tema Premium rifiutato senza abbonamento", st == 403 and e.get("detail") == "Funzione riservata agli abbonati Premium.", e)
body, ctype = multipart([("bordo_profilo", border), ("colore_tema", "DeathStar"), ("copertina", ("c.png", png(1600, 900, (90, 10, 10))))])
st, prof = call("POST", "/my_profile/modifica/", token=token, raw=body, ctype=ctype)
check("bordo, tema predefinito e copertina salvati", st == 200 and prof["bordo_profilo"] == (border or None) and prof["colore_tema"] == "DeathStar" and prof["premium"] is False and "/sfondi-profilo/" in prof["immagine_mini_profilo"], prof)
st, users = call("GET", "/utenti/?q=" + other_user[:8], token=token)
check("ricerca utenti", st == 200 and [u["user"] for u in users] == [other_user] and users[0]["amico"] is False, users)
st, _ = call("POST", "/amici/aggiungi/", {"utente": other_user}, token)
call("POST", "/amici/aggiungi/", {"utente": other_user}, token)
st2, e = call("POST", "/amici/aggiungi/", {"utente": renamed}, token)
check("amico aggiunto (una volta sola), non se stessi", st == 200 and st2 == 400 and psql(TEST_FRIENDS) == "1")
st, pub = call("GET", f"/profilo/{renamed}/", token=token)
check(
    "profilo pubblico completo",
    st == 200 and pub["is_me"] and len(pub["preferiti"]["film"]) == 1 and len(pub["da_guardare"]["film"]) == 1
    and [a["user"] for a in pub["amici"]] == [other_user] and pub["bordo_profilo"] == (border or None) and pub["consigliati"] == [],
    {k: pub.get(k) for k in ("is_me", "amici", "consigliati")},
)
st, pub2 = call("GET", f"/profilo/{other_user}/", token=token)
check("seguaci e stato amico visti da un altro", pub2["seguaci"] == 1 and pub2["amico"] is True and pub2["is_me"] is False, pub2)
call("POST", "/amici/rimuovi/", {"utente": other_user}, token)
call("POST", "/my_profile/guarda_dopo/", {"media_type": "film", "media_id": film_id, "attivo": False}, token)
call("POST", "/my_profile/remove_from_favorites/", {"media_type": "film", "media_id": film_id}, token)
st, s = call("GET", f"/my_profile/stato/film/{film_id}/", token=token)
check("liste e amici svuotati", s == {"preferito": False, "guarda_dopo": False} and psql(TEST_FRIENDS) == "0", s)

print("Continua a guardare")
st, r = call("POST", "/progresso/", {"tipo": "film", "id": film_id, "tempo": 5, "durata": 6000}, token)
check("pochi secondi non contano", st == 200 and r["salvato"] is False, r)
st, r = call("POST", "/progresso/", {"tipo": "film", "id": film_id, "tempo": 600, "durata": 6000}, token)
check("avanzamento del film salvato", st == 200 and r["salvato"] and r["progresso"]["percentuale"] == 10.0, r)
st, p = call("GET", f"/progresso/film/{film_id}/", token=token)
check("avanzamento letto", st == 200 and p["film"]["tempo"] == 600 and not p["film"]["completato"], p)
anime_row = psql(
    """SELECT m.id, m.slug, string_agg(e.id::text, ',' ORDER BY s.numero_stagione, e.numero_episodio, e.id) FROM "Anime_anime" m
       JOIN "Anime_stagioni" s ON s.anime_id = m.id JOIN "Anime_episodi" e ON e.stagione_id = s.id
       WHERE NOT m.bozza AND s.numero_stagione > 0 GROUP BY m.id HAVING count(*) >= 2 ORDER BY m.id LIMIT 1"""
)
anime_id, anime_slug, eps = anime_row.split("|")
ep1, ep2 = [int(x) for x in eps.split(",")[:2]]
for _ in range(2):  # due salvataggi dello stesso episodio: una riga sola
    st, r = call("POST", "/progresso/", {"tipo": "anime", "id": ep1, "tempo": 1300, "durata": 1400}, token)
check("episodio finito", st == 200 and r["progresso"]["completato"], r)
check("una riga per episodio", psql(f"SELECT count(*) FROM core_riprendivideo WHERE object_id = {ep1} AND content_type_id = (SELECT id FROM django_content_type WHERE app_label = 'Anime' AND model = 'episodi') AND utente_id = (SELECT p.id FROM core_profilo p JOIN auth_user u ON u.id = p.user_id WHERE u.username = '{renamed}')") == "1")
st, c = call("GET", "/continua/", token=token)
first = c["elementi"][0] if st == 200 and c["elementi"] else {}
check("continua: prima l'episodio successivo", first.get("tipo") == "anime" and first.get("prossimo") and first.get("href") == f"/guarda/anime/{anime_slug}?e={ep2}", c)
check("continua: poi il film a metà", len(c["elementi"]) == 2 and c["elementi"][1]["href"] == f"/guarda/film/{slug}" and c["elementi"][1]["progresso"]["percentuale"] == 10.0, c)
st, p = call("GET", f"/progresso/anime/{anime_id}/", token=token)
check("avanzamento degli episodi", st == 200 and p["episodi"][str(ep1)]["completato"], p)
st, _ = call("POST", "/progresso/", {"tipo": "serietv", "id": 1, "speciale": True, "tempo": 60, "durata": 100}, token)
st2, _ = call("POST", "/progresso/", {"tipo": "film", "id": 999999999, "tempo": 60, "durata": 100}, token)
st3, _ = call("POST", "/progresso/", {"tipo": "film", "id": film_id, "tempo": 60, "durata": 100})
check("dati non validi, titolo inesistente, senza accesso", (st, st2, st3) == (400, 404, 401), (st, st2, st3))

print("Statistiche")
st, o = call("GET", "/admin/stats/", token=staff_token)
check("panoramica per lo staff", st == 200 and len(o["visite"]) == 30 and {c["tipo"] for c in o["catalogo"]} == {"film", "anime", "serietv"}, st)
st, l = call("GET", "/admin/stats/live/", token=staff_token)
check("dati live", st == 200 and "traffico" in l and len(l["traffico"]["minuti"]) == 60 and l["server"]["cpu_core"] > 0, st)
st, _ = call("GET", "/admin/stats/", token=token)
check("statistiche vietate agli utenti", st == 403)
if env.get("STATS_KEY"):
    st, _ = call("POST", "/stats/visita/", {"percorso": "/"})
    check("visita senza chiave rifiutata", st == 403)

print("Pulizia")
st, _ = call("DELETE", f"/film/{slug}/commento/{cid}/", token=staff_token)
check("lo staff elimina il commento", st == 204)
from urllib.parse import urlparse
local = MEDIA / urlparse(url).path.split("/media/", 1)[1]
check("immagine del commento cancellata", not local.exists(), local)
for name in (renamed, other_user):
    uid = psql(f"SELECT id FROM auth_user WHERE username = '{name}'")
    pid = psql(f"SELECT id FROM core_profilo WHERE user_id = {uid}")
    for f in MEDIA.glob(f"**/*{name}*"):
        f.unlink()
    psql(f"DELETE FROM authtoken_token WHERE user_id = {uid}; DELETE FROM core_riprendivideo WHERE utente_id = {pid}; DELETE FROM core_profilo WHERE id = {pid}; DELETE FROM auth_user WHERE id = {uid};")
check("utenti di prova rimossi", psql(f"SELECT count(*) FROM auth_user WHERE username IN ('{renamed}', '{other_user}')") == "0")
print(f"\n{ok} ok, {fail} falliti")
sys.exit(1 if fail else 0)
