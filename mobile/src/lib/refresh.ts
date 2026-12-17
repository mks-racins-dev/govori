import { useCallback, useState } from 'react';

/**
 * Pull-to-refresh state that is true only while the user's own pull is loading.
 * Binding RefreshControl to a query's isRefetching shows the spinner on every background refetch
 * (focus, tab switch), and on iOS it can then stay stuck at the top of the screen.
 */
export function usePullRefresh(refetch: () => Promise<unknown>) {
  const [refreshing, setRefreshing] = useState(false);
  const onRefresh = useCallback(() => {
    setRefreshing(true);
    refetch().finally(() => setRefreshing(false));
  }, [refetch]);
  return { refreshing, onRefresh };
}
