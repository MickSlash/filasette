-- Generi di riferimento del catalogo. Su un database nuovo le tabelle dei generi sono vuote e
-- l'import da TMDB (src/admin/tmdb.rs, match_genres/genre_aliases) non troverebbe corrispondenze.
-- I nomi sono scelti perché corrispondano ai generi di TMDB in it-IT:
--   film:  Azione, Avventura, Animazione, Commedia, Crime, Documentario, Dramma (-> Drammatico),
--          Famiglia, Fantasy, Storia (-> Storico), Horror, Musica (-> Musicale), Mistero,
--          Romance (-> Romantico), Fantascienza, Thriller, Guerra, Western
--   serie: Action & Adventure (-> Azione, Avventura), Sci-Fi & Fantasy (-> Fantascienza, Fantasy),
--          War & Politics (-> Guerra), Kids (-> Bambini), Reality, Soap, ...
--   anime: come le serie, più "Anime", che l'import aggiunge sempre agli anime.
-- Un nome già presente (anche con maiuscole diverse) non viene duplicato.

INSERT INTO "Film_generefilm" (genere)
SELECT v.genere
FROM (VALUES
    ('Azione'), ('Avventura'), ('Animazione'), ('Commedia'), ('Crime'), ('Documentario'),
    ('Drammatico'), ('Famiglia'), ('Fantascienza'), ('Fantasy'), ('Guerra'), ('Horror'),
    ('Mistero'), ('Musicale'), ('Romantico'), ('Storico'), ('Thriller'), ('Western')
) AS v(genere)
WHERE NOT EXISTS (SELECT 1 FROM "Film_generefilm" g WHERE lower(g.genere) = lower(v.genere));

INSERT INTO "SerieTV_genereserietv" (genere)
SELECT v.genere
FROM (VALUES
    ('Azione'), ('Avventura'), ('Animazione'), ('Bambini'), ('Commedia'), ('Crime'),
    ('Documentario'), ('Drammatico'), ('Famiglia'), ('Fantascienza'), ('Fantasy'), ('Guerra'),
    ('Mistero'), ('Reality'), ('Soap'), ('Western')
) AS v(genere)
WHERE NOT EXISTS (SELECT 1 FROM "SerieTV_genereserietv" g WHERE lower(g.genere) = lower(v.genere));

INSERT INTO "Anime_genereanime" (genere)
SELECT v.genere
FROM (VALUES
    ('Anime'), ('Azione'), ('Avventura'), ('Bambini'), ('Commedia'), ('Crime'), ('Drammatico'),
    ('Famiglia'), ('Fantascienza'), ('Fantasy'), ('Guerra'), ('Mistero')
) AS v(genere)
WHERE NOT EXISTS (SELECT 1 FROM "Anime_genereanime" g WHERE lower(g.genere) = lower(v.genere));
