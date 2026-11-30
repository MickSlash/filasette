import { memo, useMemo, useCallback } from 'react'
import useLastMedia from '../hooks/useLastMedia';
import ListMedia from './ListMedia';
import { Text, ActivityIndicator } from 'react-native';

const LastestMedia = () => {
    const { data: popular, error, fetchNextPage, isLoading } = useLastMedia();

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
            titolo="Ultimi Caricamenti" 
            content={items} 
        />
    );
}

export default memo(LastestMedia)