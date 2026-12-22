import { createContext, useContext } from 'react';
import { layers, type Layer } from './installation';

// Layer visibility is local to the open editor. Exports have their own selection.
export const LayerContext = createContext<readonly Layer[]>(layers);
export const usePlanLayers = () => useContext(LayerContext);
