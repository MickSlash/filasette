import { useState, useEffect, useRef } from 'react';
import { Link, useFetcher } from '@remix-run/react';
import type { SearchResponse, SearchResultItemData } from '../types/anime';

const DEBOUNCE_DELAY = 300;

export default function LiveSearch() {
  const [query, setQuery] = useState('');
  const [showResults, setShowResults] = useState(false);
  const fetcher = useFetcher<SearchResponse>();
  const searchContainerRef = useRef<HTMLDivElement>(null);
  const debounceTimerRef = useRef<number | null>(null);

  const isLoading = fetcher.state === 'loading' || fetcher.state === 'submitting';

  // Effect to close dropdown when clicking outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (searchContainerRef.current && !searchContainerRef.current.contains(event.target as Node)) {
        setShowResults(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, []);
  
  // Handle input changes with debouncing
  const handleInputChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const newQuery = event.target.value;
    setQuery(newQuery);

    if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
    }
    
    if (newQuery.length >= 2) {
        debounceTimerRef.current = window.setTimeout(() => {
            fetcher.load(`/api/live-search?media=${encodeURIComponent(newQuery)}`);
        }, DEBOUNCE_DELAY);
    } else {
        // Clear results if query is too short and hide dropdown
        if (fetcher.data) {
            fetcher.data = undefined;
        }
        setShowResults(false);
    }
  };
  
  const results = fetcher.data?.data;
  const hasResults = Array.isArray(results) && results.length > 0;
  const noResultsMessage = typeof results === 'string' ? results : 'No results found.';

  // Show dropdown on focus if there's a query and results
  const handleFocus = () => {
    if (query.length >= 2 && results) {
        setShowResults(true);
    }
  }

  // Show results automatically when new data is fetched
  useEffect(() => {
    if (fetcher.data && query.length >= 2) {
      setShowResults(true);
    }
  }, [fetcher.data, query.length])

  return (
    <div className="form-control ml-4" ref={searchContainerRef}>
      <div className="relative">
        <input
          type="text"
          placeholder="Search Anime..."
          className="input input-bordered w-32 md:w-auto pr-10"
          value={query}
          onChange={handleInputChange}
          onFocus={handleFocus}
          aria-label="Search Anime"
        />
        {isLoading && <span className="loading loading-spinner loading-xs absolute top-1/2 right-3 -translate-y-1/2"></span>}
      </div>

      {showResults && query.length >= 2 && (
         <div className="absolute top-full mt-2 w-full md:w-96 right-0 z-50">
            <ul tabIndex={0} className="menu p-2 shadow bg-base-200 rounded-box w-full max-h-96 overflow-y-auto">
                {hasResults ? (
                    (results as SearchResultItemData[]).map((item) => (
                        <li key={item.url}>
                             <Link to={item.url} className="flex gap-4 items-center p-2 hover:bg-base-300 rounded-lg" onClick={() => setShowResults(false)}>
                                <div className="avatar">
                                    <div className="w-12 rounded">
                                        <img src={item.immagine_poster} alt={item.titolo} loading="lazy" />
                                    </div>
                                </div>
                                <div className="flex-grow">
                                    <p className="font-bold text-base-content whitespace-nowrap overflow-hidden text-ellipsis">{item.titolo}</p>
                                    <p className="text-sm text-base-content/70">{item.genere.generi.slice(0, 3).join(', ')}</p>
                                </div>
                             </Link>
                        </li>
                    ))
                ) : !isLoading && (
                    <li className="p-4 text-center text-base-content/70">{noResultsMessage}</li>
                )}
            </ul>
        </div>
      )}
    </div>
  );
}
