-- Schema iniziale: le tabelle di Django (catalogo, utenti, community) che l'API usa.
-- Ricavato dallo schema di PostgreSQL 16 del sito originale (solo struttura), senza le tabelle
-- che il codice non legge più. Le tabelle proprie dell'API (lc_*) le crea l'avvio
-- (ensure_schema), i link dei video stanno in video_link (0002).

-- ---------- Tabelle ----------

CREATE TABLE "Anime_anime" (
    id integer NOT NULL,
    titolo character varying(120) NOT NULL,
    descrizione text NOT NULL,
    aggiornato_in_data timestamp with time zone NOT NULL,
    creato_in_data timestamp with time zone,
    "età_consigliata" character varying(20),
    immagine_background character varying(100),
    immagine_poster character varying(100),
    lingua character varying(12) NOT NULL,
    "qualità_video" character varying(20),
    slug character varying(500),
    voto double precision,
    data_uscita character varying(20),
    visualizzazioni integer NOT NULL,
    durata character varying(20),
    trailer character varying(1000),
    bozza boolean NOT NULL,
    id_meilisearch character varying(36),
    logo character varying(100)
);

CREATE TABLE "Anime_anime_genere" (
    id integer NOT NULL,
    anime_id integer NOT NULL,
    genereanime_id integer NOT NULL
);

CREATE TABLE "Anime_anime_guarda_dopo" (
    id integer NOT NULL,
    anime_id integer NOT NULL,
    profilo_id integer NOT NULL
);

CREATE TABLE "Anime_anime_preferito" (
    id integer NOT NULL,
    anime_id integer NOT NULL,
    profilo_id integer NOT NULL
);

CREATE TABLE "Anime_commentoanime" (
    id integer NOT NULL,
    commento text NOT NULL,
    data_commento timestamp with time zone NOT NULL,
    utente_id integer NOT NULL,
    media_id integer
);

CREATE TABLE "Anime_episodi" (
    id integer NOT NULL,
    numero_episodio integer NOT NULL,
    streaming_link character varying(300) NOT NULL,
    stagione_id integer NOT NULL,
    nome_episodio character varying(200) NOT NULL,
    thumbnail character varying(100)
);

CREATE TABLE "Anime_genereanime" (
    id integer NOT NULL,
    genere character varying(120) NOT NULL
);

CREATE TABLE "Anime_immagini" (
    id integer NOT NULL,
    immagini character varying(100),
    anime_id integer NOT NULL
);

CREATE TABLE "Anime_segnalazioneanime" (
    id integer NOT NULL,
    problema_video character varying(50) NOT NULL,
    descrizione_problema text NOT NULL,
    anime_id integer NOT NULL,
    data_segnalazione timestamp with time zone,
    utente_id integer
);

CREATE TABLE "Anime_specialivideo" (
    id integer NOT NULL,
    titolo character varying(120) NOT NULL,
    streaming_link character varying(200) NOT NULL,
    stagione_id integer NOT NULL,
    thumbnail character varying(100)
);

CREATE TABLE "Anime_stagioni" (
    id integer NOT NULL,
    numero_stagione integer NOT NULL,
    anime_id integer NOT NULL
);

CREATE TABLE "Film_commento" (
    id integer NOT NULL,
    commento text NOT NULL,
    data_commento timestamp with time zone NOT NULL,
    media_id integer NOT NULL,
    utente_id integer NOT NULL
);

CREATE TABLE "Film_film" (
    id integer NOT NULL,
    titolo character varying(200) NOT NULL,
    descrizione text NOT NULL,
    aggiornato_in_data timestamp with time zone NOT NULL,
    creato_in_data timestamp with time zone,
    immagine_poster character varying(100),
    voto double precision,
    slug character varying(500),
    "età_consigliata" character varying(20),
    immagine_background character varying(100),
    "qualità_video" character varying(20),
    data_uscita character varying(20),
    lingua character varying(12) NOT NULL,
    visualizzazioni integer NOT NULL,
    durata character varying(20),
    streaming_link character varying(1000),
    trailer character varying(1000),
    bozza boolean NOT NULL,
    id_meilisearch character varying(36),
    logo character varying(100)
);

CREATE TABLE "Film_film_genere" (
    id integer NOT NULL,
    film_id integer NOT NULL,
    generefilm_id integer NOT NULL
);

CREATE TABLE "Film_film_guarda_dopo" (
    id integer NOT NULL,
    film_id integer NOT NULL,
    profilo_id integer NOT NULL
);

CREATE TABLE "Film_film_preferito" (
    id integer NOT NULL,
    film_id integer NOT NULL,
    profilo_id integer NOT NULL
);

CREATE TABLE "Film_generefilm" (
    id integer NOT NULL,
    genere character varying(120) NOT NULL
);

CREATE TABLE "Film_immagini" (
    id integer NOT NULL,
    immagini character varying(100),
    film_id integer NOT NULL
);

CREATE TABLE "Film_segnalazionefilm" (
    id integer NOT NULL,
    problema_video character varying(50) NOT NULL,
    descrizione_problema text NOT NULL,
    film_id integer NOT NULL,
    data_segnalazione timestamp with time zone,
    utente_id integer
);

CREATE TABLE "SerieTV_commentoserietv" (
    id integer NOT NULL,
    commento text NOT NULL,
    data_commento timestamp with time zone NOT NULL,
    media_id integer NOT NULL,
    utente_id integer NOT NULL
);

CREATE TABLE "SerieTV_episodi" (
    id integer NOT NULL,
    numero_episodio integer NOT NULL,
    streaming_link character varying(300) NOT NULL,
    stagione_id integer NOT NULL,
    nome_episodio character varying(200) NOT NULL,
    thumbnail character varying(100)
);

CREATE TABLE "SerieTV_genereserietv" (
    id integer NOT NULL,
    genere character varying(120) NOT NULL
);

CREATE TABLE "SerieTV_immagini" (
    id integer NOT NULL,
    immagini character varying(100),
    serietv_id integer NOT NULL
);

CREATE TABLE "SerieTV_segnalazioneserietv" (
    id integer NOT NULL,
    problema_video character varying(50) NOT NULL,
    descrizione_problema text NOT NULL,
    serietv_id integer NOT NULL,
    data_segnalazione timestamp with time zone,
    utente_id integer
);

CREATE TABLE "SerieTV_serietv" (
    id integer NOT NULL,
    titolo character varying(120) NOT NULL,
    descrizione text NOT NULL,
    immagine_poster character varying(100) NOT NULL,
    slug character varying(500),
    aggiornato_in_data timestamp with time zone NOT NULL,
    creato_in_data timestamp with time zone,
    "età_consigliata" character varying(20),
    "qualità_video" character varying(20),
    voto double precision,
    immagine_background character varying(100),
    lingua character varying(12) NOT NULL,
    visualizzazioni integer NOT NULL,
    durata character varying(20),
    data_uscita character varying(20),
    trailer character varying(1000),
    bozza boolean NOT NULL,
    id_meilisearch character varying(36),
    logo character varying(100)
);

CREATE TABLE "SerieTV_serietv_genere" (
    id integer NOT NULL,
    serietv_id integer NOT NULL,
    genereserietv_id integer NOT NULL
);

CREATE TABLE "SerieTV_serietv_guarda_dopo" (
    id integer NOT NULL,
    serietv_id integer NOT NULL,
    profilo_id integer NOT NULL
);

CREATE TABLE "SerieTV_serietv_preferito" (
    id integer NOT NULL,
    serietv_id integer NOT NULL,
    profilo_id integer NOT NULL
);

CREATE TABLE "SerieTV_stagioni" (
    id integer NOT NULL,
    numero_stagione integer NOT NULL,
    serie_tv_id integer NOT NULL
);

CREATE TABLE auth_user (
    id integer NOT NULL,
    password character varying(128) NOT NULL,
    last_login timestamp with time zone,
    is_superuser boolean NOT NULL,
    username character varying(150) NOT NULL,
    first_name character varying(150) NOT NULL,
    last_name character varying(150) NOT NULL,
    email character varying(254) NOT NULL,
    is_staff boolean NOT NULL,
    is_active boolean NOT NULL,
    date_joined timestamp with time zone NOT NULL
);

CREATE TABLE authtoken_token (
    key character varying(40) NOT NULL,
    created timestamp with time zone NOT NULL,
    user_id integer NOT NULL
);

CREATE TABLE core_commentoprofilo (
    id integer NOT NULL,
    immagine character varying(100),
    immagine_url character varying(200),
    primary_color character varying(7),
    secondary_color character varying(7),
    direction integer,
    titolo character varying(60) NOT NULL,
    immagine_lg character varying(100),
    immagine_lg_url character varying(200),
    immagine_md character varying(100),
    immagine_md_url character varying(200),
    immagine_xl character varying(100),
    immagine_xl_url character varying(200),
    immagine_anteprima character varying(100),
    immagine_anteprima_url character varying(200),
    immagine_animata character varying(100)
);

CREATE TABLE core_illusionevoto (
    id integer NOT NULL,
    voto_fake double precision NOT NULL,
    object_id integer NOT NULL,
    content_type_id integer NOT NULL,
    user_id integer NOT NULL,
    CONSTRAINT core_illusionevoto_object_id_check CHECK ((object_id >= 0))
);

CREATE TABLE core_notifiche (
    id integer NOT NULL,
    message character varying(400) NOT NULL,
    visto boolean NOT NULL,
    is_global boolean NOT NULL,
    data timestamp with time zone NOT NULL,
    url_immagine character varying(400),
    url_link character varying(400),
    user_id integer
);

CREATE TABLE core_profilo (
    id integer NOT NULL,
    immagine_profilo character varying(100) NOT NULL,
    is_online boolean NOT NULL,
    user_id integer NOT NULL,
    background_image character varying(100) NOT NULL,
    biografia character varying(120),
    colore_tema character varying(120) NOT NULL,
    premium boolean NOT NULL,
    commento_immagine_id integer,
    bordo_profilo character varying(200),
    immagine_mini_profilo character varying(500) NOT NULL,
    ban_reason text,
    banned_until timestamp with time zone,
    is_banned boolean NOT NULL,
    device_id character varying(255),
    expo_push_token character varying(255)
);

CREATE TABLE core_relazioneamici (
    id integer NOT NULL,
    data_aggiunta timestamp with time zone NOT NULL,
    data_modifica timestamp with time zone NOT NULL,
    destinatario_id integer NOT NULL,
    mittente_id integer NOT NULL,
    chat_code uuid
);

CREATE TABLE core_riprendivideo (
    id integer NOT NULL,
    object_id integer NOT NULL,
    tempo double precision,
    content_type_id integer NOT NULL,
    utente_id integer NOT NULL,
    completed boolean NOT NULL,
    "completedPercentage" double precision,
    "videoDuration" double precision,
    CONSTRAINT core_riprendivideo_object_id_check CHECK ((object_id >= 0))
);

CREATE TABLE django_content_type (
    id integer NOT NULL,
    app_label character varying(100) NOT NULL,
    model character varying(100) NOT NULL
);

-- ---------- Sequenze degli id ----------

CREATE SEQUENCE "Anime_anime_genere_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE "Anime_anime_genere_id_seq" OWNED BY "Anime_anime_genere".id;

CREATE SEQUENCE "Anime_anime_guarda_dopo_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE "Anime_anime_guarda_dopo_id_seq" OWNED BY "Anime_anime_guarda_dopo".id;

CREATE SEQUENCE "Anime_anime_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE "Anime_anime_id_seq" OWNED BY "Anime_anime".id;

CREATE SEQUENCE "Anime_anime_preferito_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE "Anime_anime_preferito_id_seq" OWNED BY "Anime_anime_preferito".id;

CREATE SEQUENCE "Anime_commentoanime_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE "Anime_commentoanime_id_seq" OWNED BY "Anime_commentoanime".id;

CREATE SEQUENCE "Anime_episodi_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE "Anime_episodi_id_seq" OWNED BY "Anime_episodi".id;

CREATE SEQUENCE "Anime_genereanime_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE "Anime_genereanime_id_seq" OWNED BY "Anime_genereanime".id;

CREATE SEQUENCE "Anime_immagini_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE "Anime_immagini_id_seq" OWNED BY "Anime_immagini".id;

CREATE SEQUENCE "Anime_segnalazioneanime_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE "Anime_segnalazioneanime_id_seq" OWNED BY "Anime_segnalazioneanime".id;

CREATE SEQUENCE "Anime_specialivideo_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE "Anime_specialivideo_id_seq" OWNED BY "Anime_specialivideo".id;

CREATE SEQUENCE "Anime_stagioni_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE "Anime_stagioni_id_seq" OWNED BY "Anime_stagioni".id;

CREATE SEQUENCE "Film_commento_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE "Film_commento_id_seq" OWNED BY "Film_commento".id;

CREATE SEQUENCE "Film_film_generi_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE "Film_film_generi_id_seq" OWNED BY "Film_film_genere".id;

CREATE SEQUENCE "Film_film_guarda_dopo_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE "Film_film_guarda_dopo_id_seq" OWNED BY "Film_film_guarda_dopo".id;

CREATE SEQUENCE "Film_film_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE "Film_film_id_seq" OWNED BY "Film_film".id;

CREATE SEQUENCE "Film_film_preferito_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE "Film_film_preferito_id_seq" OWNED BY "Film_film_preferito".id;

CREATE SEQUENCE "Film_generefilm_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE "Film_generefilm_id_seq" OWNED BY "Film_generefilm".id;

CREATE SEQUENCE "Film_immagini_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE "Film_immagini_id_seq" OWNED BY "Film_immagini".id;

CREATE SEQUENCE "Film_segnalazionefilm_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE "Film_segnalazionefilm_id_seq" OWNED BY "Film_segnalazionefilm".id;

CREATE SEQUENCE "SerieTV_commentoanime_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE "SerieTV_commentoanime_id_seq" OWNED BY "SerieTV_commentoserietv".id;

CREATE SEQUENCE "SerieTV_episodi_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE "SerieTV_episodi_id_seq" OWNED BY "SerieTV_episodi".id;

CREATE SEQUENCE "SerieTV_genereserietv_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE "SerieTV_genereserietv_id_seq" OWNED BY "SerieTV_genereserietv".id;

CREATE SEQUENCE "SerieTV_immagini_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE "SerieTV_immagini_id_seq" OWNED BY "SerieTV_immagini".id;

CREATE SEQUENCE "SerieTV_segnalazioneserietv_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE "SerieTV_segnalazioneserietv_id_seq" OWNED BY "SerieTV_segnalazioneserietv".id;

CREATE SEQUENCE "SerieTV_serietv_genere_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE "SerieTV_serietv_genere_id_seq" OWNED BY "SerieTV_serietv_genere".id;

CREATE SEQUENCE "SerieTV_serietv_guarda_dopo_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE "SerieTV_serietv_guarda_dopo_id_seq" OWNED BY "SerieTV_serietv_guarda_dopo".id;

CREATE SEQUENCE "SerieTV_serietv_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE "SerieTV_serietv_id_seq" OWNED BY "SerieTV_serietv".id;

CREATE SEQUENCE "SerieTV_serietv_preferito_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE "SerieTV_serietv_preferito_id_seq" OWNED BY "SerieTV_serietv_preferito".id;

CREATE SEQUENCE "SerieTV_stagioni_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE "SerieTV_stagioni_id_seq" OWNED BY "SerieTV_stagioni".id;

CREATE SEQUENCE auth_user_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE auth_user_id_seq OWNED BY auth_user.id;

ALTER TABLE core_commentoprofilo ALTER COLUMN id ADD GENERATED BY DEFAULT AS IDENTITY (
    SEQUENCE NAME core_commentoprofilo_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);

ALTER TABLE core_illusionevoto ALTER COLUMN id ADD GENERATED BY DEFAULT AS IDENTITY (
    SEQUENCE NAME core_illusionevoto_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);

ALTER TABLE core_notifiche ALTER COLUMN id ADD GENERATED BY DEFAULT AS IDENTITY (
    SEQUENCE NAME core_notifiche_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);

CREATE SEQUENCE core_profilo_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE core_profilo_id_seq OWNED BY core_profilo.id;

CREATE SEQUENCE core_relazioneamici_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE core_relazioneamici_id_seq OWNED BY core_relazioneamici.id;

ALTER TABLE core_riprendivideo ALTER COLUMN id ADD GENERATED BY DEFAULT AS IDENTITY (
    SEQUENCE NAME core_riprendivideo_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);

CREATE SEQUENCE django_content_type_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE django_content_type_id_seq OWNED BY django_content_type.id;

-- ---------- Valori predefiniti degli id ----------

ALTER TABLE ONLY "Anime_anime" ALTER COLUMN id SET DEFAULT nextval('"Anime_anime_id_seq"'::regclass);

ALTER TABLE ONLY "Anime_anime_genere" ALTER COLUMN id SET DEFAULT nextval('"Anime_anime_genere_id_seq"'::regclass);

ALTER TABLE ONLY "Anime_anime_guarda_dopo" ALTER COLUMN id SET DEFAULT nextval('"Anime_anime_guarda_dopo_id_seq"'::regclass);

ALTER TABLE ONLY "Anime_anime_preferito" ALTER COLUMN id SET DEFAULT nextval('"Anime_anime_preferito_id_seq"'::regclass);

ALTER TABLE ONLY "Anime_commentoanime" ALTER COLUMN id SET DEFAULT nextval('"Anime_commentoanime_id_seq"'::regclass);

ALTER TABLE ONLY "Anime_episodi" ALTER COLUMN id SET DEFAULT nextval('"Anime_episodi_id_seq"'::regclass);

ALTER TABLE ONLY "Anime_genereanime" ALTER COLUMN id SET DEFAULT nextval('"Anime_genereanime_id_seq"'::regclass);

ALTER TABLE ONLY "Anime_immagini" ALTER COLUMN id SET DEFAULT nextval('"Anime_immagini_id_seq"'::regclass);

ALTER TABLE ONLY "Anime_segnalazioneanime" ALTER COLUMN id SET DEFAULT nextval('"Anime_segnalazioneanime_id_seq"'::regclass);

ALTER TABLE ONLY "Anime_specialivideo" ALTER COLUMN id SET DEFAULT nextval('"Anime_specialivideo_id_seq"'::regclass);

ALTER TABLE ONLY "Anime_stagioni" ALTER COLUMN id SET DEFAULT nextval('"Anime_stagioni_id_seq"'::regclass);

ALTER TABLE ONLY "Film_commento" ALTER COLUMN id SET DEFAULT nextval('"Film_commento_id_seq"'::regclass);

ALTER TABLE ONLY "Film_film" ALTER COLUMN id SET DEFAULT nextval('"Film_film_id_seq"'::regclass);

ALTER TABLE ONLY "Film_film_genere" ALTER COLUMN id SET DEFAULT nextval('"Film_film_generi_id_seq"'::regclass);

ALTER TABLE ONLY "Film_film_guarda_dopo" ALTER COLUMN id SET DEFAULT nextval('"Film_film_guarda_dopo_id_seq"'::regclass);

ALTER TABLE ONLY "Film_film_preferito" ALTER COLUMN id SET DEFAULT nextval('"Film_film_preferito_id_seq"'::regclass);

ALTER TABLE ONLY "Film_generefilm" ALTER COLUMN id SET DEFAULT nextval('"Film_generefilm_id_seq"'::regclass);

ALTER TABLE ONLY "Film_immagini" ALTER COLUMN id SET DEFAULT nextval('"Film_immagini_id_seq"'::regclass);

ALTER TABLE ONLY "Film_segnalazionefilm" ALTER COLUMN id SET DEFAULT nextval('"Film_segnalazionefilm_id_seq"'::regclass);

ALTER TABLE ONLY "SerieTV_commentoserietv" ALTER COLUMN id SET DEFAULT nextval('"SerieTV_commentoanime_id_seq"'::regclass);

ALTER TABLE ONLY "SerieTV_episodi" ALTER COLUMN id SET DEFAULT nextval('"SerieTV_episodi_id_seq"'::regclass);

ALTER TABLE ONLY "SerieTV_genereserietv" ALTER COLUMN id SET DEFAULT nextval('"SerieTV_genereserietv_id_seq"'::regclass);

ALTER TABLE ONLY "SerieTV_immagini" ALTER COLUMN id SET DEFAULT nextval('"SerieTV_immagini_id_seq"'::regclass);

ALTER TABLE ONLY "SerieTV_segnalazioneserietv" ALTER COLUMN id SET DEFAULT nextval('"SerieTV_segnalazioneserietv_id_seq"'::regclass);

ALTER TABLE ONLY "SerieTV_serietv" ALTER COLUMN id SET DEFAULT nextval('"SerieTV_serietv_id_seq"'::regclass);

ALTER TABLE ONLY "SerieTV_serietv_genere" ALTER COLUMN id SET DEFAULT nextval('"SerieTV_serietv_genere_id_seq"'::regclass);

ALTER TABLE ONLY "SerieTV_serietv_guarda_dopo" ALTER COLUMN id SET DEFAULT nextval('"SerieTV_serietv_guarda_dopo_id_seq"'::regclass);

ALTER TABLE ONLY "SerieTV_serietv_preferito" ALTER COLUMN id SET DEFAULT nextval('"SerieTV_serietv_preferito_id_seq"'::regclass);

ALTER TABLE ONLY "SerieTV_stagioni" ALTER COLUMN id SET DEFAULT nextval('"SerieTV_stagioni_id_seq"'::regclass);

ALTER TABLE ONLY auth_user ALTER COLUMN id SET DEFAULT nextval('auth_user_id_seq'::regclass);

ALTER TABLE ONLY core_profilo ALTER COLUMN id SET DEFAULT nextval('core_profilo_id_seq'::regclass);

ALTER TABLE ONLY core_relazioneamici ALTER COLUMN id SET DEFAULT nextval('core_relazioneamici_id_seq'::regclass);

ALTER TABLE ONLY django_content_type ALTER COLUMN id SET DEFAULT nextval('django_content_type_id_seq'::regclass);

-- ---------- Chiavi primarie e vincoli di unicità ----------

ALTER TABLE ONLY "Anime_anime_genere"
    ADD CONSTRAINT "Anime_anime_genere_anime_id_genereanime_id_4db72b7a_uniq" UNIQUE (anime_id, genereanime_id);

ALTER TABLE ONLY "Anime_anime_genere"
    ADD CONSTRAINT "Anime_anime_genere_pkey" PRIMARY KEY (id);

ALTER TABLE ONLY "Anime_anime_guarda_dopo"
    ADD CONSTRAINT "Anime_anime_guarda_dopo_anime_id_profilo_id_26bcd389_uniq" UNIQUE (anime_id, profilo_id);

ALTER TABLE ONLY "Anime_anime_guarda_dopo"
    ADD CONSTRAINT "Anime_anime_guarda_dopo_pkey" PRIMARY KEY (id);

ALTER TABLE ONLY "Anime_anime"
    ADD CONSTRAINT "Anime_anime_id_meilisearch_key" UNIQUE (id_meilisearch);

ALTER TABLE ONLY "Anime_anime"
    ADD CONSTRAINT "Anime_anime_pkey" PRIMARY KEY (id);

ALTER TABLE ONLY "Anime_anime_preferito"
    ADD CONSTRAINT "Anime_anime_preferito_anime_id_profilo_id_0bea2331_uniq" UNIQUE (anime_id, profilo_id);

ALTER TABLE ONLY "Anime_anime_preferito"
    ADD CONSTRAINT "Anime_anime_preferito_pkey" PRIMARY KEY (id);

ALTER TABLE ONLY "Anime_anime"
    ADD CONSTRAINT "Anime_anime_slug_8d4bd230_uniq" UNIQUE (slug);

ALTER TABLE ONLY "Anime_commentoanime"
    ADD CONSTRAINT "Anime_commentoanime_pkey" PRIMARY KEY (id);

ALTER TABLE ONLY "Anime_episodi"
    ADD CONSTRAINT "Anime_episodi_pkey" PRIMARY KEY (id);

ALTER TABLE ONLY "Anime_genereanime"
    ADD CONSTRAINT "Anime_genereanime_pkey" PRIMARY KEY (id);

ALTER TABLE ONLY "Anime_immagini"
    ADD CONSTRAINT "Anime_immagini_pkey" PRIMARY KEY (id);

ALTER TABLE ONLY "Anime_segnalazioneanime"
    ADD CONSTRAINT "Anime_segnalazioneanime_pkey" PRIMARY KEY (id);

ALTER TABLE ONLY "Anime_specialivideo"
    ADD CONSTRAINT "Anime_specialivideo_pkey" PRIMARY KEY (id);

ALTER TABLE ONLY "Anime_stagioni"
    ADD CONSTRAINT "Anime_stagioni_pkey" PRIMARY KEY (id);

ALTER TABLE ONLY "Film_commento"
    ADD CONSTRAINT "Film_commento_pkey" PRIMARY KEY (id);

ALTER TABLE ONLY "Film_film_genere"
    ADD CONSTRAINT "Film_film_generi_film_id_generefilm_id_c492f40e_uniq" UNIQUE (film_id, generefilm_id);

ALTER TABLE ONLY "Film_film_genere"
    ADD CONSTRAINT "Film_film_generi_pkey" PRIMARY KEY (id);

ALTER TABLE ONLY "Film_film_guarda_dopo"
    ADD CONSTRAINT "Film_film_guarda_dopo_film_id_profilo_id_b7158c68_uniq" UNIQUE (film_id, profilo_id);

ALTER TABLE ONLY "Film_film_guarda_dopo"
    ADD CONSTRAINT "Film_film_guarda_dopo_pkey" PRIMARY KEY (id);

ALTER TABLE ONLY "Film_film"
    ADD CONSTRAINT "Film_film_id_meilisearch_key" UNIQUE (id_meilisearch);

ALTER TABLE ONLY "Film_film"
    ADD CONSTRAINT "Film_film_pkey" PRIMARY KEY (id);

ALTER TABLE ONLY "Film_film_preferito"
    ADD CONSTRAINT "Film_film_preferito_film_id_profilo_id_d285c137_uniq" UNIQUE (film_id, profilo_id);

ALTER TABLE ONLY "Film_film_preferito"
    ADD CONSTRAINT "Film_film_preferito_pkey" PRIMARY KEY (id);

ALTER TABLE ONLY "Film_film"
    ADD CONSTRAINT "Film_film_slug_89023051_uniq" UNIQUE (slug);

ALTER TABLE ONLY "Film_generefilm"
    ADD CONSTRAINT "Film_generefilm_pkey" PRIMARY KEY (id);

ALTER TABLE ONLY "Film_immagini"
    ADD CONSTRAINT "Film_immagini_pkey" PRIMARY KEY (id);

ALTER TABLE ONLY "Film_segnalazionefilm"
    ADD CONSTRAINT "Film_segnalazionefilm_pkey" PRIMARY KEY (id);

ALTER TABLE ONLY "SerieTV_commentoserietv"
    ADD CONSTRAINT "SerieTV_commentoanime_pkey" PRIMARY KEY (id);

ALTER TABLE ONLY "SerieTV_episodi"
    ADD CONSTRAINT "SerieTV_episodi_pkey" PRIMARY KEY (id);

ALTER TABLE ONLY "SerieTV_genereserietv"
    ADD CONSTRAINT "SerieTV_genereserietv_pkey" PRIMARY KEY (id);

ALTER TABLE ONLY "SerieTV_immagini"
    ADD CONSTRAINT "SerieTV_immagini_pkey" PRIMARY KEY (id);

ALTER TABLE ONLY "SerieTV_segnalazioneserietv"
    ADD CONSTRAINT "SerieTV_segnalazioneserietv_pkey" PRIMARY KEY (id);

ALTER TABLE ONLY "SerieTV_serietv_genere"
    ADD CONSTRAINT "SerieTV_serietv_genere_pkey" PRIMARY KEY (id);

ALTER TABLE ONLY "SerieTV_serietv_genere"
    ADD CONSTRAINT "SerieTV_serietv_genere_serietv_id_genereserietv_2fec3b6d_uniq" UNIQUE (serietv_id, genereserietv_id);

ALTER TABLE ONLY "SerieTV_serietv_guarda_dopo"
    ADD CONSTRAINT "SerieTV_serietv_guarda_dopo_pkey" PRIMARY KEY (id);

ALTER TABLE ONLY "SerieTV_serietv_guarda_dopo"
    ADD CONSTRAINT "SerieTV_serietv_guarda_dopo_serietv_id_profilo_id_853adfc2_uniq" UNIQUE (serietv_id, profilo_id);

ALTER TABLE ONLY "SerieTV_serietv"
    ADD CONSTRAINT "SerieTV_serietv_id_meilisearch_key" UNIQUE (id_meilisearch);

ALTER TABLE ONLY "SerieTV_serietv"
    ADD CONSTRAINT "SerieTV_serietv_pkey" PRIMARY KEY (id);

ALTER TABLE ONLY "SerieTV_serietv_preferito"
    ADD CONSTRAINT "SerieTV_serietv_preferito_pkey" PRIMARY KEY (id);

ALTER TABLE ONLY "SerieTV_serietv_preferito"
    ADD CONSTRAINT "SerieTV_serietv_preferito_serietv_id_profilo_id_a1b27e53_uniq" UNIQUE (serietv_id, profilo_id);

ALTER TABLE ONLY "SerieTV_serietv"
    ADD CONSTRAINT "SerieTV_serietv_slug_cd91aad7_uniq" UNIQUE (slug);

ALTER TABLE ONLY "SerieTV_stagioni"
    ADD CONSTRAINT "SerieTV_stagioni_pkey" PRIMARY KEY (id);

ALTER TABLE ONLY auth_user
    ADD CONSTRAINT auth_user_pkey PRIMARY KEY (id);

ALTER TABLE ONLY auth_user
    ADD CONSTRAINT auth_user_username_key UNIQUE (username);

ALTER TABLE ONLY authtoken_token
    ADD CONSTRAINT authtoken_token_pkey PRIMARY KEY (key);

ALTER TABLE ONLY authtoken_token
    ADD CONSTRAINT authtoken_token_user_id_key UNIQUE (user_id);

ALTER TABLE ONLY core_commentoprofilo
    ADD CONSTRAINT core_commentoprofilo_pkey PRIMARY KEY (id);

ALTER TABLE ONLY core_illusionevoto
    ADD CONSTRAINT core_illusionevoto_pkey PRIMARY KEY (id);

ALTER TABLE ONLY core_illusionevoto
    ADD CONSTRAINT core_illusionevoto_user_id_content_type_id__4da62955_uniq UNIQUE (user_id, content_type_id, object_id);

ALTER TABLE ONLY core_notifiche
    ADD CONSTRAINT core_notifiche_pkey PRIMARY KEY (id);

ALTER TABLE ONLY core_profilo
    ADD CONSTRAINT core_profilo_pkey PRIMARY KEY (id);

ALTER TABLE ONLY core_profilo
    ADD CONSTRAINT core_profilo_user_id_key UNIQUE (user_id);

ALTER TABLE ONLY core_relazioneamici
    ADD CONSTRAINT core_relazioneamici_pkey PRIMARY KEY (id);

ALTER TABLE ONLY core_riprendivideo
    ADD CONSTRAINT core_riprendivideo_pkey PRIMARY KEY (id);

ALTER TABLE ONLY django_content_type
    ADD CONSTRAINT django_content_type_app_label_model_76bd3d3b_uniq UNIQUE (app_label, model);

ALTER TABLE ONLY django_content_type
    ADD CONSTRAINT django_content_type_pkey PRIMARY KEY (id);

-- ---------- Indici ----------

CREATE INDEX "Anime_anime_genere_anime_id_e0503b06" ON "Anime_anime_genere" USING btree (anime_id);

CREATE INDEX "Anime_anime_genere_genereanime_id_79f06084" ON "Anime_anime_genere" USING btree (genereanime_id);

CREATE INDEX "Anime_anime_guarda_dopo_anime_id_c56e97e8" ON "Anime_anime_guarda_dopo" USING btree (anime_id);

CREATE INDEX "Anime_anime_guarda_dopo_profilo_id_c5bb398c" ON "Anime_anime_guarda_dopo" USING btree (profilo_id);

CREATE INDEX "Anime_anime_id_meilisearch_b27762ee_like" ON "Anime_anime" USING btree (id_meilisearch varchar_pattern_ops);

CREATE INDEX "Anime_anime_preferito_anime_id_89103188" ON "Anime_anime_preferito" USING btree (anime_id);

CREATE INDEX "Anime_anime_preferito_profilo_id_8d163282" ON "Anime_anime_preferito" USING btree (profilo_id);

CREATE INDEX "Anime_anime_slug_8d4bd230_like" ON "Anime_anime" USING btree (slug varchar_pattern_ops);

CREATE INDEX "Anime_commentoanime_media_id_a9c6bc3b" ON "Anime_commentoanime" USING btree (media_id);

CREATE INDEX "Anime_commentoanime_utente_id_63b5dec2" ON "Anime_commentoanime" USING btree (utente_id);

CREATE INDEX "Anime_episodi_stagione_id_5e2e9f6e" ON "Anime_episodi" USING btree (stagione_id);

CREATE INDEX "Anime_immagini_anime_id_e0e0e288" ON "Anime_immagini" USING btree (anime_id);

CREATE INDEX "Anime_segnalazioneanime_anime_id_52536c06" ON "Anime_segnalazioneanime" USING btree (anime_id);

CREATE INDEX "Anime_segnalazioneanime_utente_id_c5339575" ON "Anime_segnalazioneanime" USING btree (utente_id);

CREATE INDEX "Anime_specialivideo_stagione_id_d0d4d122" ON "Anime_specialivideo" USING btree (stagione_id);

CREATE INDEX "Anime_stagioni_anime_id_3668ed23" ON "Anime_stagioni" USING btree (anime_id);

CREATE INDEX "Film_commento_film_id_2235a9c5" ON "Film_commento" USING btree (media_id);

CREATE INDEX "Film_commento_utente_id_a1c74cce" ON "Film_commento" USING btree (utente_id);

CREATE INDEX "Film_film_generi_film_id_a00d23a1" ON "Film_film_genere" USING btree (film_id);

CREATE INDEX "Film_film_generi_generefilm_id_6d933f22" ON "Film_film_genere" USING btree (generefilm_id);

CREATE INDEX "Film_film_guarda_dopo_film_id_b35fdf6b" ON "Film_film_guarda_dopo" USING btree (film_id);

CREATE INDEX "Film_film_guarda_dopo_profilo_id_9db3d1f5" ON "Film_film_guarda_dopo" USING btree (profilo_id);

CREATE INDEX "Film_film_id_meilisearch_22e7b68d_like" ON "Film_film" USING btree (id_meilisearch varchar_pattern_ops);

CREATE INDEX "Film_film_preferito_film_id_f68c5d86" ON "Film_film_preferito" USING btree (film_id);

CREATE INDEX "Film_film_preferito_profilo_id_8e1b3953" ON "Film_film_preferito" USING btree (profilo_id);

CREATE INDEX "Film_film_slug_89023051_like" ON "Film_film" USING btree (slug varchar_pattern_ops);

CREATE INDEX "Film_immagini_film_id_28c4db4e" ON "Film_immagini" USING btree (film_id);

CREATE INDEX "Film_segnalazionefilm_film_id_07dfb0cc" ON "Film_segnalazionefilm" USING btree (film_id);

CREATE INDEX "Film_segnalazionefilm_utente_id_eeb5607b" ON "Film_segnalazionefilm" USING btree (utente_id);

CREATE INDEX "SerieTV_commentoanime_media_id_002ecd5d" ON "SerieTV_commentoserietv" USING btree (media_id);

CREATE INDEX "SerieTV_commentoanime_utente_id_a0e08415" ON "SerieTV_commentoserietv" USING btree (utente_id);

CREATE INDEX "SerieTV_episodi_stagione_id_f58b7246" ON "SerieTV_episodi" USING btree (stagione_id);

CREATE INDEX "SerieTV_immagini_serietv_id_88bf62c3" ON "SerieTV_immagini" USING btree (serietv_id);

CREATE INDEX "SerieTV_segnalazioneserietv_serietv_id_7411e61c" ON "SerieTV_segnalazioneserietv" USING btree (serietv_id);

CREATE INDEX "SerieTV_segnalazioneserietv_utente_id_d535aa2b" ON "SerieTV_segnalazioneserietv" USING btree (utente_id);

CREATE INDEX "SerieTV_serietv_genere_genereserietv_id_75ff9512" ON "SerieTV_serietv_genere" USING btree (genereserietv_id);

CREATE INDEX "SerieTV_serietv_genere_serietv_id_5d253e7d" ON "SerieTV_serietv_genere" USING btree (serietv_id);

CREATE INDEX "SerieTV_serietv_guarda_dopo_profilo_id_fe8b79e6" ON "SerieTV_serietv_guarda_dopo" USING btree (profilo_id);

CREATE INDEX "SerieTV_serietv_guarda_dopo_serietv_id_f0836df0" ON "SerieTV_serietv_guarda_dopo" USING btree (serietv_id);

CREATE INDEX "SerieTV_serietv_id_meilisearch_f8bc9ad7_like" ON "SerieTV_serietv" USING btree (id_meilisearch varchar_pattern_ops);

CREATE INDEX "SerieTV_serietv_preferito_profilo_id_2052e93d" ON "SerieTV_serietv_preferito" USING btree (profilo_id);

CREATE INDEX "SerieTV_serietv_preferito_serietv_id_5b655967" ON "SerieTV_serietv_preferito" USING btree (serietv_id);

CREATE INDEX "SerieTV_serietv_slug_cd91aad7_like" ON "SerieTV_serietv" USING btree (slug varchar_pattern_ops);

CREATE INDEX "SerieTV_stagioni_serie_tv_id_b162160d" ON "SerieTV_stagioni" USING btree (serie_tv_id);

CREATE INDEX auth_user_username_6821ab7c_like ON auth_user USING btree (username varchar_pattern_ops);

CREATE INDEX authtoken_token_key_10f0b77e_like ON authtoken_token USING btree (key varchar_pattern_ops);

CREATE INDEX core_illusionevoto_content_type_id_36f421a4 ON core_illusionevoto USING btree (content_type_id);

CREATE INDEX core_illusionevoto_user_id_aeb1a904 ON core_illusionevoto USING btree (user_id);

CREATE INDEX core_notifiche_user_id_27f3ee48 ON core_notifiche USING btree (user_id);

CREATE INDEX core_profilo_commento_immagine_id_3367eea6 ON core_profilo USING btree (commento_immagine_id);

CREATE INDEX core_relazioneamici_destinatario_id_65d23516 ON core_relazioneamici USING btree (destinatario_id);

CREATE INDEX core_relazioneamici_mittente_id_06893436 ON core_relazioneamici USING btree (mittente_id);

CREATE INDEX core_riprendivideo_content_type_id_00f50724 ON core_riprendivideo USING btree (content_type_id);

CREATE INDEX core_riprendivideo_utente_id_c963b431 ON core_riprendivideo USING btree (utente_id);

-- ---------- Chiavi esterne ----------

ALTER TABLE ONLY "Anime_anime_genere"
    ADD CONSTRAINT "Anime_anime_genere_anime_id_e0503b06_fk_Anime_anime_id" FOREIGN KEY (anime_id) REFERENCES "Anime_anime"(id) DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE ONLY "Anime_anime_genere"
    ADD CONSTRAINT "Anime_anime_genere_genereanime_id_79f06084_fk_Anime_gen" FOREIGN KEY (genereanime_id) REFERENCES "Anime_genereanime"(id) DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE ONLY "Anime_anime_guarda_dopo"
    ADD CONSTRAINT "Anime_anime_guarda_dopo_anime_id_c56e97e8_fk_Anime_anime_id" FOREIGN KEY (anime_id) REFERENCES "Anime_anime"(id) DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE ONLY "Anime_anime_guarda_dopo"
    ADD CONSTRAINT "Anime_anime_guarda_dopo_profilo_id_c5bb398c_fk_core_profilo_id" FOREIGN KEY (profilo_id) REFERENCES core_profilo(id) DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE ONLY "Anime_anime_preferito"
    ADD CONSTRAINT "Anime_anime_preferito_anime_id_89103188_fk_Anime_anime_id" FOREIGN KEY (anime_id) REFERENCES "Anime_anime"(id) DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE ONLY "Anime_anime_preferito"
    ADD CONSTRAINT "Anime_anime_preferito_profilo_id_8d163282_fk_core_profilo_id" FOREIGN KEY (profilo_id) REFERENCES core_profilo(id) DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE ONLY "Anime_commentoanime"
    ADD CONSTRAINT "Anime_commentoanime_media_id_a9c6bc3b_fk_Anime_anime_id" FOREIGN KEY (media_id) REFERENCES "Anime_anime"(id) DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE ONLY "Anime_commentoanime"
    ADD CONSTRAINT "Anime_commentoanime_utente_id_63b5dec2_fk_core_profilo_id" FOREIGN KEY (utente_id) REFERENCES core_profilo(id) DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE ONLY "Anime_episodi"
    ADD CONSTRAINT "Anime_episodi_stagione_id_5e2e9f6e_fk_Anime_stagioni_id" FOREIGN KEY (stagione_id) REFERENCES "Anime_stagioni"(id) DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE ONLY "Anime_immagini"
    ADD CONSTRAINT "Anime_immagini_anime_id_e0e0e288_fk_Anime_anime_id" FOREIGN KEY (anime_id) REFERENCES "Anime_anime"(id) DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE ONLY "Anime_segnalazioneanime"
    ADD CONSTRAINT "Anime_segnalazioneanime_anime_id_52536c06_fk_Anime_anime_id" FOREIGN KEY (anime_id) REFERENCES "Anime_anime"(id) DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE ONLY "Anime_segnalazioneanime"
    ADD CONSTRAINT "Anime_segnalazioneanime_utente_id_c5339575_fk_core_profilo_id" FOREIGN KEY (utente_id) REFERENCES core_profilo(id) DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE ONLY "Anime_specialivideo"
    ADD CONSTRAINT "Anime_specialivideo_stagione_id_d0d4d122_fk_Anime_stagioni_id" FOREIGN KEY (stagione_id) REFERENCES "Anime_stagioni"(id) DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE ONLY "Anime_stagioni"
    ADD CONSTRAINT "Anime_stagioni_anime_id_3668ed23_fk_Anime_anime_id" FOREIGN KEY (anime_id) REFERENCES "Anime_anime"(id) DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE ONLY "Film_commento"
    ADD CONSTRAINT "Film_commento_media_id_efc213f8_fk_Film_film_id" FOREIGN KEY (media_id) REFERENCES "Film_film"(id) DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE ONLY "Film_commento"
    ADD CONSTRAINT "Film_commento_utente_id_a1c74cce_fk_core_profilo_id" FOREIGN KEY (utente_id) REFERENCES core_profilo(id) DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE ONLY "Film_film_genere"
    ADD CONSTRAINT "Film_film_genere_film_id_6aa474db_fk_Film_film_id" FOREIGN KEY (film_id) REFERENCES "Film_film"(id) DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE ONLY "Film_film_genere"
    ADD CONSTRAINT "Film_film_genere_generefilm_id_72330ae1_fk_Film_generefilm_id" FOREIGN KEY (generefilm_id) REFERENCES "Film_generefilm"(id) DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE ONLY "Film_film_guarda_dopo"
    ADD CONSTRAINT "Film_film_guarda_dopo_film_id_b35fdf6b_fk_Film_film_id" FOREIGN KEY (film_id) REFERENCES "Film_film"(id) DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE ONLY "Film_film_guarda_dopo"
    ADD CONSTRAINT "Film_film_guarda_dopo_profilo_id_9db3d1f5_fk_core_profilo_id" FOREIGN KEY (profilo_id) REFERENCES core_profilo(id) DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE ONLY "Film_film_preferito"
    ADD CONSTRAINT "Film_film_preferito_film_id_f68c5d86_fk_Film_film_id" FOREIGN KEY (film_id) REFERENCES "Film_film"(id) DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE ONLY "Film_film_preferito"
    ADD CONSTRAINT "Film_film_preferito_profilo_id_8e1b3953_fk_core_profilo_id" FOREIGN KEY (profilo_id) REFERENCES core_profilo(id) DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE ONLY "Film_immagini"
    ADD CONSTRAINT "Film_immagini_film_id_28c4db4e_fk_Film_film_id" FOREIGN KEY (film_id) REFERENCES "Film_film"(id) DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE ONLY "Film_segnalazionefilm"
    ADD CONSTRAINT "Film_segnalazionefilm_film_id_07dfb0cc_fk_Film_film_id" FOREIGN KEY (film_id) REFERENCES "Film_film"(id) DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE ONLY "Film_segnalazionefilm"
    ADD CONSTRAINT "Film_segnalazionefilm_utente_id_eeb5607b_fk_core_profilo_id" FOREIGN KEY (utente_id) REFERENCES core_profilo(id) DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE ONLY "SerieTV_commentoserietv"
    ADD CONSTRAINT "SerieTV_commentoanime_media_id_002ecd5d_fk_SerieTV_serietv_id" FOREIGN KEY (media_id) REFERENCES "SerieTV_serietv"(id) DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE ONLY "SerieTV_commentoserietv"
    ADD CONSTRAINT "SerieTV_commentoanime_utente_id_a0e08415_fk_core_profilo_id" FOREIGN KEY (utente_id) REFERENCES core_profilo(id) DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE ONLY "SerieTV_episodi"
    ADD CONSTRAINT "SerieTV_episodi_stagione_id_f58b7246_fk_SerieTV_stagioni_id" FOREIGN KEY (stagione_id) REFERENCES "SerieTV_stagioni"(id) DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE ONLY "SerieTV_immagini"
    ADD CONSTRAINT "SerieTV_immagini_serietv_id_88bf62c3_fk_SerieTV_serietv_id" FOREIGN KEY (serietv_id) REFERENCES "SerieTV_serietv"(id) DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE ONLY "SerieTV_segnalazioneserietv"
    ADD CONSTRAINT "SerieTV_segnalazione_serietv_id_7411e61c_fk_SerieTV_s" FOREIGN KEY (serietv_id) REFERENCES "SerieTV_serietv"(id) DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE ONLY "SerieTV_segnalazioneserietv"
    ADD CONSTRAINT "SerieTV_segnalazione_utente_id_d535aa2b_fk_core_prof" FOREIGN KEY (utente_id) REFERENCES core_profilo(id) DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE ONLY "SerieTV_serietv_genere"
    ADD CONSTRAINT "SerieTV_serietv_gene_genereserietv_id_75ff9512_fk_SerieTV_g" FOREIGN KEY (genereserietv_id) REFERENCES "SerieTV_genereserietv"(id) DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE ONLY "SerieTV_serietv_genere"
    ADD CONSTRAINT "SerieTV_serietv_gene_serietv_id_5d253e7d_fk_SerieTV_s" FOREIGN KEY (serietv_id) REFERENCES "SerieTV_serietv"(id) DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE ONLY "SerieTV_serietv_guarda_dopo"
    ADD CONSTRAINT "SerieTV_serietv_guar_profilo_id_fe8b79e6_fk_core_prof" FOREIGN KEY (profilo_id) REFERENCES core_profilo(id) DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE ONLY "SerieTV_serietv_guarda_dopo"
    ADD CONSTRAINT "SerieTV_serietv_guar_serietv_id_f0836df0_fk_SerieTV_s" FOREIGN KEY (serietv_id) REFERENCES "SerieTV_serietv"(id) DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE ONLY "SerieTV_serietv_preferito"
    ADD CONSTRAINT "SerieTV_serietv_pref_profilo_id_2052e93d_fk_core_prof" FOREIGN KEY (profilo_id) REFERENCES core_profilo(id) DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE ONLY "SerieTV_serietv_preferito"
    ADD CONSTRAINT "SerieTV_serietv_pref_serietv_id_5b655967_fk_SerieTV_s" FOREIGN KEY (serietv_id) REFERENCES "SerieTV_serietv"(id) DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE ONLY "SerieTV_stagioni"
    ADD CONSTRAINT "SerieTV_stagioni_serie_tv_id_b162160d_fk_SerieTV_serietv_id" FOREIGN KEY (serie_tv_id) REFERENCES "SerieTV_serietv"(id) DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE ONLY authtoken_token
    ADD CONSTRAINT authtoken_token_user_id_35299eff_fk_auth_user_id FOREIGN KEY (user_id) REFERENCES auth_user(id) DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE ONLY core_illusionevoto
    ADD CONSTRAINT core_illusionevoto_content_type_id_36f421a4_fk_django_co FOREIGN KEY (content_type_id) REFERENCES django_content_type(id) DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE ONLY core_illusionevoto
    ADD CONSTRAINT core_illusionevoto_user_id_aeb1a904_fk_auth_user_id FOREIGN KEY (user_id) REFERENCES auth_user(id) DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE ONLY core_notifiche
    ADD CONSTRAINT core_notifiche_user_id_27f3ee48_fk_core_profilo_id FOREIGN KEY (user_id) REFERENCES core_profilo(id) DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE ONLY core_profilo
    ADD CONSTRAINT core_profilo_commento_immagine_id_3367eea6_fk_core_comm FOREIGN KEY (commento_immagine_id) REFERENCES core_commentoprofilo(id) DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE ONLY core_profilo
    ADD CONSTRAINT core_profilo_user_id_d4433612_fk_auth_user_id FOREIGN KEY (user_id) REFERENCES auth_user(id) DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE ONLY core_relazioneamici
    ADD CONSTRAINT core_relazioneamici_destinatario_id_65d23516_fk_core_profilo_id FOREIGN KEY (destinatario_id) REFERENCES core_profilo(id) DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE ONLY core_relazioneamici
    ADD CONSTRAINT core_relazioneamici_mittente_id_06893436_fk_core_profilo_id FOREIGN KEY (mittente_id) REFERENCES core_profilo(id) DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE ONLY core_riprendivideo
    ADD CONSTRAINT core_riprendivideo_content_type_id_00f50724_fk_django_co FOREIGN KEY (content_type_id) REFERENCES django_content_type(id) DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE ONLY core_riprendivideo
    ADD CONSTRAINT core_riprendivideo_utente_id_c963b431_fk_core_profilo_id FOREIGN KEY (utente_id) REFERENCES core_profilo(id) DEFERRABLE INITIALLY DEFERRED;

-- ---------- Dati di base ----------

-- Tipi di contenuto dei riferimenti generici ("continua a guardare", voti): in Django li crea
-- migrate, qui servono subito perché l'API li cerca per (app_label, model).
INSERT INTO django_content_type (app_label, model) VALUES
    ('Film', 'film'),
    ('Anime', 'anime'),
    ('Anime', 'episodi'),
    ('Anime', 'specialivideo'),
    ('SerieTV', 'serietv'),
    ('SerieTV', 'episodi');
