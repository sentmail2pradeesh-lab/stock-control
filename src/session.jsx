import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { MoveError, storeById, myStores } from './lib/domain.js';
import { S } from './lib/store.js';

const Ctx = createContext(null);
const load = () => { try { return JSON.parse(localStorage.getItem('sc:ui') || '{}'); } catch { return {}; } };
const readHash = () => (typeof location === 'undefined' ? ['home'] : (location.hash.replace(/^#\/?/, '') || 'home').split('/'));
export const go = (path) => { location.hash = '#/' + path; };

/** Who is signed in, which store, the current route, toasts and the bottom sheet. */
export function SessionProvider({ children }) {
  const saved = useRef(load()).current;
  const [me, setMe] = useState(saved.me || 'p1');
  const [storeId, setStoreId] = useState(saved.storeId || null);
  const [route, setRoute] = useState(readHash);
  const [toastMsg, setToastMsg] = useState(null);
  const [sheet, setSheet] = useState(null);
  const timer = useRef();
  useEffect(() => { try { localStorage.setItem('sc:ui', JSON.stringify({ me, storeId })); } catch {} }, [me, storeId]);
  useEffect(() => { const on = () => { setRoute(readHash()); setSheet(null); window.scrollTo(0, 0); }; window.addEventListener('hashchange', on); return () => window.removeEventListener('hashchange', on); }, []);
  const toast = useCallback((m) => { setToastMsg(m); clearTimeout(timer.current); timer.current = setTimeout(() => setToastMsg(null), 3200); }, []);
  /** Runs an action and turns rule errors into a toast. */
  const run = useCallback(async (fn) => {
    try { return await fn(); }
    catch (e) { if (e instanceof MoveError) toast(e.message); else { console.error(e); toast('Something went wrong: ' + (e.message || e)); } }
  }, [toast]);
  const value = { me, setMe, storeId, setStoreId, route, toast, toastMsg, sheet, openSheet: (render) => setSheet(() => render), closeSheet: () => setSheet(null), run };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
export const useSession = () => useContext(Ctx);
/** The store the signed-in person is working in. */
export function useStore() {
  const { me, storeId } = useSession();
  return storeById(storeId) && myStores(me).some((s) => s.id === storeId) ? storeId : myStores(me)[0]?.id || S.config.stores[0].id;
}
