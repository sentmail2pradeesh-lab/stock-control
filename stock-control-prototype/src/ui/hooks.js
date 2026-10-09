import { useSyncExternalStore } from 'react';
import { subscribe, getVersion } from '../domain/store.js';

/** Re-renders the component whenever domain state changes (see notify() in store.js). */
export function useStore() {
  return useSyncExternalStore(subscribe, getVersion);
}

/** The current route as segments: "#/movements/return" -> ['movements', 'return']. */
export const parseRoute = (hash) => (hash.replace(/^#\/?/, '') || 'overview').split('/');
const subscribeHash = (cb) => { window.addEventListener('hashchange', cb); return () => window.removeEventListener('hashchange', cb); };
export function useRoute() {
  const hash = useSyncExternalStore(subscribeHash, () => window.location.hash, () => '');
  return parseRoute(hash);
}
