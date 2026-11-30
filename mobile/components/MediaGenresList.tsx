import { memo, useEffect, useRef, useState } from 'react'
import useGenresMedia from '../hooks/useGenresMedia';
import ListMedia from './ListMedia';
import { Text } from 'react-native';
import { useGenresType } from "../hooks/getGenresType";
import { MediaListSkeleton } from './skeletons';

const MediaGenresList = () => {
    const { data: movie_genre, isLoading: isLoadingMovieGenre } = useGenresType("film");
    const { data: tv_genre, isLoading: isLoadingTVGenre } = useGenresType("serietv");
    const { data: anime_genre, isLoading: isLoadingAnimeGenre } = useGenresType("anime");

    const [randomGenres, setRandomGenres] = useState({
        movie: "",
        tv: "",
        anime: ""
    });

    const pickedGenres = useRef(false);

    useEffect(() => {
        if (pickedGenres.current) return;
        if (movie_genre && tv_genre && anime_genre) {
            pickedGenres.current = true;
            setRandomGenres({
                movie: movie_genre[Math.floor(Math.random() * movie_genre.length)].genere,
                tv: tv_genre[Math.floor(Math.random() * tv_genre.length)].genere,
                anime: anime_genre[Math.floor(Math.random() * anime_genre.length)].genere
            });
        }
    }, [movie_genre, tv_genre, anime_genre]);

    const { data: film, isFetching: isFetchingFilm, error } = useGenresMedia("film", randomGenres.movie);
    const { data: serietv, isFetching: isLoadingTV, error: errorTV } = useGenresMedia("serietv", randomGenres.tv);
    const { data: anime, isFetching: isLoadingAnime, error: errorAnime } = useGenresMedia("anime", randomGenres.anime);

    if ((isLoadingMovieGenre || isLoadingTVGenre || isLoadingAnimeGenre) && (!movie_genre || !tv_genre || !anime_genre)) {
        return (
            <>
                <MediaListSkeleton numberOfCards={5} />
                <MediaListSkeleton numberOfCards={5} />
                <MediaListSkeleton numberOfCards={5} />
            </>
        );
    }

    const hasMediaData = Boolean(film?.results && serietv?.results && anime?.results);
    if ((isFetchingFilm || isLoadingTV || isLoadingAnime) && !hasMediaData) {
        return (
            <>
                <MediaListSkeleton numberOfCards={5} />
                <MediaListSkeleton numberOfCards={5} />
                <MediaListSkeleton numberOfCards={5} />
            </>
        );
    }

    if (error) return <Text>Errore : {error.message}</Text>;
    if (errorTV) return <Text>Errore : {errorTV.message}</Text>;
    if (errorAnime) return <Text>Errore : {errorAnime.message}</Text>;

    return (
        <>
            <ListMedia style={'my-4'} titolo={`Film ${randomGenres.movie}`} content={film?.results} />
            <ListMedia style={'my-4'} titolo={`Serie TV ${randomGenres.tv}`} content={serietv?.results} />
            <ListMedia style={'my-4'} titolo={`Anime ${randomGenres.anime}`} content={anime?.results} />
        </>
    );
}

export default memo(MediaGenresList);