import { memo, useMemo, useCallback } from 'react'
import usePopularMedia from '../hooks/usePopularMedia';
import ListMedia from './ListMedia';
import { Text, ActivityIndicator } from 'react-native';

const PopularMedia = () => {
    const { data: popular, error, fetchNextPage, isLoading } = usePopularMedia();

    const items = useMemo(() => 
        popular?.pages.flatMap(page => page.results) ?? [],
        [popular]
    );

    const handleFetchNext = useCallback(() => {
        fetchNextPage();
    }, [fetchNextPage]);

    if (error) return <Text style={{color: 'white'}}>Error : {error.message}</Text>;
    if (isLoading && items.length === 0) return <ActivityIndicator animating={true} size="large" color="#FFF" />;
    if (!popular) return null;
    
    return (
        <ListMedia 
            style={'my-4'} 
            fetchData={handleFetchNext}  
            titolo="Popolari" 
            content={items} 
        />
    );
}

export default memo(PopularMedia)