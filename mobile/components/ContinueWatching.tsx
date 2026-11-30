import { memo } from 'react'
import ListMedia from './ListMedia';
import { Text, ActivityIndicator } from 'react-native';
import useContinueWatching from '../hooks/getContinueWatching';
import { useRefreshOnFocus } from '../utils/network_utils';
import ToastComponent from './ToastComponent';


const ContinueWatching = () => {
    const {data, error, isLoading, refetch} = useContinueWatching();
    useRefreshOnFocus(refetch)
    if (error) return <ToastComponent type="error" title="Errore nel recuperare i dati..." message={error.message} position="bottom" />;
    if (!data) return null;
    if (isLoading) return <ActivityIndicator animating={isLoading} size="large" color="#FFF" />
  const continueList = data;
  return (
    <ListMedia style={'my-4'} titolo="Continua a guardare" content={continueList} list={true} />
  );
}

export default memo(ContinueWatching);