import { createContext, useContext } from 'react';

export const AppCtx = createContext(null);
/** { user, meta, lop, setLop, grade, reloadMeta, route } */
export const useApp = () => useContext(AppCtx);
export const go = (path) => { window.location.hash = '#/' + path; };
