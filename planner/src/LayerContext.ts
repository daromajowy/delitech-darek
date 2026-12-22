import { createContext, useContext } from 'react';
import type { Layer } from './installation';

// Layer visibility is local to the open editor. Exports have their own selection.
export const LayerContext = createContext<readonly Layer[]>(['KNX']);
export const usePlanLayers = () => useContext(LayerContext);
